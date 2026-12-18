import Phaser from 'phaser';
import { BossSystem } from '../game/BossSystem';
import { EnemySystem } from '../game/EnemySystem';
import { PuzzleRoomSystem } from '../game/PuzzleRoomSystem';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from '../game/roomGeometry';
import { sfx } from '../game/soundFx';
import {
  FixedStepClock,
  SIM_STEP_MS_CLIENT,
  addMatchPlayer,
  createFlow,
  createMatch,
  applyDebugOp,
  enterCamp,
  kitOf,
  runOf,
  statsOf,
  newRun,
  startFloor,
  setPlayerVelocity,
  stepMatchFlow,
  applyMatchAction,
  type ActionResult,
  type DebugOp,
  type MatchFlow,
  type RunAction,
  type SimEvent,
  type SimFrame,
  type SimMatch,
  type SimPlayer,
  type SimWorld
} from '../sim';
import { ROTATION_BOSS_IDS, revealEntireMap, type DungeonMap, type DungeonRoom, type MapSizePreset } from '../rules/dungeonGenerator';
import { bindCodexContent, bindCodexRun, closePuzzleNoteModal, hideNoteBanner, isCodexOpen, isPuzzleNoteModalOpen } from '../ui/codexModal';
import { isGeneratorModalOpen, makeIsaacStyleSeed, syncGeneratorModalFields, type GeneratorConfigRequest } from '../ui/generatorModal';
import type { HudScene } from './HudScene';
import { globalCodexPct } from '../rules/codexBook';
import { clampRunVitals, computePlayerStats, type PlayerStats } from '../rules/stats';
import { gameEvents } from '../game/gameEvents';
import { PLAYER_BODY, PLAYER_ORIGIN, PLAYER_START_FRAME, playerSheetKey } from '../game/playerSprite';
import { createClassKit, type ClassKit } from '../game/classes';
import { DEBUG_MODE } from '../game/debugMode';
import { resumeRunOnServer, session } from '../game/session';
import { TOPIC_BY_ID } from '../data/history';
import { announceNewRun, chosenClass, chosenNet, chosenSeed } from '../game/runContext';
import { AllyView } from '../game/allyView';
import { renderPartyPanel } from '../ui/partyPanel';
import { net } from '../game/netClient';
import { debugCheats } from '../ui/debugPanel';
import { PlayerCombat, PlayerConsumables, PlayerDamage, PlayerShield, Pickups, type PlayerHost, type PlayerState } from '../game/player';
import { LOCAL_PLAYER, ROOM_HANDLERS, type RoomCtx } from './rooms';
import { closeGamePanel, currentGamePanelTitle, isGamePanelOpen } from '../ui/gamePanel';
import { openForgePanel, openInventoryPanel, openShopPanel, openVictoryPanel } from '../ui/runScreens';
import { RoomView, campRoom } from './play/RoomView';
import { InputController, isAnyModalOpen } from './play/InputController';
import { CameraFx } from './play/CameraFx';
import { SnapshotApplier, type SnapshotArrival } from './play/SnapshotApplier';
import { PlayFeedback } from './play/PlayFeedback';
import { buildHudSnapshot, roomHeader } from './play/hudSnapshot';
import { SimEventView } from './play/SimEventView';
import { cyclePuzzleKind, nextPuzzleKind, toggleRevealMap } from './play/debugKeys';
import { PlayerLook } from './play/PlayerLook';

/**
 * LA ESCENA DEL JUEGO. v0.14.8: es el COORDINADOR; cada parte vive en `scenes/play/`:
 * - `RoomView`: suelo, muros, puertas, terreno y decorado (sala o campamento);
 * - `InputController`: teclado y mouse → comandos;
 * - `CameraFx`: luz del jugador, viñeta, chispas y sacudidas;
 * - `SnapshotApplier`: el juego por el servidor (fotos, eventos, reloj de dibujo, envío);
 * - `PlayFeedback`: XP, subir de nivel, botín del cofre y la pista de la hoja que falta;
 * - `SimEventView`: golpes, caídos, XP y efectos de cada paso de la partida;
 * - `PlayerLook`: cómo se ve el jugador local (caído, parpadeo, animación, equipo);
 * - `hudSnapshot`: lo que se manda al HUD; `debugKeys`: las teclas de depuración.
 * Aquí queda el ciclo de la escena (`init`, `create`, `update`), el flujo de la run
 * (`onSimEvent`: campamento, salas, run nueva, final) y conectar las partes.
 */
export class PlayScene extends Phaser.Scene {
  /** v0.11.6: el mapa del piso es parte de la partida (`sim/match.ts`). */
  public get dungeon(): DungeonMap {
    return this.match.dungeon;
  }
  public currentRoom!: DungeonRoom;
  public player!: Phaser.Physics.Arcade.Sprite;

  // Estadísticas RPG v0.6: TODO sale de la run + pipeline computePlayerStats (sin campos sueltos)
  private stats!: PlayerStats;
  /** La run del héroe de ESTE navegador. v0.13.3: en cooperativo, la suya (no la del anfitrión). */
  private get run() {
    return runOf(this.match, this.pSim);
  }
  /** v0.9.0: kit de la clase (caballero o pistolero): ataque, acción secundaria y habilidades. */
  private kit!: ClassKit;
  private playerHost!: PlayerHost;

  // v0.6: hub entre pisos
  private inHub = false;
  /**
   * v0.11.2: la partida en la simulación (un mundo por piso) y el jugador dentro de ella.
   * `pState` es el estado de combate de `pSim` (el mismo objeto).
   */
  private match!: SimMatch;
  private get simWorld(): SimWorld {
    return this.match.world;
  }
  private pSim!: SimPlayer;
  private pState!: PlayerState;
  /** Reloj de pasos fijos: la escena lo avanza una vez por cuadro y todos dan esos pasos. */
  private readonly simClock = new FixedStepClock(SIM_STEP_MS_CLIENT);
  private readonly simFrame: SimFrame = { steps: 0, alpha: 0 };
  /** v0.12.5: el flujo de la run (campamento, puertas, pisos, caída, victoria) en la simulación. */
  private flow: MatchFlow = createFlow();
  /** Mundo que está dibujado (si la partida cambia de mundo, empezó otro piso). */
  private viewWorld: SimWorld | null = null;
  /** La próxima llegada al campamento es de una run nueva (telemetría). */
  private pendingNewRun = false;
  /** v0.13.2: cayó todo el grupo: el campamento de la run nueva lo avisa. */
  private wipedNotice = false;
  /** Al entrar por el portal se avisa el bioma y el jefe del piso. */
  private portalToast = false;
  /**
   * v0.12.6: JUEGO POR EL SERVIDOR (`play/SnapshotApplier.ts`). null: partida local sin
   * servidor (solo en depuración).
   */
  private readonly netPlay = chosenNet();
  private netSync: SnapshotApplier | null = null;
  /** v0.13.1: los compañeros de la partida (los demás héroes), por id. */
  private readonly allies = new Map<string, AllyView>();
  /** Hojas de la Crónica que llegaron con el campamento (para su aviso). */
  private lastCronicaPages: string[] = [];
  private combat!: PlayerCombat;
  private shield!: PlayerShield;
  private consumables!: PlayerConsumables;
  private pickups!: Pickups;
  private playerDamage!: PlayerDamage;
  /** v0.6.0: desde update() el HUD se sincroniza a ~20 Hz; los eventos lo siguen forzando al instante. */
  private lastHudSyncAt = -Infinity;

  // Configuración del Generador estilo Isaac
  /** v0.12.3: la primera run usa la semilla que eligió el servidor en el lobby. */
  public currentSeed = chosenSeed();
  public currentFloor = 1;
  public mapSizePreset: MapSizePreset = 'STANDARD';
  public revealAllMap = false;
  public fullMapOpen = false;

  private roomView!: RoomView;
  private roomCtx!: RoomCtx;
  private controls!: InputController;
  private fx!: CameraFx;
  private feedback!: PlayFeedback;
  private eventView!: SimEventView;

  private enemySystem!: EnemySystem;
  private puzzleSystem!: PuzzleRoomSystem;
  public bossSystem!: BossSystem;

  /** Cómo se ve el jugador local (caído, parpadeo, animación, espada y escudo). */
  private look!: PlayerLook;

  private toastMessage = '';
  private toastTimerMs = 0;
  /** El tutorial de flechas del Piso I solo se muestra la primera vez por run. */
  private floorOneGuideShown = false;

  constructor() {
    super('play');
  }

  init(): void {
    this.floorOneGuideShown = false;
    this.currentFloor = 1;
    this.inHub = false;
    this.match = createMatch({
      seed: this.currentSeed,
      classId: chosenClass(),
      sizePreset: this.mapSizePreset,
      cronica: { topics: session.pool.topics, seen: session.seen }
    });
    // v0.12.6: en red, el jugador de la copia lleva el id que tiene en el servidor.
    // v0.13.1: la copia tiene a todos los héroes, en el mismo orden que el servidor
    const heroes = this.netPlay?.heroes ?? [];
    if (heroes.some((h) => h.id === this.netPlay?.playerId)) {
      for (const h of heroes) addMatchPlayer(this.match, h.id, ROOM_CENTER_X, ROOM_CENTER_Y, h.classId);
      this.pSim = this.match.players.find((p) => p.id === this.netPlay?.playerId)!;
    } else {
      this.pSim = addMatchPlayer(this.match, this.netPlay?.playerId ?? LOCAL_PLAYER, ROOM_CENTER_X, ROOM_CENTER_Y);
    }
    this.allies.clear();
    this.pState = this.pSim.state;
    this.simClock.reset();
    this.flow = createFlow();
    this.viewWorld = null;
    this.netSync = null;
    this.fullMapOpen = false;
  }

  create(): void {
    this.physics.world.setBounds(ROOM_INNER_X - 36, ROOM_INNER_Y - 36, ROOM_INNER_W + 72, ROOM_INNER_H + 72);

    this.roomView = new RoomView(this, {
      dungeon: () => this.dungeon,
      sparks: (x, y, c, n) => this.fx.sparks(x, y, c, n),
      shake: (ms, i) => this.fx.shake(ms, i),
      toast: (m) => this.showToast(m),
      syncHud: () => this.syncHud()
    });
    this.feedback = new PlayFeedback({
      scene: this,
      run: () => this.run,
      dungeon: () => this.dungeon,
      floor: () => this.currentFloor,
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      sparks: (x, y, c, n) => this.fx.sparks(x, y, c, n),
      toast: (m) => this.showToast(m),
      refreshStats: () => this.refreshStats(),
      syncHud: () => this.syncHud(),
      act: (a) => this.act(a),
      stopPlayer: () => this.stopPlayer()
    });

    // v0.11.1: los enemigos viven en la simulación (un SimWorld por piso)
    this.enemySystem = new EnemySystem(this, this.simWorld);
    this.puzzleSystem = new PuzzleRoomSystem(this, () => this.match.puzzle, () => this.pSim);
    this.roomCtx = this.buildRoomCtx();
    this.bossSystem = new BossSystem(this, () => this.simWorld, () => this.pSim);

    // Luz del jugador, viñeta y chispas (la luz va debajo del jugador: se crea antes)
    this.fx = new CameraFx(this);

    // Crear jugador: caballero LPC de 4 direcciones (x/y = centro del torso)
    this.player = this.physics.add.sprite(ROOM_CENTER_X, ROOM_CENTER_Y, playerSheetKey(), PLAYER_START_FRAME);
    this.player.setOrigin(PLAYER_ORIGIN.x, PLAYER_ORIGIN.y);
    this.player.setDepth(10);
    this.player.setCircle(PLAYER_BODY.radius, PLAYER_BODY.offsetX, PLAYER_BODY.offsetY);
    // v0.11.2: el cuerpo lo mueve la simulación; el de Phaser solo sigue al sprite
    (this.player.body as Phaser.Physics.Arcade.Body).moves = false;

    this.look = new PlayerLook(this, this.player);

    // v0.6: sistemas de habilidades, escudo y botín
    this.createPlayerModules();
    // v0.12.5: la lógica de la clase es del kit de la partida; este kit la dibuja
    this.kit = createClassKit(this.run.classId, {
      ...this.playerHost,
      state: this.pState,
      shield: this.shield,
      simKit: kitOf(this.match, this.pSim)
    });
    // v0.13.1: los compañeros (se dibujan con lo que manda el servidor)
    for (const h of this.netPlay?.heroes ?? []) {
      if (h.id === this.pSim.id) continue;
      this.allies.set(
        h.id,
        new AllyView(this, h, {
          match: () => this.match,
          simWorld: () => this.simWorld,
          inHub: () => this.inHub,
          floor: () => this.currentFloor,
          currentRoom: () => this.currentRoom,
          sparks: (x, y, c, n) => this.fx.sparks(x, y, c, n)
        })
      );
    }

    // v0.14.8: los eventos de combate y efectos se dibujan en `SimEventView`
    this.eventView = new SimEventView({
      scene: this,
      match: () => this.match,
      me: () => this.pSim,
      run: () => this.run,
      floor: () => this.currentFloor,
      dungeon: () => this.dungeon,
      player: () => this.player,
      roomCtx: () => this.roomCtx,
      allies: this.allies,
      enemies: this.enemySystem,
      boss: this.bossSystem,
      combat: this.combat,
      damage: this.playerDamage,
      pickups: this.pickups,
      consumables: this.consumables,
      roomView: this.roomView,
      fx: this.fx,
      feedback: this.feedback,
      toast: (m) => this.showToast(m),
      syncHud: () => this.syncHud()
    });

    // Controles (el clic no cuenta con una ventana abierta o el mapa grande)
    this.controls = new InputController(this, () => isAnyModalOpen() || this.fullMapOpen);

    const onToggleFullMap = () => {
      this.fullMapOpen = !this.fullMapOpen;
      this.syncHud();
    };
    this.events.on('hud-toggle-fullmap', onToggleFullMap);
    this.events.once('shutdown', () => {
      this.events.off('hud-toggle-fullmap', onToggleFullMap);
    });

    if (!this.scene.isActive('hud')) {
      this.scene.launch('hud');
    }
    this.scene.bringToTop('hud');

    // v0.11.6: el Códice lee la run de esta partida
    bindCodexRun(() => this.run);
    // v0.25.3: las hojas clave y las fichas de la clase salen del contenido de la partida
    bindCodexContent(() => this.match.content);
    if (this.netPlay) this.startNetMatch();
    else this.startNewDungeon(this.currentSeed, 1, 'STANDARD', true);
  }

  /** v0.12.6: la run ya empezó en el servidor: se escuchan sus fotos y eventos. */
  private startNetMatch(): void {
    // v0.12.8: al recargar en plena partida se retoma (su run sigue; no se anuncia otra)
    if (this.netPlay?.resumed) {
      resumeRunOnServer(this.currentSeed);
    } else {
      announceNewRun(this.currentSeed);
      this.pendingNewRun = true;
    }
    this.netSync = new SnapshotApplier({
      match: () => this.match,
      me: () => this.pSim,
      frame: this.simFrame,
      clock: this.simClock,
      input: this.controls,
      aim: () => this.getAimAngle(),
      onSnapshot: (a) => this.onNetSnapshot(a),
      onEvent: (ev) => this.onSimEvent(ev),
      onActionRejected: () => this.syncHud(),
      drawWorld: (delta) => this.drawWorld(delta)
    });
    this.events.once('shutdown', this.netSync.listen());
  }

  /** Una foto del servidor quedó aplicada: lo que hay que redibujar antes de sus eventos. */
  private onNetSnapshot(a: SnapshotArrival): void {
    if (this.revealAllMap && a.dungeonChanged) revealEntireMap(this.dungeon);
    if (a.runChanged) this.refreshStats();
    // Sin el evento de llegada (recargó la página, mira desde otra pestaña): la vista sale de la foto
    if (!a.arrives && (a.first || a.floorChanged || a.roomChanged)) {
      if (a.first || a.floorChanged) this.onFloorStarted();
      if (this.match.roomId === null) this.showHub();
      else this.showRoom(this.match.roomId);
    }
  }

  private getAimAngle(): number {
    return this.controls.aimFrom(this.player.x, this.player.y, this.pState.facingAngle);
  }

  /** Recalcula las stats del pipeline (tras nivel, equipo o bendición). */
  private refreshStats(): void {
    clampRunVitals(this.run);
    this.stats = computePlayerStats(this.run);
  }

  public applyGeneratorConfig(req: GeneratorConfigRequest): void {
    this.revealAllMap = req.revealMap;
    this.startNewDungeon(req.seed, req.floor, req.sizePreset, true);
  }

  public startNewDungeon(seed: string, floor: number = 1, sizePreset: MapSizePreset = this.mapSizePreset, resetPlayerStats: boolean = false): void {
    this.currentSeed = seed;
    if (this.netPlay) {
      // v0.12.6: la run nueva la arma el servidor (orden de depuración)
      if (resetPlayerStats) {
        announceNewRun(seed);
        this.feedback.resetRun();
      }
      this.pendingNewRun = resetPlayerStats;
      this.mapSizePreset = sizePreset;
      this.debugOp({ op: 'newRun', seed, floor, sizePreset });
      return;
    }
    // v0.11.6: la partida arma el piso (mundo nuevo, mapa) y, en run nueva, la run desde cero
    if (resetPlayerStats) {
      announceNewRun(seed);
      newRun(this.match, seed);
      this.feedback.resetRun();
      this.flow = createFlow();
    } else {
      this.match.seed = seed;
    }
    this.mapSizePreset = sizePreset;
    startFloor(this.match, floor, sizePreset);
    this.pendingNewRun = resetPlayerStats;
    // v0.6: cada piso (y el inicio de la run) empieza en el campamento: tienda + forja + portal.
    // v0.12.5: lo arma la partida (`enterCamp`); la escena lo dibuja al ver `campEntered`.
    enterCamp(this.match);
    this.drainWorldEvents();
  }

  /** v0.12.5: la partida empezó otro piso (run nueva, trampilla o depuración): su vista. */
  private onFloorStarted(): void {
    const newRunStarted = this.pendingNewRun;
    this.pendingNewRun = false;
    this.viewWorld = this.simWorld;
    this.currentFloor = this.match.floor;
    this.enemySystem.setWorld(this.simWorld);
    this.fullMapOpen = false;
    this.refreshStats();
    this.feedback.hintRoomId = null;
    if (this.revealAllMap) revealEntireMap(this.dungeon);
    gameEvents.emit('floor-entered', {
      floor: this.currentFloor,
      level: this.run.level,
      codexPct: Math.round(globalCodexPct(this.run) * 100),
      newRun: newRunStarted
    });
    syncGeneratorModalFields(this.currentSeed, this.currentFloor, this.mapSizePreset, this.revealAllMap);
  }

  /** Eventos que la partida dejó en el mundo fuera de un paso (entrar al campamento, depuración). */
  private drainWorldEvents(): void {
    const events = this.simWorld.events;
    if (events.length === 0) return;
    this.simWorld.events = [];
    for (const ev of events) this.onSimEvent(ev);
  }

  // ============================== PANEL DE DEBUG (?debug=1) ==============================
  // v0.12.6: las órdenes actúan en la partida (en red, en la del servidor: `applyDebugOp`)
  public debugKillAll(): void {
    this.debugOp({ op: 'killAll' });
  }

  /** v0.13.2: deja con 1 de vida a este jugador (o a todos) para probar caer y revivir. */
  public debugLowHp(all: boolean): void {
    this.debugOp({ op: 'lowHp', all });
  }

  public debugOpenDoors(): void {
    this.debugOp({ op: 'openDoors' });
  }

  /** En el campamento entra al piso; en un piso baja al siguiente (pasa por el campamento). */
  public debugNextFloor(): void {
    this.debugOp({ op: 'nextFloor' });
  }

  /** v0.18.6: a una sala de combate del piso que siga con enemigos. */
  public debugCombatRoom(): void {
    this.debugOp({ op: 'combatRoom' });
  }

  /** v0.27.0: a la sala del jefe; cada clic, el jefe siguiente de la rotación (empieza por los nuevos). */
  private debugBossIdx = 0;
  public debugBossRoom(): void {
    const boss = ROTATION_BOSS_IDS[this.debugBossIdx++ % ROTATION_BOSS_IDS.length];
    this.debugOp({ op: 'bossRoom', boss });
  }

  /** v0.22.3: a una sala de acertijo; cada clic, el formato siguiente (los 9). */
  public debugPuzzleRoom(): void {
    const here = this.currentRoom?.kind === 'PUZZLE' ? this.currentRoom.puzzle?.kind : undefined;
    this.debugOp({ op: 'puzzleRoom', kind: nextPuzzleKind(here) });
  }

  /** v0.20.0: todas las hojas del Códice (para probar el Tier III). */
  public debugCodexPages(): void {
    this.debugOp({ op: 'codexPages' });
  }

  private debugOp(op: DebugOp): void {
    if (!this.netPlay) {
      applyDebugOp(this.match, this.flow, op, this.pSim.id);
      this.drainWorldEvents();
      return;
    }
    if (!net.state.welcome?.debug) {
      this.showToast('[DEBUG] El servidor no permite la depuración (actívala con GAME_DEBUG=1).');
    } else {
      net.sendDebug(op);
    }
  }

  // ============================== SALAS Y CAMPAMENTO ==============================
  private clearRoomObjects(): void {
    this.enemySystem.clearAll();
    this.puzzleSystem.clear();
    this.bossSystem.clear();
    this.kit.clear();
    for (const a of this.allies.values()) a.clear();
    this.roomView.clear();
    this.pickups.clear();
    this.consumables.clear();
    hideNoteBanner();
  }

  /** v0.12.5: la partida ya llevó a los jugadores al campamento (`campEntered`); aquí su dibujo. */
  private showHub(): void {
    this.clearRoomObjects();
    this.inHub = true;
    const hubRoom = campRoom();
    this.currentRoom = hubRoom;
    this.roomView.drawCamp(hubRoom);
    this.player.setPosition(this.pSim.body.x, this.pSim.body.y);
    this.syncHud();
  }

  /** v0.12.5: [E] en el campamento (evento `campUsed`): la tienda y la forja abren su panel. */
  private onCampUsed(spot: 'shop' | 'forge' | 'portal'): void {
    const after = () => {
      this.refreshStats();
      this.syncHud();
    };
    if (spot === 'shop') {
      openShopPanel(this.run, (a) => this.act(a), after, after);
    } else if (spot === 'forge') {
      openForgePanel(this.run, (a) => this.act(a), after, after);
    } else {
      // La partida ya entra a la sala de inicio en este paso (`roomEntered`)
      sfx.bossVulnerable();
      this.portalToast = true;
    }
  }

  /**
   * v0.12.5: la partida entró a una sala (`roomEntered`: terreno, arbustos, enemigos, jefe,
   * acertijo, puertas y los jugadores en la entrada); aquí se dibuja lo que quedó.
   */
  private showRoom(roomId: string): void {
    const room = this.dungeon.rooms[roomId];
    if (!room) return;
    this.inHub = false;
    this.clearRoomObjects();
    this.currentRoom = room;
    this.feedback.clearHintFor(room.id);

    this.roomView.draw(room);
    this.player.setPosition(this.pSim.body.x, this.pSim.body.y);
    if (room.xl) this.fx.followXl(this.player);

    ROOM_HANDLERS[room.kind].setup(room, this.roomCtx);
    if (this.portalToast) {
      this.portalToast = false;
      this.showToast(`🎲 ${this.dungeon.biome.name} (${this.dungeon.roomList.length} salas) — Jefe: ${this.dungeon.bossProfile.name}`);
    }
    this.syncHud();
  }

  /** v0.8.6: crea los módulos del jugador (`game/player/`) con lo que necesitan de la escena. */
  private createPlayerModules(): void {
    const host: PlayerHost = (this.playerHost = {
      playerId: LOCAL_PLAYER,
      scene: this,
      sprite: this.player,
      simWorld: () => this.simWorld,
      simPlayer: () => this.pSim,
      run: () => this.run,
      stats: () => this.stats,
      inHub: () => this.inHub,
      floor: () => this.currentFloor,
      currentRoom: () => this.currentRoom,
      aimAngle: () => this.getAimAngle(),
      toast: (m) => this.showToast(m),
      sparks: (x, y, c, n) => this.fx.sparks(x, y, c, n),
      syncHud: () => this.syncHud()
    });
    this.shield = new PlayerShield(host, this.pState, () => this.simWorld.timeMs);
    this.combat = new PlayerCombat(host);
    this.consumables = new PlayerConsumables(host);
    this.pickups = new Pickups(host, () => this.simWorld, this.simFrame);
    this.playerDamage = new PlayerDamage(host);
  }

  /** API que reciben las salas de `scenes/rooms/` (ver `RoomCtx`). */
  private buildRoomCtx(): RoomCtx {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    return {
      scene: this,
      get dungeon() {
        return self.dungeon;
      },
      get floor() {
        return self.currentFloor;
      },
      get run() {
        return self.run;
      },
      get world() {
        return self.simWorld;
      },
      get systems() {
        return { enemies: self.enemySystem, puzzles: self.puzzleSystem, boss: self.bossSystem };
      },
      playerPos: () => ({ x: this.pSim.body.x, y: this.pSim.body.y }),
      isMe: (id) => id === this.pSim.id || id === LOCAL_PLAYER,
      playerSprite: () => this.player,
      aimAngle: () => this.getAimAngle(),
      addDecor: (...objs) => this.roomView.addDecor(...objs),
      doorTo: (roomId) => this.roomView.doorTo(roomId),
      showToast: (msg) => this.showToast(msg),
      setDoorsLocked: (locked) => this.roomView.setDoorsLocked(locked),
      spawnPixelSparks: (x, y, color, count) => this.fx.sparks(x, y, color, count),
      spawnDecorativeCornerPots: () => this.roomView.spawnCornerPots(),
      spawnTerrain: (terrain) => this.roomView.spawnTerrain(terrain, this.currentRoom.brokenRocks),
      collideWithWalls: (obj) => this.roomView.collideWithWalls(obj),
      refreshStats: () => this.refreshStats(),
      syncHud: () => this.syncHud(),
      showChestLoot: (use) => this.feedback.showChestLoot(use),
      clearHintFor: (roomId) => this.feedback.clearHintFor(roomId),
      takeFloorOneGuide: () => {
        if (this.floorOneGuideShown) return false;
        this.floorOneGuideShown = true;
        return true;
      },
      showXpGain: (amount, grant, x, y) => this.feedback.showXpGain(amount, grant, x, y),
      missingPageHint: (pageId) => this.feedback.missingPageHint(pageId),
      simAlpha: () => this.simFrame.alpha,
      later: (ms, fn) => {
        this.time.delayedCall(ms, fn);
      }
    };
  }

  private stopPlayer(): void {
    setPlayerVelocity(this.pSim, 0, 0);
  }

  /** v0.12.1: acción de menú o consumible del jugador local: la valida y aplica la partida. */
  private act(action: RunAction): ActionResult {
    // v0.12.6: en red la copia responde ya al menú y el servidor la aplica de verdad (si no
    // coincide, su foto completa la corrige)
    const res = applyMatchAction(this.match, this.pSim, action);
    if (this.netPlay && res.ok) net.sendAction(action);
    return res;
  }

  /**
   * v0.12.5: lo que pasó en un paso de la partida, para dibujarlo. v0.14.8: golpes, XP y efectos
   * los dibuja `SimEventView`; aquí queda el flujo (campamento, salas, run nueva y el final).
   */
  private onSimEvent(ev: SimEvent): void {
    this.eventView.draw(ev);
    switch (ev.type) {
      case 'partyWiped':
        // v0.13.2: run nueva desde 0 (la arma el servidor; llega su campamento en este paso)
        this.currentSeed = ev.seed;
        announceNewRun(ev.seed);
        this.pendingNewRun = true;
        this.feedback.resetRun();
        this.wipedNotice = true;
        break;
      case 'campUsed':
        // La tienda y la forja se abren a quien las usó
        if (ev.playerId === this.pSim.id) this.onCampUsed(ev.spot);
        break;
      case 'campEntered':
        this.onCampEntered();
        break;
      case 'cronicaPages':
        // v0.12.6: las hojas las da la partida (el servidor) al llegar al campamento
        gameEvents.emit('cronica-pages', { topics: ev.topics, floor: this.match.floor });
        this.lastCronicaPages = ev.topics.map((id) => TOPIC_BY_ID[id]?.title ?? `Tema ${id}`);
        break;
      case 'roomEntered':
        this.showRoom(ev.roomId);
        break;
      case 'bossSeal':
        // v0.25.0: la telemetría del aula registra cada sello (superado o fallado)
        gameEvents.emit('boss-seal', { boss: ev.boss, seal: ev.seal, of: ev.of, threshold: ev.threshold, minigame: ev.minigame, ok: ev.ok });
        break;
      case 'runOver':
        // En red la sala pasa a resultados: se vuelve al lobby recargando
        this.time.delayedCall(1200, () =>
          openVictoryPanel(this.run, () =>
            this.netPlay ? window.location.reload() : this.startNewDungeon(makeIsaacStyleSeed(), 1, this.mapSizePreset, true)
          )
        );
        break;
    }
  }

  /** Llegada al campamento: si es de un piso nuevo, su vista y el aviso (hojas nuevas, caída del grupo). */
  private onCampEntered(): void {
    const fresh = this.viewWorld !== this.simWorld;
    if (fresh) this.onFloorStarted();
    this.showHub();
    if (!fresh) return;
    const pages = this.lastCronicaPages;
    this.lastCronicaPages = [];
    if (this.wipedNotice) {
      this.wipedNotice = false;
      this.showToast('☠️ Cayó todo el grupo — La run empieza de nuevo desde el piso 1.');
      return;
    }
    this.showToast(
      pages.length > 0
        ? `📜 Nuevas hojas de la Crónica del Perú: ${pages.join(' · ')}. Léelas en el Códice [TAB].`
        : `🏕️ Campamento antes del ${this.dungeon.biome.name}${DEBUG_MODE ? ` (Semilla: ${this.currentSeed})` : ''}. Tienda, Forja y Portal [E].`
    );
  }

  /** Sprite del jugador en la posición interpolada de la simulación. */
  private renderPlayer(delta: number): void {
    if (this.netSync) {
      // v0.12.8: el jugador local, donde lo predice el navegador (al ritmo de sus pasos)
      const at = this.netSync.predictor.render(this.simClock.alpha, delta);
      this.player.setPosition(at.x, at.y);
      return;
    }
    const p = this.pSim;
    const a = this.simFrame.alpha;
    this.player.setPosition(p.prevX + (p.body.x - p.prevX) * a, p.prevY + (p.body.y - p.prevY) * a);
  }

  public showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimerMs = 4400;
    this.syncHud();
  }

  /** Con un menú abierto: el héroe se queda quieto (en red sigue el dibujo del grupo). */
  private pausedFrame(delta: number): void {
    this.netSync?.idle(delta);
    this.stopPlayer();
  }

  update(time: number, delta: number): void {
    // v0.12.6: primero lo que llegó del servidor (fotos y eventos)
    this.netSync?.pump();
    const ctl = this.controls;
    if (isGamePanelOpen()) {
      this.pausedFrame(delta);
      const closeInv = ctl.justDown('I') && currentGamePanelTitle()?.includes('Inventario');
      ctl.drain();
      kitOf(this.match, this.pSim).cancelHeld();
      if (closeInv) closeGamePanel();
      return;
    }
    if (isCodexOpen() || isGeneratorModalOpen()) {
      this.pausedFrame(delta);
      ctl.drain();
      kitOf(this.match, this.pSim).cancelHeld();
      return;
    }
    if (isPuzzleNoteModalOpen()) {
      this.pausedFrame(delta);
      if (ctl.justDown('E')) {
        sfx.puzzleStepOk();
        closePuzzleNoteModal();
      }
      return;
    }

    // Animar antorchas y halos cálidos 2D estilo Pixel Art
    this.roomView.animate(time);

    if (ctl.justDown('M')) {
      this.fullMapOpen = !this.fullMapOpen;
      this.syncHud();
    }
    if (DEBUG_MODE && ctl.justDown('V')) toggleRevealMap(this);
    if (this.fullMapOpen) {
      this.pausedFrame(delta);
      return;
    }

    if (this.toastTimerMs > 0) {
      this.toastTimerMs -= delta;
      if (this.toastTimerMs <= 0) this.toastMessage = '';
    }

    if (DEBUG_MODE && ctl.justDown('N')) {
      this.startNewDungeon(makeIsaacStyleSeed(), 1, this.mapSizePreset, true);
      return;
    }
    if (DEBUG_MODE && !this.netPlay && ctl.justDown('T') && this.currentRoom.kind === 'PUZZLE' && this.currentRoom.puzzle) {
      cyclePuzzleKind(this.currentRoom, this.dungeon.seed, (room) => {
        this.puzzleSystem.buildPuzzleRoom(room, (m) => this.showToast(m));
        this.syncHud();
      });
      return;
    }

    // v0.11.2: el teclado y el mouse se traducen a UN comando por cuadro.
    const cmd = ctl.build(this.getAimAngle(), this.controls.aimDistFrom(this.player.x, this.player.y));

    // v0.6: inventario y depuración
    if (ctl.justDown('I')) {
      this.openInventory();
      return;
    }
    if (DEBUG_MODE && ctl.justDown('F7')) {
      // Depuración: +150 XP para probar niveles y habilidades
      this.debugOp({ op: 'xp', amount: 150 });
    }
    if (DEBUG_MODE && ctl.justDown('F8') && this.currentRoom.kind === 'BOSS' && !this.inHub) {
      // En la sala del jefe, "matar a todos" fuerza su siguiente bloqueo
      this.debugOp({ op: 'killAll' });
    }
    this.syncCheats();

    // v0.12.5: UN SOLO PASO DE PARTIDA, el mismo del servidor (`stepMatchFlow`): cada paso fijo
    // recibe un comando (los botones apretados van en el primero) y lo que pasó vuelve como
    // eventos, que aquí solo se dibujan.
    ctl.carry(cmd);
    this.simFrame.steps = this.simClock.advance(delta);
    if (this.netSync) {
      // v0.12.6: los comandos van al servidor; se dibuja entre sus dos últimas fotos
      this.netSync.advanceClock(delta);
      this.netSync.sendCommands(cmd, this.simFrame.steps);
      if (!this.netSync.synced) return;
    } else {
      this.simFrame.alpha = this.simClock.alpha;
      for (let i = 0; i < this.simFrame.steps && !this.flow.over; i++) {
        for (const ev of stepMatchFlow(this.match, this.flow, [ctl.stamp(cmd)])) this.onSimEvent(ev);
      }
    }
    this.drawWorld(delta);
    this.drawPlayerState(time);
    this.feedback.flushLevelPanels();
    if (time - this.lastHudSyncAt >= 50) this.syncHud();
  }

  /** [I]: el inventario (v0.13.1: muestra lo que llevan puesto los compañeros). */
  private openInventory(): void {
    openInventoryPanel(
      this.run,
      (a) => this.act(a),
      () => {
        this.refreshStats();
        this.syncHud();
      },
      () => this.syncHud(),
      (uid) => [...this.allies.values()].find((a) => Object.values(runOf(this.match, a.sim).equipped).includes(uid))?.hero.name ?? null
    );
  }

  /** Caído, parpadeo de invulnerable, luz, animación y equipo del jugador local. */
  private drawPlayerState(time: number): void {
    const moving = (this.netSync?.predictor.player ?? this.pSim).moving;
    this.fx.follow(this.player.x, this.player.y);
    this.look.update(time, this.pSim, moving, this.getAimAngle(), this.run, this.kit);
  }

  /** Dibuja lo que hay en la sala: tu héroe, los compañeros, enemigos, recolectables y la sala. */
  private drawWorld(delta: number): void {
    this.renderPlayer(delta);
    this.kit.render(delta);
    for (const a of this.allies.values()) a.render(this.simFrame.alpha, delta);

    // Bombas y recolectables
    this.consumables.update();
    this.pickups.render();

    // En el campamento no hay enemigos ni puertas; en un piso, cada sala se dibuja sola.
    if (!this.inHub) {
      this.enemySystem.render(this.simFrame.alpha);
      this.roomView.syncBrokenRocks(this.currentRoom.brokenRocks);
      const locked = this.simWorld.terrain.doorsLocked;
      if (locked !== this.roomView.doorsLocked) this.roomView.setDoorsLocked(locked);
      ROOM_HANDLERS[this.currentRoom.kind].update?.(delta, this.currentRoom, this.roomCtx);
    }
  }

  /** Trucos del panel de depuración: en la partida local o, si cambian, en la del servidor. */
  private syncCheats(): void {
    if (this.netSync) {
      this.netSync.syncCheats();
      return;
    }
    this.match.cheats.infiniteHp = debugCheats.infiniteHp;
    this.match.cheats.infiniteMana = debugCheats.infiniteMana;
  }

  private syncHud(): void {
    const hud = this.scene.get('hud') as HudScene | undefined;
    if (!hud || !this.scene.isActive('hud')) return;
    this.lastHudSyncAt = this.time.now;
    // v0.13.1: la vida de los compañeros
    renderPartyPanel(
      [...this.allies.values()].map((a) => ({
        name: a.hero.name,
        classId: a.hero.classId,
        hp: runOf(this.match, a.sim).hp,
        maxHp: statsOf(this.match, a.sim).maxHp,
        downed: a.sim.downed,
        away: a.sim.away
      }))
    );
    hud.events.emit(
      'sync-hud',
      buildHudSnapshot({
        run: this.run,
        stats: this.stats,
        kit: this.kit,
        dungeon: this.dungeon,
        room: this.currentRoom,
        inHub: this.inHub,
        header: roomHeader(this.inHub, this.currentRoom, this.dungeon, this.roomCtx),
        hintRoomId: this.feedback.hintRoomId,
        boss: this.bossSystem.state,
        revealAllMap: this.revealAllMap,
        fullMapOpen: this.fullMapOpen,
        toastMessage: this.toastMessage
      })
    );
  }
}
