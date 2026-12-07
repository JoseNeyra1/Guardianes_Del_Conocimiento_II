import Phaser from 'phaser';
import { BossSystem } from '../game/BossSystem';
import { EnemySystem } from '../game/EnemySystem';
import { PuzzleRoomSystem } from '../game/PuzzleRoomSystem';
import {
  GRID_COLS,
  GRID_ROWS,
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  ROOM_INNER_H,
  ROOM_INNER_W,
  ROOM_INNER_X,
  ROOM_INNER_Y,
  ROOM_BOUNDS,
  setRoomBounds,
  worldSize,
  TILE_SIZE,
  tileToWorld
} from '../game/roomGeometry';
import { sfx } from '../game/soundFx';
import {
  BTN,
  FixedStepClock,
  SIM_STEP_MS_CLIENT,
  SKILL_BUTTONS,
  addMatchPlayer,
  removeMatchPlayer,
  CAMP,
  createFlow,
  createMatch,
  applyDebugOp,
  emptyCommand,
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
  type PlayerCommand,
  type SimEvent,
  type SimFrame,
  type SimMatch,
  type SimPlayer,
  type SimWorld
} from '../sim';
import {
  revealEntireMap,
  type Direction,
  type DungeonMap,
  type DungeonRoom,
  type MapSizePreset,
  type RoomKind
} from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
import { createPuzzleInstance, type PuzzleKind } from '../rules/puzzleRules';
import {
  bindCodexRun,
  closePuzzleNoteModal,
  hideNoteBanner,
  isCodexOpen,
  isPuzzleNoteModalOpen
} from '../ui/codexModal';
import {
  isGeneratorModalOpen,
  makeIsaacStyleSeed,
  syncGeneratorModalFields,
  type GeneratorConfigRequest
} from '../ui/generatorModal';
import type { HudScene, HudSnapshot } from './HudScene';
import { BALANCE, RARITY_LABEL } from '../data/balanceConfig';
import { PAGE_BY_ID } from '../data/codexPages';
import { doorTextureKey } from '../data/roomKindStyle';
import { cellTileOrigin, hasCell, roomCells, roomFootprint, type CellOffset } from '../rules/roomShape';
import { ITEM_BY_ID } from '../data/itemCatalog';
import { SKILL_BY_ID } from '../data/skillCatalog';
import { DIR_DELTAS } from '../rules/dungeonGenerator';
import { globalCodexPct, hasPage } from '../rules/codexBook';
import { xpProgress, type XpGrantResult } from '../rules/progression';
import { computeSkillStats } from '../rules/skills';
import { clampRunVitals, computePlayerStats, type PlayerStats } from '../rules/stats';
import { gameEvents } from '../game/gameEvents';
import { STATUS_TAG } from '../rules/status';
import {
  PLAYER_BODY,
  PLAYER_ORIGIN,
  PLAYER_START_FRAME,
  PlayerGearLayers,
  playerSheetKey,
  updatePlayerAnim
} from '../game/playerSprite';
import { CLASS_BY_ID } from '../data/classCatalog';
import { createClassKit, type ClassKit } from '../game/classes';
import { playClassFx } from '../game/classes/classFxView';
import { getEquipped } from '../rules/equipment';
import { DEBUG_MODE } from '../game/debugMode';
import { resumeRunOnServer, session } from '../game/session';
import { TOPIC_BY_ID } from '../data/history';
import { announceNewRun, chosenClass, chosenNet, chosenSeed } from '../game/runContext';
import { AllyView } from '../game/allyView';
import { renderPartyPanel } from '../ui/partyPanel';
import { net, type MatchMsg } from '../game/netClient';
import { MAX_INPUT_COMMANDS, MSG, SERVER_TICK_HZ } from '../net/protocol';
import { applySnapshot, type MatchSnapshot } from '../net/replica';
import { MovePredictor } from '../net/prediction';
import { debugCheats } from '../ui/debugPanel';
import {
  PlayerCombat,
  PlayerConsumables,
  PlayerDamage,
  PlayerShield,
  Pickups,
  type PlayerHost,
  type PlayerState
} from '../game/player';
import { LOCAL_PLAYER, ROOM_HANDLERS, roomHasPendingReward, showBossCleared, type RoomCtx, type TerrainLayout } from './rooms';
import type { ChestUse } from './rooms/types';
import { closeGamePanel, currentGamePanelTitle, isGamePanelOpen } from '../ui/gamePanel';
import {
  openForgePanel,
  openInventoryPanel,
  openShopPanel,
  openSkillChoicePanel,
  openUltimateUnlockedPanel,
  openVictoryPanel
} from '../ui/runScreens';

/** Colisión de las rocas (textura 64×64): igual al dibujo, casi la casilla entera (v0.8.1). */
const ROCK_BODY = { w: 60, h: 52, offX: 2, offY: 4 };
/** v0.12.6: cada cuánto llega una foto del servidor (ms). */
const NET_TICK_MS = 1000 / SERVER_TICK_HZ;
/** Pasos que el dibujo va detrás de la última foto (un tick del servidor: 3 pasos). */
const NET_RENDER_DELAY_STEPS = 3;

interface DoorVisual {
  dir: Direction;
  targetRoomId: string;
  targetKind: RoomKind;
  isHiddenSecretWall: boolean;
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  blocker: Phaser.GameObjects.Rectangle;
}

interface AnimatedTorch {
  sprite: Phaser.GameObjects.Image;
  texA: string;
  texB: string;
  glow: Phaser.GameObjects.Image;
  phaseOffset: number;
  /** v0.6.0: último frame mostrado, para no llamar setTexture cada frame. */
  lastFrame?: number;
}

export class PlayScene extends Phaser.Scene {
  /** v0.11.6: el mapa del piso es parte de la partida (`sim/match.ts`). */
  public get dungeon(): DungeonMap {
    return this.match.dungeon;
  }
  public currentRoom!: DungeonRoom;
  public player!: Phaser.Physics.Arcade.Sprite;

  // Estadísticas RPG v0.6: TODO sale de la run + pipeline computePlayerStats (sin campos sueltos)
  private stats!: PlayerStats;
  /** v0.11.6: la run vive en la partida (antes en el `runCtx` global). */
  /** La run del héroe de ESTE navegador. v0.13.3: en cooperativo, la suya (no la del anfitrión). */
  private get run() {
    return this.pSim ? runOf(this.match, this.pSim) : this.match.run;
  }
  /** v0.9.0: kit de la clase (caballero o pistolero): ataque, acción secundaria y habilidades. */
  private kit!: ClassKit;
  private playerHost!: PlayerHost;

  // v0.6: hub entre pisos, recolectables, bombas, escudo
  private inHub = false;
  /** v0.8.6: estado y módulos del jugador local (ver `game/player/`). */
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
  /** v0.13.2: ¿el jugador local está caído? (para cambiar su dibujo una sola vez) */
  private wasDowned = false;
  /** v0.13.2: cayó todo el grupo: el campamento de la run nueva lo avisa. */
  private wipedNotice = false;
  /** Al entrar por el portal se avisa el bioma y el jefe del piso. */
  private portalToast = false;
  /** Comando de entrada: número y botones apretados con el mouse entre cuadros. */
  private cmdSeq = 0;
  private pendingPressed = 0;
  private pendingReleased = 0;
  /**
   * v0.12.5: botones apretados que aún no consumió ningún paso (un cuadro puede no dar pasos):
   * van en el primer comando que llegue a la partida.
   */
  private carryPressed = 0;
  private carryReleased = 0;
  /**
   * v0.12.6: JUEGO POR EL SERVIDOR. La escena ya no simula: manda los comandos y dibuja las fotos
   * (y los eventos) del servidor sobre su copia de la partida. null: partida local sin servidor
   * (solo en depuración).
   */
  private readonly netPlay = chosenNet();
  private netQueue: MatchMsg[] = [];
  /** Eventos del tick cuya foto aún no llegó (se aplican después de la foto). */
  private netEvents: SimEvent[] = [];
  /** Ya llegó la primera foto completa: antes no hay nada que dibujar. */
  private netSynced = false;
  private netOut: PlayerCommand[] = [];
  private netLastSendAt = 0;
  /**
   * Reloj de dibujo en pasos de la simulación: avanza parejo (60 por segundo, un poco más rápido
   * o más lento para ir un tick detrás del servidor) aunque las fotos lleguen a destiempo.
   */
  private netShowTick = 0;
  /** Paso desde el que se interpola (donde se dibujaba al llegar la foto) y el de la foto. */
  private netFromTick = 0;
  private netToTick = 0;
  private netCheats = '';
  /** v0.12.8: el jugador local se mueve al instante (predicción) y se corrige con las fotos. */
  private predictor: MovePredictor | null = null;
  /** v0.13.1: los compañeros de la partida (los demás héroes), por id. */
  private readonly allies = new Map<string, AllyView>();
  /** Hojas de la Crónica que llegaron con el campamento (para su aviso). */
  private lastCronicaPages: string[] = [];
  /** Pilares y pedestales que frenan al jugador (acertijos). */
  private wasImmune = false;
  private combat!: PlayerCombat;
  private shield!: PlayerShield;
  private consumables!: PlayerConsumables;
  private pickups!: Pickups;
  private playerDamage!: PlayerDamage;
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private hintRoomId: string | null = null;
  private pendingLevelPanels = false;
  /** v0.6.0: desde update() el HUD se sincroniza a ~20 Hz; los eventos lo siguen forzando al instante. */
  private lastHudSyncAt = -Infinity;

  // Configuración del Generador estilo Isaac
  /** v0.12.3: la primera run usa la semilla que eligió el servidor en el lobby. */
  public currentSeed = chosenSeed();
  public currentFloor = 1;
  public mapSizePreset: MapSizePreset = 'STANDARD';
  public revealAllMap = false;
  public fullMapOpen = false;

  private floorGfx!: Phaser.GameObjects.Graphics;
  private floorRT!: Phaser.GameObjects.RenderTexture;
  private wallsGroup!: Phaser.Physics.Arcade.StaticGroup;
  private obstaclesGroup!: Phaser.Physics.Arcade.StaticGroup;
  private hazardsGroup!: Phaser.Physics.Arcade.StaticGroup;
  private roomDecorObjects: Phaser.GameObjects.GameObject[] = [];
  private roomCtx!: RoomCtx;
  private animatedTorches: AnimatedTorch[] = [];
  private doors: DoorVisual[] = [];
  private doorsLocked = false;

  private enemySystem!: EnemySystem;
  private puzzleSystem!: PuzzleRoomSystem;
  public bossSystem!: BossSystem;

  // Iluminación dinámica suave del jugador + espada pixel-art + viñeta
  private playerLight!: Phaser.GameObjects.Image;
  /** Espada y escudo LPC apilados sobre el caballero. */
  private gearLayers!: PlayerGearLayers;
  private roomVignette!: Phaser.GameObjects.Image;

  // Controles
  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    J: Phaser.Input.Keyboard.Key;
    T: Phaser.Input.Keyboard.Key;
    N: Phaser.Input.Keyboard.Key;
    M: Phaser.Input.Keyboard.Key;
    V: Phaser.Input.Keyboard.Key;
    Q: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    F: Phaser.Input.Keyboard.Key;
    X: Phaser.Input.Keyboard.Key;
    I: Phaser.Input.Keyboard.Key;
    ONE: Phaser.Input.Keyboard.Key;
    TWO: Phaser.Input.Keyboard.Key;
    F7: Phaser.Input.Keyboard.Key;
    F8: Phaser.Input.Keyboard.Key;
  };
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;

  // Estado de movilidad / combate estilo Hades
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
    this.doorsLocked = false;
    this.fullMapOpen = false;
  }

  create(): void {
    this.physics.world.setBounds(
      ROOM_INNER_X - 36,
      ROOM_INNER_Y - 36,
      ROOM_INNER_W + 72,
      ROOM_INNER_H + 72
    );

    // v0.6.0: el suelo de la sala se hornea en una sola textura (antes eran ~91 imágenes por sala)
    this.floorRT = this.add
      .renderTexture(ROOM_INNER_X, ROOM_INNER_Y, ROOM_INNER_W, ROOM_INNER_H)
      .setOrigin(0, 0)
      .setDepth(0);
    this.floorGfx = this.add.graphics().setDepth(0);
    this.wallsGroup = this.physics.add.staticGroup();
    this.obstaclesGroup = this.physics.add.staticGroup();
    this.hazardsGroup = this.physics.add.staticGroup();

    // v0.11.1: los enemigos viven en la simulación (un SimWorld por piso)
    this.enemySystem = new EnemySystem(this, this.simWorld);
    this.puzzleSystem = new PuzzleRoomSystem(this, () => this.match.puzzle, () => this.pSim);
    this.roomCtx = this.buildRoomCtx();
    this.bossSystem = new BossSystem(this, () => this.simWorld, () => this.pSim);

    // Halo de luz cálida sutil alrededor del jugador
    this.playerLight = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y, 'light_glow_soft')
      .setTint(0xfde68a)
      .setAlpha(0.22)
      .setScale(1.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(8);

    // Crear jugador: caballero LPC de 4 direcciones (x/y = centro del torso)
    this.player = this.physics.add.sprite(ROOM_CENTER_X, ROOM_CENTER_Y, playerSheetKey(), PLAYER_START_FRAME);
    this.player.setOrigin(PLAYER_ORIGIN.x, PLAYER_ORIGIN.y);
    this.player.setDepth(10);
    this.player.setCircle(PLAYER_BODY.radius, PLAYER_BODY.offsetX, PLAYER_BODY.offsetY);
    // v0.11.2: el cuerpo lo mueve la simulación; el de Phaser solo sigue al sprite para los
    // solapes que aún son de Phaser (pinchos y balas del jefe, fases 5 y 6).
    (this.player.body as Phaser.Physics.Arcade.Body).moves = false;

    // Espada y escudo LPC: siguen la mano y el brazo del caballero en cada frame
    this.gearLayers = new PlayerGearLayers(this, this.player);

    // Viñeta atmosférica sobre los bordes de la mazmorra.
    // v0.8.5: fija a la pantalla (en las salas XL la cámara se mueve).
    this.roomVignette = this.add
      .image(600, 380, 'room_vignette')
      .setScale(2)
      .setDepth(17)
      .setAlpha(0.85)
      .setScrollFactor(0);

    // Colisiones permanentes (v0.11.2: el jugador choca con muros y rocas en la simulación)
    // v0.11.1: enemigos y balas enemigas chocan con muros, rocas y puertas en la simulación
    // (syncSimGeometry); aquí solo se conecta el golpe de las balas al jugador.
    // v0.11.5: las balas del jefe son balas enemigas de la simulación (chocan y golpean allí)

    // v0.11.4: los pinchos se revisan en la simulación (`stepHazards` → evento `hazardTouched`)

    // v0.6.0 (optimización): un solo emisor reutilizable para todas las chispas
    this.sparkEmitter = this.add
      .particles(0, 0, 'pixel_spark', {
        emitting: false,
        speed: { min: 70, max: 200 },
        lifespan: { min: 160, max: 260 },
        alpha: { start: 1, end: 0 },
        scale: [1, 2],
        maxParticles: 400
      })
      .setDepth(15);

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
          sparks: (x, y, c, n) => this.spawnPixelSparks(x, y, c, n)
        })
      );
    }

    // Configurar controles
    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.keys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      SPACE: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      SHIFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      J: kb.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      T: kb.addKey(Phaser.Input.Keyboard.KeyCodes.T),
      N: kb.addKey(Phaser.Input.Keyboard.KeyCodes.N),
      M: kb.addKey(Phaser.Input.Keyboard.KeyCodes.M),
      V: kb.addKey(Phaser.Input.Keyboard.KeyCodes.V),
      Q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      R: kb.addKey(Phaser.Input.Keyboard.KeyCodes.R),
      F: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      X: kb.addKey(Phaser.Input.Keyboard.KeyCodes.X),
      I: kb.addKey(Phaser.Input.Keyboard.KeyCodes.I),
      ONE: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      TWO: kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      F7: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F7),
      F8: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F8)
    };

    // Clic derecho = acción secundaria de la clase (escudo, qorilazo): sin menú contextual
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.isAnyModalOpen() || this.fullMapOpen) return;
      // v0.11.2: el clic entra al próximo comando (se despacha en update)
      if (pointer.rightButtonDown()) {
        this.pendingPressed |= BTN.secondary;
        return;
      }
      if (pointer.leftButtonDown()) this.pendingPressed |= BTN.attack;
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.rightButtonDown()) this.pendingReleased |= BTN.secondary;
    });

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
    this.predictor = new MovePredictor(this.pSim.id);
    const off = net.onMatch((m) => this.netQueue.push(m));
    this.events.once('shutdown', off);
  }

  private isAnyModalOpen(): boolean {
    return isCodexOpen() || isGeneratorModalOpen() || isPuzzleNoteModalOpen() || isGamePanelOpen();
  }

  /**
   * Cursor en coordenadas del mundo. v0.8.5: se recalcula con la cámara, porque en las salas XL
   * la cámara se mueve aunque el mouse esté quieto.
   */
  private pointerWorld(): { x: number; y: number } | null {
    const ptr = this.input.activePointer;
    if (!ptr || (ptr.x === 0 && ptr.y === 0)) return null;
    const w = ptr.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return { x: w.x, y: w.y };
  }

  private getAimAngle(): number {
    const w = this.pointerWorld();
    return w ? Phaser.Math.Angle.Between(this.player.x, this.player.y, w.x, w.y) : this.pState.facingAngle;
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

  public startNewDungeon(
    seed: string,
    floor: number = 1,
    sizePreset: MapSizePreset = this.mapSizePreset,
    resetPlayerStats: boolean = false
  ): void {
    this.currentSeed = seed;
    if (this.netPlay) {
      // v0.12.6: la run nueva la arma el servidor (orden de depuración)
      if (resetPlayerStats) {
        announceNewRun(seed);
        this.ultimateAnnounced = false;
        this.pendingLevelPanels = false;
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
      this.ultimateAnnounced = false;
      this.pendingLevelPanels = false;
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
    this.hintRoomId = null;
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

  // ============================== HUB ENTRE PISOS ==============================
  private clearRoomObjects(): void {
    this.enemySystem.clearAll();
    this.puzzleSystem.clear();
    this.bossSystem.clear();
    this.kit.clear();
    for (const a of this.allies.values()) a.clear();
    this.obstaclesGroup.clear(true, true);
    this.hazardsGroup.clear(true, true);
    this.wallsGroup.clear(true, true);
    for (const d of this.doors) {
      d.sprite.destroy();
      d.blocker.destroy();
    }
    this.doors = [];
    for (const obj of this.roomDecorObjects) {
      this.tweens.killTweensOf(obj);
      obj.destroy();
    }
    this.roomDecorObjects = [];
    this.animatedTorches = [];
    this.pickups.clear();
    this.consumables.clear();
    hideNoteBanner();
  }

  // v0.12.4: los lugares del campamento son los de la simulación (`sim/run/matchFlow.ts`)
  private static readonly HUB_SHOP = CAMP.shop;
  private static readonly HUB_FORGE = CAMP.forge;
  private static readonly HUB_PORTAL = CAMP.portal;

  /** v0.12.5: la partida ya llevó a los jugadores al campamento (`campEntered`); aquí su dibujo. */
  private showHub(): void {
    this.clearRoomObjects();
    this.inHub = true;
    const hubRoom = {
      id: 'hub',
      gx: -1,
      gy: -1,
      kind: 'SANCTUARY',
      minimapIcon: 'NONE',
      distanceFromStart: 0,
      doors: {},
      visited: true,
      discovered: true,
      cleared: true,
      chestOpened: true,
      chestRewardTier: 'COMUN',
      sanctuaryUsed: true,
      secretHidden: false,
      bushes: []
    } as unknown as DungeonRoom;
    this.currentRoom = hubRoom;
    this.drawRoomFloorAndWalls(hubRoom);
    this.player.setPosition(this.pSim.body.x, this.pSim.body.y);
    this.doorsLocked = false;

    const label = (x: number, y: number, text: string, color: string) =>
      this.add
        .text(x, y, text, {
          fontFamily: 'Consolas, "Segoe UI", monospace',
          fontSize: '13px',
          fontStyle: 'bold',
          color,
          align: 'center',
          backgroundColor: '#110c15ee',
          padding: { x: 8, y: 3 }
        })
        .setOrigin(0.5)
        .setDepth(8);

    const rug = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 20, 'rug_ceremonial').setDepth(1);
    const fire = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 30, 'torch_prop').setDepth(4).setScale(1.3);
    const fireGlow = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y + 26, 'light_glow_soft')
      .setTint(0xf97316)
      .setAlpha(0.4)
      .setScale(2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);
    this.animatedTorches.push({ sprite: fire, texA: 'torch_prop', texB: 'torch_prop_alt', glow: fireGlow, phaseOffset: 0 });

    const H = PlayScene;
    const shop = this.add.image(H.HUB_SHOP.x, H.HUB_SHOP.y, 'hub_shop').setDepth(5);
    const forge = this.add.image(H.HUB_FORGE.x, H.HUB_FORGE.y, 'hub_forge').setDepth(5);
    const forgeGlow = this.add
      .image(H.HUB_FORGE.x + 22, H.HUB_FORGE.y - 30, 'light_glow_soft')
      .setTint(0xf97316)
      .setAlpha(0.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(4);
    const portal = this.add.image(H.HUB_PORTAL.x, H.HUB_PORTAL.y, 'hub_portal').setDepth(5);
    this.tweens.add({ targets: portal, angle: 360, duration: 6000, repeat: -1 });
    const portalGlow = this.add
      .image(H.HUB_PORTAL.x, H.HUB_PORTAL.y, 'light_glow_soft')
      .setTint(0x818cf8)
      .setAlpha(0.45)
      .setScale(1.8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(4);

    this.roomDecorObjects.push(
      rug,
      fire,
      fireGlow,
      shop,
      forge,
      forgeGlow,
      portal,
      portalGlow,
      label(H.HUB_SHOP.x, H.HUB_SHOP.y + 58, '🛒 Tienda [E]\nPociones y bombas', '#fde68a'),
      label(H.HUB_FORGE.x, H.HUB_FORGE.y + 52, '⚒️ Forja [E]\nRecurso + oro → pieza maestra', '#fdba74'),
      label(
        H.HUB_PORTAL.x,
        H.HUB_PORTAL.y + 58,
        `🌀 Entrar al ${this.dungeon.biome.name} [E]`,
        '#c7d2fe'
      ),
      label(ROOM_CENTER_X, ROOM_INNER_Y + ROOM_INNER_H - 22, '🎒 Inventario [I] · 📖 Códice [TAB]', '#a7f3d0')
    );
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
    if (this.hintRoomId === room.id) this.hintRoomId = null;

    this.drawRoomFloorAndWalls(room);
    this.player.setPosition(this.pSim.body.x, this.pSim.body.y);
    // v0.8.5: en las salas XL la cámara sigue al jugador
    if (room.xl) {
      this.cameras.main.startFollow(this.player, true, 0.15, 0.15);
      this.cameras.main.centerOn(this.player.x, this.player.y);
    }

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
      sparks: (x, y, c, n) => this.spawnPixelSparks(x, y, c, n),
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
      addDecor: (...objs) => {
        this.roomDecorObjects.push(...objs);
      },
      doorTo: (roomId) => {
        const d = this.doors.find((door) => door.targetRoomId === roomId);
        return d ? { x: d.x, y: d.y } : undefined;
      },
      showToast: (msg) => this.showToast(msg),
      setDoorsLocked: (locked) => this.setDoorsLocked(locked),
      spawnPixelSparks: (x, y, color, count) => this.spawnPixelSparks(x, y, color, count),
      spawnDecorativeCornerPots: () => this.spawnDecorativeCornerPots(),
      spawnTerrain: (terrain) => this.spawnTerrain(terrain),
      collideWithWalls: (obj) => {
        const col = this.physics.add.collider(obj, this.wallsGroup);
        this.roomDecorObjects.push(col as unknown as Phaser.GameObjects.GameObject);
      },
      refreshStats: () => this.refreshStats(),
      syncHud: () => this.syncHud(),
      showChestLoot: (use) => this.showChestLoot(use),
      clearHintFor: (roomId) => {
        if (this.hintRoomId === roomId) this.hintRoomId = null;
      },
      takeFloorOneGuide: () => {
        if (this.floorOneGuideShown) return false;
        this.floorOneGuideShown = true;
        return true;
      },
      showXpGain: (amount, grant, x, y) => this.showXpGain(amount, grant, x, y),
      missingPageHint: (pageId) => this.missingPageHint(pageId),
      simAlpha: () => this.simFrame.alpha,
      later: (ms, fn) => {
        this.time.delayedCall(ms, fn);
      }
    };
  }

  private getBiomeSuffix(): 'b1' | 'b2' | 'b3' {
    const idx = ((Math.max(1, this.dungeon.floorNumber) - 1) % 3) + 1;
    return idx === 1 ? 'b1' : idx === 2 ? 'b2' : 'b3';
  }

  /**
   * Construye piso de losas Pixel Art con grietas/musgo, muros 3/4 con murales prehispánicos
   * y antorchas de pared norte con iluminación dinámica cálida.
   */
  /** Esquina superior izquierda (en píxeles) de una celda de la sala. */
  private cellRect(room: DungeonRoom, cell: CellOffset): { x: number; y: number } {
    const o = cellTileOrigin(room, cell);
    return { x: ROOM_INNER_X + o.col * TILE_SIZE, y: ROOM_INNER_Y + o.row * TILE_SIZE };
  }

  /**
   * v0.8.5: ajusta medidas, física y cámara a la sala. Las salas de una celda se ven igual que
   * siempre (cámara quieta); las XL agrandan el mundo y la cámara sigue al jugador.
   */
  private applyRoomBounds(room: DungeonRoom): void {
    const fp = roomFootprint(room);
    setRoomBounds(fp.w, fp.h);
    const b = ROOM_BOUNDS;
    this.physics.world.setBounds(b.x - 36, b.y - 36, b.w + 72, b.h + 72);
    if (this.floorRT.width !== b.w || this.floorRT.height !== b.h) {
      // Se crea de nuevo: `resize` deja mal las coordenadas de dibujo de la textura
      this.floorRT.destroy();
      this.floorRT = this.add.renderTexture(b.x, b.y, b.w, b.h).setOrigin(0, 0).setDepth(0);
    }
    const ws = worldSize();
    const cam = this.cameras.main;
    cam.setBounds(0, 0, ws.w, ws.h);
    if (!room.xl) {
      cam.stopFollow();
      cam.setScroll(0, 0);
    }
  }

  /**
   * Construye piso de losas Pixel Art con grietas/musgo, muros 3/4 con murales prehispánicos
   * y antorchas de pared norte con iluminación dinámica cálida.
   * v0.8.5: recorre las celdas de la sala. Entre dos celdas de la misma sala XL no hay muro;
   * las puertas van todas en la celda ancla.
   */
  private drawRoomFloorAndWalls(room: DungeonRoom): void {
    this.floorGfx.clear();
    this.applyRoomBounds(room);

    const bSuffix = this.getBiomeSuffix();
    const tileRng = new SeededRng(`tiles_${this.dungeon.seed}_${room.id}`);
    const cells = roomCells(room);
    const W = ROOM_INNER_W;
    const H = ROOM_INNER_H;
    /** ¿La celda vecina en esa dirección es parte de la misma sala? */
    const open = (cell: CellOffset, dir: Direction) =>
      hasCell(room, cell.dx + DIR_DELTAS[dir].dx, cell.dy + DIR_DELTAS[dir].dy);

    // 1. Suelo de losas Pixel Art 64x64 con variaciones orgánicas por celda
    this.floorRT.clear();
    this.floorRT.beginDraw();
    for (const cell of cells) {
      const o = cellTileOrigin(room, cell);
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          const p = tileToWorld(o.col + c, o.row + r);
          let texKey = `floor_${bSuffix}_${tileRng.int(0, 3)}`;
          if (room.kind === 'PUZZLE') {
            texKey = `floor_puzzle_${tileRng.int(0, 1)}`;
          } else if (room.kind === 'SANCTUARY') {
            texKey = `floor_sanctuary_${tileRng.int(0, 1)}`;
          } else if (room.kind === 'SECRET') {
            texKey = `floor_secret_${tileRng.int(0, 1)}`;
          } else if (room.kind === 'BOSS') {
            texKey = `floor_boss_${tileRng.int(0, 1)}`;
          }

          // Esquina superior izquierda de la celda, en coordenadas de la textura
          this.floorRT.batchDraw(texKey, p.x - TILE_SIZE / 2 - ROOM_INNER_X, p.y - TILE_SIZE / 2 - ROOM_INNER_Y);
        }
      }
    }
    this.floorRT.endDraw();

    // Hueco de las salas en L: se rellena oscuro para que se lea como fuera de la sala
    // (debajo de los muros, que lo tapan en el borde).
    const fp = roomFootprint(room);
    for (let dy = fp.minDy; dy < fp.minDy + fp.h; dy++) {
      for (let dx = fp.minDx; dx < fp.minDx + fp.w; dx++) {
        if (hasCell(room, dx, dy)) continue;
        const { x, y } = this.cellRect(room, { dx, dy });
        this.roomDecorObjects.push(this.add.rectangle(x, y, W, H, 0x0b0810).setOrigin(0, 0).setDepth(-1));
      }
    }

    // Sombra perimetral proyectada por las murallas sobre los bordes del suelo caminable
    this.floorGfx.setDepth(2);
    this.floorGfx.fillStyle(0x09060d, 0.44);
    for (const cell of cells) {
      const { x, y } = this.cellRect(room, cell);
      if (!open(cell, 'N')) this.floorGfx.fillRect(x, y, W, 18); // Norte
    }
    this.floorGfx.fillStyle(0x09060d, 0.28);
    for (const cell of cells) {
      const { x, y } = this.cellRect(room, cell);
      if (!open(cell, 'S')) this.floorGfx.fillRect(x, y + H - 10, W, 10); // Sur
      if (!open(cell, 'W')) this.floorGfx.fillRect(x, y, 10, H); // Oeste
      if (!open(cell, 'E')) this.floorGfx.fillRect(x + W - 10, y, 10, H); // Este
    }

    // Marco interior nítido que delimita el área exacta donde el jugador puede pisar
    this.floorGfx.lineStyle(2, 0x0d0911, 0.85);
    for (const cell of cells) {
      const { x, y } = this.cellRect(room, cell);
      if (!open(cell, 'N')) this.floorGfx.lineBetween(x, y, x + W, y);
      if (!open(cell, 'S')) this.floorGfx.lineBetween(x, y + H, x + W, y + H);
      if (!open(cell, 'W')) this.floorGfx.lineBetween(x, y, x, y + H);
      if (!open(cell, 'E')) this.floorGfx.lineBetween(x + W, y, x + W, y + H);
    }

    const midCol = Math.floor(GRID_COLS / 2); // 6
    const midRow = Math.floor(GRID_ROWS / 2); // 3
    const muralCols = new Set([2, 4, 8, 10]);

    for (const cell of cells) {
      const { x: x0, y: y0 } = this.cellRect(room, cell);
      const isAnchor = cell.dx === 0 && cell.dy === 0;
      const wallN = !open(cell, 'N');
      const wallS = !open(cell, 'S');

      // 2. Muro Norte 3/4 (con esquinas NW/NE y murales tallados) y Muro Sur (con esquinas SW/SE).
      // Las esquinas solo se ponen si la celda de al lado no es de la misma sala.
      const cFrom = open(cell, 'W') ? 0 : -1;
      const cTo = open(cell, 'E') ? GRID_COLS - 1 : GRID_COLS;
      for (let c = cFrom; c <= cTo; c++) {
        const wx = x0 + c * TILE_SIZE + 32;
        if (wallN) {
          if (isAnchor && c === midCol && room.doors.N) {
            this.createDoor('N', room.doors.N, wx, y0 - 32);
          } else {
            const northTex =
              c === -1
                ? `wall_nw_${bSuffix}`
                : c === GRID_COLS
                  ? `wall_ne_${bSuffix}`
                  : muralCols.has(c)
                    ? `wall_mural_${bSuffix}`
                    : `wall_top_${bSuffix}`;
            this.wallsGroup.create(wx, y0 - 32, northTex);
          }
        }

        if (wallS) {
          if (isAnchor && c === midCol && room.doors.S) {
            this.createDoor('S', room.doors.S, wx, y0 + H + 32);
          } else {
            const southTex =
              c === -1
                ? `wall_sw_${bSuffix}`
                : c === GRID_COLS
                  ? `wall_se_${bSuffix}`
                  : `wall_south_${bSuffix}`;
            this.wallsGroup.create(wx, y0 + H + 32, southTex);
          }
        }
      }

      // 3. Muros Oeste y Este con bordillo brillante hacia el interior caminable
      for (let r = 0; r < GRID_ROWS; r++) {
        const wy = y0 + r * TILE_SIZE + 32;
        if (!open(cell, 'W')) {
          if (isAnchor && r === midRow && room.doors.W) {
            this.createDoor('W', room.doors.W, x0 - 32, wy);
          } else {
            this.wallsGroup.create(x0 - 32, wy, `wall_west_${bSuffix}`);
          }
        }

        if (!open(cell, 'E')) {
          if (isAnchor && r === midRow && room.doors.E) {
            this.createDoor('E', room.doors.E, x0 + W + 32, wy);
          } else {
            this.wallsGroup.create(x0 + W + 32, wy, `wall_east_${bSuffix}`);
          }
        }
      }

      // 4. Antorchas murales animadas en el muro norte proyectando luz cálida 2D
      if (!wallN) continue;
      for (const tc of [3, 9]) {
        const tx = x0 + tc * TILE_SIZE + 32;
        const ty = y0 - 22;
        const sconce = this.add.image(tx, ty, 'wall_torch_0').setDepth(4);
        const glow = this.add
          .image(tx, ty + 18, 'light_glow_soft')
          .setTint(0xf97316)
          .setAlpha(0.32)
          .setScale(1.45)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(3);
        this.roomDecorObjects.push(sconce, glow);
        this.animatedTorches.push({
          sprite: sconce,
          texA: 'wall_torch_0',
          texB: 'wall_torch_1',
          glow,
          phaseOffset: tc * 190 + (x0 - ROOM_INNER_X)
        });
      }
    }
  }

  private spawnDecorativeCornerPots(): void {
    const spots = [
      tileToWorld(0, 0),
      tileToWorld(12, 6)
    ];
    for (const s of spots) {
      const pot = this.add.image(s.x, s.y, 'pot_prop').setDepth(4);
      this.roomDecorObjects.push(pot);
    }
  }

  /** v0.6.0: antes creaba una imagen + un tween por chispa; ahora reutiliza las partículas del emisor. */
  private spawnPixelSparks(x: number, y: number, colorHex: number, count: number = 7): void {
    this.sparkEmitter.setParticleTint(colorHex);
    this.sparkEmitter.explode(count, x, y);
  }

  private resolveDoorTexture(neighborKind: RoomKind, locked: boolean): string {
    return doorTextureKey(this.currentRoom.kind, neighborKind, locked);
  }

  private createDoor(dir: Direction, targetRoomId: string, x: number, y: number): void {
    const targetRoom = this.dungeon.rooms[targetRoomId];
    const targetKind: RoomKind = targetRoom ? targetRoom.kind : 'COMBAT';
    const isHiddenSecretWall = Boolean(
      targetRoom && targetRoom.kind === 'SECRET' && targetRoom.secretHidden
    );

    const tex = isHiddenSecretWall ? 'wall_cracked' : this.resolveDoorTexture(targetKind, false);
    const sprite = this.add.image(x, y, tex).setDepth(2);

    const blocker = this.add.rectangle(x, y, 60, 60, 0x000000, 0);
    this.physics.add.existing(blocker, true);
    const body = blocker.body as Phaser.Physics.Arcade.StaticBody;
    body.enable = isHiddenSecretWall;
    // v0.11.2: la puerta cerrada frena al jugador y a los enemigos en la simulación (syncSimGeometry)

    this.doors.push({
      dir,
      targetRoomId,
      targetKind,
      isHiddenSecretWall,
      x,
      y,
      sprite,
      blocker
    });
  }

  /** Dibujo de las puertas (v0.12.5: si están cerradas lo dice la partida: `terrain.doorsLocked`). */
  private setDoorsLocked(locked: boolean): void {
    this.doorsLocked = locked;
    for (const d of this.doors) {
      if (d.isHiddenSecretWall) {
        d.sprite.setTexture('wall_cracked');
        (d.blocker.body as Phaser.Physics.Arcade.StaticBody).enable = true;
        continue;
      }
      d.sprite.setTexture(this.resolveDoorTexture(d.targetKind, locked));
      const body = d.blocker.body as Phaser.Physics.Arcade.StaticBody;
      body.enable = locked;
    }
  }

  private stopPlayer(): void {
    setPlayerVelocity(this.pSim, 0, 0);
  }

  /** Teclado y mouse → un comando de la simulación (v0.11.2). */
  private buildCommand(): PlayerCommand {
    const k = this.keys;
    const jd = Phaser.Input.Keyboard.JustDown;
    let pressed = this.pendingPressed;
    let released = this.pendingReleased;
    let held = 0;
    this.pendingPressed = 0;
    this.pendingReleased = 0;
    // Se miran las dos teclas del dash para consumir ambos flancos
    const dashSpace = jd(k.SPACE);
    const dashShift = jd(k.SHIFT);
    if (dashSpace || dashShift) pressed |= BTN.dash;
    if (jd(k.J)) pressed |= BTN.attack;
    if (jd(k.E)) pressed |= BTN.interact;
    if (jd(k.ONE)) pressed |= BTN.potion;
    if (jd(k.TWO)) pressed |= BTN.bomb;
    [k.Q, k.R, k.F, k.X].forEach((key, i) => {
      const btn = SKILL_BUTTONS[i];
      if (jd(key)) pressed |= btn;
      if (Phaser.Input.Keyboard.JustUp(key)) released |= btn;
      if (key.isDown) held |= btn;
    });
    if (this.input.activePointer.rightButtonDown()) held |= BTN.secondary;
    const moveX =
      (k.D.isDown || this.cursors.right.isDown ? 1 : 0) - (k.A.isDown || this.cursors.left.isDown ? 1 : 0);
    const moveY =
      (k.S.isDown || this.cursors.down.isDown ? 1 : 0) - (k.W.isDown || this.cursors.up.isDown ? 1 : 0);
    // El número lo pone cada paso (v0.12.5: un comando por paso de la partida)
    return { seq: this.cmdSeq, moveX, moveY, aim: this.getAimAngle(), held, pressed, released };
  }

  /** Eventos de la simulación que no son de enemigos (jugador y recolectables). */
  /** v0.12.1: acción de menú o consumible del jugador local: la valida y aplica la partida. */
  private act(action: RunAction): ActionResult {
    // v0.12.6: en red la copia responde ya al menú y el servidor la aplica de verdad (si no
    // coincide, su foto completa la corrige)
    const res = applyMatchAction(this.match, this.pSim, action);
    if (this.netPlay && res.ok) net.sendAction(action);
    return res;
  }

  /**
   * v0.12.5: lo que pasó en un paso de la partida, para dibujarlo: efectos, avisos, salas,
   * campamento, golpes, XP y el final de la run. La escena ya no decide nada del juego.
   */
  private onSimEvent(ev: SimEvent): void {
    this.enemySystem.handleEvent(ev);
    switch (ev.type) {
      case 'playerDashed':
        // v0.13.1: los efectos de cada jugador van en el suyo
        if (ev.id === this.pSim.id) this.combat.dashEffects();
        else this.allies.get(ev.id)?.dash();
        break;
      case 'playerHit':
        if (ev.playerId === this.pSim.id) this.playerDamage.onHit(ev);
        else if (ev.taken > 0) this.allies.get(ev.playerId)?.hit();
        break;
      case 'playerDowned':
        // v0.13.2: solo renaces en la sala de inicio; en grupo miras hasta la sala siguiente
        if (ev.playerId === this.pSim.id) {
          this.showToast(
            this.allies.size === 0
              ? '💀 Caíste en combate — Renaciendo en la Cámara de Inicio con salud completa.'
              : '💀 Caíste — Mira a tu grupo: revives con media vida cuando pasen a la siguiente sala.'
          );
        } else {
          const ally = this.allies.get(ev.playerId);
          if (ally) this.showToast(`💀 ${ally.hero.name} cayó — Revive al pasar a la siguiente sala.`);
        }
        break;
      case 'playerLeft': {
        // v0.13.5: un compañero se fue: su héroe sale de la copia (antes de la foto de este tick)
        const ally = this.allies.get(ev.playerId);
        if (!ally) break;
        this.allies.delete(ev.playerId);
        ally.destroy();
        const events = this.match.world.events.length;
        removeMatchPlayer(this.match, ev.playerId);
        this.match.world.events.length = events;
        this.showToast(`🚪 ${ally.hero.name} salió de la partida.`);
        this.syncHud();
        break;
      }
      case 'playerRevived':
        if (ev.playerId === this.pSim.id) {
          this.spawnPixelSparks(this.player.x, this.player.y, 0xfde047, 14);
          this.showToast(`✨ ¡Reviviste! (${ev.hp} de vida)`);
          this.syncHud();
        } else this.allies.get(ev.playerId)?.revived();
        break;
      case 'partyWiped':
        // v0.13.2: run nueva desde 0 (la arma el servidor; llega su campamento en este paso)
        this.currentSeed = ev.seed;
        announceNewRun(ev.seed);
        this.pendingNewRun = true;
        this.ultimateAnnounced = false;
        this.pendingLevelPanels = false;
        this.wipedNotice = true;
        break;
      case 'xpGained':
        // v0.13.0: cada héroe recibe su XP; aquí solo la del jugador de este navegador
        if (ev.playerId !== this.pSim.id) break;
        if (ev.kind) gameEvents.emit('enemy-killed', {
          by: LOCAL_PLAYER,
          kind: ev.kind,
          x: ev.x,
          y: ev.y,
          floor: this.currentFloor,
          level: this.run.level - ev.grant.levelsGained.length
        });
        this.showXpGain(ev.amount, ev.grant, ev.x, ev.y);
        break;
      case 'bossFx':
        if (ev.fx.k === 'sfx') sfx[ev.fx.name]();
        else if (ev.fx.k === 'toast') this.showToast(ev.fx.msg);
        else if (ev.fx.k === 'shake') this.cameras.main.shake(ev.fx.ms, ev.fx.intensity);
        else this.bossSystem.handleFx(ev.fx);
        break;
      case 'bossDefeated':
        this.bossSystem.onDefeated();
        break;
      case 'bossCleared':
        showBossCleared(ev, this.roomCtx, this.pSim.id);
        break;
      case 'roomFx':
        if (ev.fx.k === 'sfx') sfx[ev.fx.name]();
        else if (ev.fx.k === 'toast') this.showToast(ev.fx.msg);
        else this.cameras.main.shake(ev.fx.ms, ev.fx.intensity);
        break;
      case 'pickupCollected':
        if (ev.playerId === this.pSim.id) this.pickups.collected(ev.kind);
        break;
      case 'consumableUsed':
        if (ev.playerId === this.pSim.id) this.consumables.onUsed(ev);
        break;
      case 'bombExploded':
        this.consumables.explosionFx(ev.x, ev.y, ev.r);
        break;
      case 'secretRevealed': {
        const door = this.doors.find((d) => d.targetRoomId === ev.targetRoomId);
        if (door) this.revealSecretDoor(door);
        break;
      }
      case 'classFx':
        if (ev.by !== this.pSim.id && this.allies.has(ev.by)) {
          this.allies.get(ev.by)!.fx(ev.by, ev.fx);
          break;
        }
        playClassFx(
          { scene: this, sprite: this.player, toast: (m) => this.showToast(m), sparks: (x, y, c, n) => this.spawnPixelSparks(x, y, c, n) },
          ev.by,
          ev.fx
        );
        break;
      case 'roomUsed': {
        if (ev.use.kind === 'trapdoor') {
          // La partida baja al campamento del piso siguiente en este paso (`campEntered`)
          sfx.puzzleSolved();
          break;
        }
        const room = this.dungeon.rooms[ev.use.roomId];
        if (room) ROOM_HANDLERS[room.kind].onUsed?.(room, this.roomCtx, ev.use, ev.playerId);
        break;
      }
      case 'roomCleared': {
        const room = this.dungeon.rooms[ev.roomId];
        if (room) ROOM_HANDLERS[room.kind].onCleared?.(room, this.roomCtx);
        break;
      }
      case 'campUsed':
        // La tienda y la forja se abren a quien las usó
        if (ev.playerId === this.pSim.id) this.onCampUsed(ev.spot);
        break;
      case 'campEntered': {
        const fresh = this.viewWorld !== this.simWorld;
        if (fresh) this.onFloorStarted();
        this.showHub();
        if (!fresh) break;
        const pages = this.lastCronicaPages;
        this.lastCronicaPages = [];
        if (this.wipedNotice) {
          this.wipedNotice = false;
          this.showToast('☠️ Cayó todo el grupo — La run empieza de nuevo desde el piso 1.');
          break;
        }
        this.showToast(
          pages.length > 0
            ? `📜 Nuevas hojas de la Crónica del Perú: ${pages.join(' · ')}. Léelas en el Códice [TAB].`
            : `🏕️ Campamento antes del ${this.dungeon.biome.name}${DEBUG_MODE ? ` (Semilla: ${this.currentSeed})` : ''}. Tienda, Forja y Portal [E].`
        );
        break;
      }
      case 'cronicaPages':
        // v0.12.6: las hojas las da la partida (el servidor) al llegar al campamento
        gameEvents.emit('cronica-pages', { topics: ev.topics, floor: this.match.floor });
        this.lastCronicaPages = ev.topics.map((id) => TOPIC_BY_ID[id]?.title ?? `Tema ${id}`);
        break;
      case 'roomEntered':
        this.showRoom(ev.roomId);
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

  /** Sprite del jugador en la posición interpolada de la simulación. */
  private renderPlayer(delta: number): void {
    if (this.predictor) {
      // v0.12.8: el jugador local, donde lo predice el navegador (al ritmo de sus pasos)
      const at = this.predictor.render(this.simClock.alpha, delta);
      this.player.setPosition(at.x, at.y);
      return;
    }
    const p = this.pSim;
    const a = this.simFrame.alpha;
    this.player.setPosition(p.prevX + (p.body.x - p.prevX) * a, p.prevY + (p.body.y - p.prevY) * a);
  }

  /** Una bomba derribó el muro agrietado (la partida ya abrió el paso, evento `secretRevealed`). */
  private revealSecretDoor(door: DoorVisual): void {
    if (!door.isHiddenSecretWall) return;
    door.isHiddenSecretWall = false;
    door.sprite.setTexture('door_secret_open');
    (door.blocker.body as Phaser.Physics.Arcade.StaticBody).enable = false;

    sfx.bossVulnerable();
    this.cameras.main.shake(200, 0.011);
    this.spawnPixelSparks(door.x, door.y, 0xfacc15, 12);

    this.showToast('💥 ¡MURO SECRETO DERRIBADO! Has abierto el pasadizo a la Sala Secreta.');
    this.syncHud();
  }

  private spawnTerrain(interior?: TerrainLayout): void {
    if (!interior) return;
    for (const obs of interior.obstacles) {
      const p = tileToWorld(obs.col, obs.row);
      const rock = this.obstaclesGroup.create(
        p.x,
        p.y,
        'obstacle_rock'
      ) as Phaser.Physics.Arcade.Sprite;
      rock.setDepth(5);
      const body = rock.body as Phaser.Physics.Arcade.StaticBody;
      body.setSize(ROCK_BODY.w, ROCK_BODY.h);
      body.setOffset(ROCK_BODY.offX, ROCK_BODY.offY);
    }
    // v0.12.0: rocas y pinchos ya están en el terreno de la partida (`enterMatchRoom`); aquí su dibujo
    for (const haz of interior.hazards) {
      const p = tileToWorld(haz.col, haz.row);
      const spike = this.hazardsGroup.create(
        p.x,
        p.y,
        'hazard_spikes'
      ) as Phaser.Physics.Arcade.Sprite;
      spike.setDepth(1);
      const body = spike.body as Phaser.Physics.Arcade.StaticBody;
      body.setSize(46, 46);
      body.setOffset(9, 9);
    }
    for (const t of interior.torches ?? []) {
      const p = tileToWorld(t.col, t.row);
      const torch = this.add.image(p.x, p.y, 'torch_prop').setDepth(4);
      const glow = this.add
        .image(p.x, p.y - 4, 'light_glow_soft')
        .setTint(0xf97316)
        .setAlpha(0.36)
        .setScale(1.35)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(3);
      this.roomDecorObjects.push(torch, glow);
      this.animatedTorches.push({
        sprite: torch,
        texA: 'torch_prop',
        texB: 'torch_prop_alt',
        glow,
        phaseOffset: (t.col + t.row) * 140
      });
    }
  }

  /** v0.12.0: la partida ya abrió el cofre (oro + equipo + hoja del Códice); aquí el aviso y los eventos. */
  private showChestLoot(use: ChestUse): void {
    const item = use.item;
    const parts = [`💰 +${use.gold} oro`];
    if (item) {
      const def = ITEM_BY_ID[item.defId];
      parts.push(`${def.icon} ${def.name} (${RARITY_LABEL[item.rarity]}) → Inventario [I]`);
    }
    if (use.pageId) {
      const page = PAGE_BY_ID[use.pageId];
      parts.push(`📜 Hoja «${page.title}»${page.isKey ? ' (CLAVE)' : ''}`);
      gameEvents.emit('page-found', {
        by: LOCAL_PLAYER,
        pageId: use.pageId,
        codexPct: Math.round(globalCodexPct(this.run) * 100)
      });
      if (this.hintRoomId === use.roomId) this.hintRoomId = null;
    }
    gameEvents.emit('chest-opened', { by: LOCAL_PLAYER, kind: use.chest, gold: use.gold, item: item?.defId ?? null, page: use.pageId });
    this.showToast(parts.join(' · '));
    this.refreshStats();
    this.syncHud();
  }

  private missingPageHint(pageId: string): string | null {
    if (hasPage(this.run, pageId)) return null;
    const page = PAGE_BY_ID[pageId];
    const holder = this.dungeon.roomList.find(
      (r) => r.keyPageId === pageId && roomHasPendingReward(r)
    );
    if (holder) {
      this.hintRoomId = holder.id;
      holder.discovered = true;
      this.syncHud();
      return `📖 Te falta la hoja «${page?.title ?? pageId}». Búscala en la sala marcada con ★ en el minimapa (puedes intentarlo igual).`;
    }
    if (this.dungeon.startPageIds.includes(pageId)) {
      this.hintRoomId = this.dungeon.startRoomId;
      this.syncHud();
      return `📖 Te falta la hoja «${page?.title ?? pageId}». Recógela en el atril de la sala de inicio (★).`;
    }
    return `📖 Te falta la hoja «${page?.title ?? pageId}» (puedes intentarlo igual).`;
  }

  // ============================== XP ==============================
  /** Número flotante de XP; si subió de nivel: stats, chispas, aviso y la elección de habilidad. */
  private showXpGain(amount: number, res: XpGrantResult, x: number, y: number): void {
    const pop = this.add
      .text(x, y - 20, `+${amount} XP`, {
        fontFamily: 'Consolas, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#a5f3fc'
      })
      .setOrigin(0.5)
      .setDepth(15);
    this.tweens.add({ targets: pop, y: pop.y - 24, alpha: 0, duration: 700, onComplete: () => pop.destroy() });

    if (res.levelsGained.length > 0) {
      this.refreshStats();
      this.spawnPixelSparks(this.player.x, this.player.y, 0xfde047, 16);
      gameEvents.emit('level-up', { by: LOCAL_PLAYER, level: this.run.level, floor: this.currentFloor });
      this.showToast(`⬆️ ¡NIVEL ${this.run.level}! Stats base +${Math.round(BALANCE.levels.growthPerLevelPct * 100)}%.`);
      if (res.newSkillChoices > 0 || res.ultimateUnlocked) {
        this.pendingLevelPanels = true;
      }
    }
  }

  /** Abre las pantallas de nivel pendientes en un momento seguro (fuera de colisiones). */
  private flushLevelPanels(): void {
    if (!this.pendingLevelPanels || isGamePanelOpen()) return;
    this.pendingLevelPanels = false;
    this.stopPlayer();
    const afterChoice = () => {
      this.refreshStats();
      if (this.run.skillsUnlocked.includes(CLASS_BY_ID[this.run.classId].ultimate) && !this.ultimateAnnounced) {
        this.ultimateAnnounced = true;
        openUltimateUnlockedPanel(this.run, () => this.syncHud());
      }
      this.syncHud();
    };
    if (this.run.pendingSkillChoices > 0) {
      openSkillChoicePanel(this.run, (a) => this.act(a), afterChoice);
    } else {
      afterChoice();
    }
  }
  private ultimateAnnounced = false;

  public showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimerMs = 4400;
    this.syncHud();
  }

  /** Consume pulsaciones acumuladas mientras había un modal abierto (evita reabrirlo al cerrarlo). */
  private drainKeys(): void {
    for (const k of Object.values(this.keys)) {
      Phaser.Input.Keyboard.JustDown(k);
    }
    this.pendingPressed = 0;
    this.pendingReleased = 0;
  }

  update(time: number, delta: number): void {
    // v0.12.6: primero lo que llegó del servidor (fotos y eventos)
    if (this.netPlay) this.pumpNet();
    if (isGamePanelOpen()) {
      this.netIdle(delta);
      this.stopPlayer();
      const closeInv = Phaser.Input.Keyboard.JustDown(this.keys.I) && currentGamePanelTitle()?.includes('Inventario');
      this.drainKeys();
      kitOf(this.match, this.pSim).cancelHeld();
      if (closeInv) closeGamePanel();
      return;
    }
    if (isCodexOpen() || isGeneratorModalOpen()) {
      this.netIdle(delta);
      this.stopPlayer();
      this.drainKeys();
      kitOf(this.match, this.pSim).cancelHeld();
      return;
    }

    if (isPuzzleNoteModalOpen()) {
      this.netIdle(delta);
      this.stopPlayer();
      if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
        sfx.puzzleStepOk();
        closePuzzleNoteModal();
      }
      return;
    }

    // Animar antorchas y halos cálidos 2D estilo Pixel Art
    for (const at of this.animatedTorches) {
      const f = Math.floor((time + at.phaseOffset) / 160) % 2;
      if (at.lastFrame !== f) {
        at.lastFrame = f;
        at.sprite.setTexture(f === 0 ? at.texA : at.texB);
      }
      const flicker = 0.3 + Math.sin((time + at.phaseOffset) * 0.012) * 0.05;
      at.glow.setAlpha(flicker);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.M)) {
      this.fullMapOpen = !this.fullMapOpen;
      this.syncHud();
    }
    if (DEBUG_MODE && Phaser.Input.Keyboard.JustDown(this.keys.V)) {
      this.revealAllMap = !this.revealAllMap;
      if (this.revealAllMap) {
        revealEntireMap(this.dungeon);
      }
      syncGeneratorModalFields(
        this.currentSeed,
        this.currentFloor,
        this.mapSizePreset,
        this.revealAllMap
      );
      this.showToast(
        this.revealAllMap
          ? '👁️ Modo Inspector ON: todas las salas y la Sala Secreta son visibles en el mapa.'
          : '🕶️ Niebla de guerra estilo Isaac restaurada.'
      );
    }

    if (this.fullMapOpen) {
      this.netIdle(delta);
      this.stopPlayer();
      return;
    }

    if (this.toastTimerMs > 0) {
      this.toastTimerMs -= delta;
      if (this.toastTimerMs <= 0) {
        this.toastMessage = '';
      }
    }

    if (DEBUG_MODE && Phaser.Input.Keyboard.JustDown(this.keys.N)) {
      const nextSeed = makeIsaacStyleSeed();
      this.startNewDungeon(nextSeed, 1, this.mapSizePreset, true);
      return;
    }
    if (
      DEBUG_MODE &&
      !this.netPlay &&
      Phaser.Input.Keyboard.JustDown(this.keys.T) &&
      this.currentRoom.kind === 'PUZZLE' &&
      this.currentRoom.puzzle
    ) {
      const order: PuzzleKind[] = ['SECUENCIAL', 'BOOLEANO', 'PARES'];
      const nextKind = order[(order.indexOf(this.currentRoom.puzzle.kind) + 1) % order.length];
      this.currentRoom.chestOpened = false;
      this.currentRoom.puzzle = createPuzzleInstance(
        nextKind,
        `${this.dungeon.seed}_manual_${Date.now()}`
      );
      this.puzzleSystem.buildPuzzleRoom(this.currentRoom, (m) => this.showToast(m));
      this.syncHud();
      return;
    }

    // v0.11.2: el teclado y el mouse se traducen a UN comando por cuadro.
    const cmd = this.buildCommand();

    // v0.6: inventario y depuración
    if (Phaser.Input.Keyboard.JustDown(this.keys.I)) {
      openInventoryPanel(
        this.run,
        (a) => this.act(a),
        () => {
          this.refreshStats();
          this.syncHud();
        },
        () => this.syncHud(),
        // v0.13.1: lo que llevan puestos los compañeros
        (uid) => [...this.allies.values()].find((a) => Object.values(runOf(this.match, a.sim).equipped).includes(uid))?.hero.name ?? null
      );
      return;
    }
    if (DEBUG_MODE && Phaser.Input.Keyboard.JustDown(this.keys.F7)) {
      // Depuración: +150 XP para probar niveles y habilidades
      this.debugOp({ op: 'xp', amount: 150 });
    }
    if (DEBUG_MODE && Phaser.Input.Keyboard.JustDown(this.keys.F8) && this.currentRoom.kind === 'BOSS' && !this.inHub) {
      // En la sala del jefe, "matar a todos" fuerza su siguiente bloqueo
      this.debugOp({ op: 'killAll' });
    }
    this.syncCheats();

    // v0.12.5: UN SOLO PASO DE PARTIDA, el mismo del servidor (`stepMatchFlow`): cada paso fijo
    // recibe un comando (los botones apretados van en el primero) y lo que pasó vuelve como
    // eventos, que aquí solo se dibujan.
    this.carryPressed |= cmd.pressed;
    this.carryReleased |= cmd.released;
    this.simFrame.steps = this.simClock.advance(delta);
    if (this.netPlay) {
      // v0.12.6: los comandos van al servidor; se dibuja entre sus dos últimas fotos
      this.advanceNetClock(delta);
      this.queueNetCommands(cmd, this.simFrame.steps);
      if (!this.netSynced) return;
    } else {
      this.simFrame.alpha = this.simClock.alpha;
      for (let i = 0; i < this.simFrame.steps && !this.flow.over; i++) {
        const c: PlayerCommand = { ...cmd, seq: ++this.cmdSeq, pressed: this.carryPressed, released: this.carryReleased };
        this.carryPressed = 0;
        this.carryReleased = 0;
        for (const ev of stepMatchFlow(this.match, this.flow, [c])) this.onSimEvent(ev);
      }
    }
    this.drawWorld(delta);

    // v0.13.2: caído (cooperativo) eres un fantasma gris que mira hasta la sala siguiente
    const downed = this.pSim.downed;
    if (downed !== this.wasDowned) {
      this.wasDowned = downed;
      if (downed) this.player.setTint(0x64748b).setAlpha(0.35);
      else this.player.clearTint().setAlpha(1);
    }
    // Parpadeo mientras es invulnerable (tras un golpe o un bloqueo perfecto)
    const immune = !downed && this.pState.status.has(STATUS_TAG.immune);
    if (immune) {
      this.player.setAlpha(Math.sin(time * 0.035) > 0 ? 1 : 0.45);
    } else if (this.wasImmune) {
      this.player.setAlpha(1);
      this.player.clearTint();
    }
    this.wasImmune = immune;

    // Animar al caballero LPC y acoplar halo y espada
    const isMoving = (this.predictor?.player ?? this.pSim).moving;
    this.playerLight.setPosition(this.player.x, this.player.y);
    this.updatePlayerFacing(isMoving);

    this.flushLevelPanels();

    if (time - this.lastHudSyncAt >= 50) this.syncHud();
  }

  // ============================== JUEGO POR EL SERVIDOR (v0.12.6) ==============================
  /** Aplica lo que llegó del servidor, en orden: cada foto y luego los eventos de su tick. */
  private pumpNet(): void {
    if (this.netQueue.length === 0) return;
    const queue = this.netQueue;
    this.netQueue = [];
    for (const m of queue) {
      if (m.t === MSG.events) this.netEvents.push(...m.events);
      else if (m.t === MSG.snapshot) this.onNetSnapshot(m.s);
      else if (!m.ok) this.syncHud(); // la foto completa que sigue corrige la copia
    }
  }

  private onNetSnapshot(s: MatchSnapshot): void {
    // Hasta la primera foto completa no hay copia que poner al día (llegó a mitad de partida)
    if (!this.netSynced && !s.full) {
      this.netEvents = [];
      return;
    }
    const first = !this.netSynced;
    this.netSynced = true;
    const res = applySnapshot(this.match, s, first ? 1 : this.simFrame.alpha);
    this.predictor?.reconcile(this.match, this.pSim, s.acks[this.pSim.id] ?? 0, this.simClock.alpha, first || res.roomChanged);
    this.match.world.events = [];
    if (this.revealAllMap && res.dungeonChanged) revealEntireMap(this.dungeon);
    if (first || res.roomChanged || s.ent.tick < this.netShowTick) this.netShowTick = s.ent.tick;
    this.netFromTick = this.netShowTick;
    this.netToTick = s.ent.tick;
    this.simFrame.alpha = this.netAlpha();
    if (res.runChanged) this.refreshStats();
    const events = this.netEvents;
    this.netEvents = [];
    // Sin el evento de llegada (recargó la página, mira desde otra pestaña): la vista sale de la foto
    const arrives = events.some((ev) => ev.type === 'campEntered' || ev.type === 'roomEntered');
    if (!arrives && (first || res.floorChanged || res.roomChanged)) {
      if (first || res.floorChanged) this.onFloorStarted();
      if (this.match.roomId === null) this.showHub();
      else this.showRoom(this.match.roomId);
    }
    for (const ev of events) this.onSimEvent(ev);
  }

  /** Cuánto se avanzó de la foto anterior a la actual según el reloj de dibujo. */
  private netAlpha(): number {
    const span = this.netToTick - this.netFromTick;
    return span > 0 ? Math.min(1, Math.max(0, (this.netShowTick - this.netFromTick) / span)) : 1;
  }

  /** El reloj de dibujo va ~1 tick del servidor detrás de la última foto, a ritmo parejo. */
  private advanceNetClock(delta: number): void {
    const steps = delta / SIM_STEP_MS_CLIENT;
    const behind = this.netToTick - this.netShowTick;
    const rate = Math.min(1.6, Math.max(0.6, 1 + (behind - NET_RENDER_DELAY_STEPS) * 0.12));
    this.netShowTick = Math.min(this.netToTick, this.netShowTick + steps * rate);
    this.simFrame.alpha = this.netAlpha();
  }

  /** Un comando por paso de 60 Hz (el servidor da 3 por tick), en mensajes de unos 3. */
  private queueNetCommands(cmd: PlayerCommand, steps: number): void {
    if (!this.netPlay) return;
    for (let i = 0; i < steps; i++) {
      const c: PlayerCommand = { ...cmd, seq: ++this.cmdSeq, pressed: this.carryPressed, released: this.carryReleased };
      this.netOut.push(c);
      this.predictor?.push(this.match, this.pSim, c);
      this.carryPressed = 0;
      this.carryReleased = 0;
    }
    const now = this.time.now;
    if (this.netOut.length >= 3 || (this.netOut.length > 0 && now - this.netLastSendAt >= NET_TICK_MS)) {
      for (let i = 0; i < this.netOut.length; i += MAX_INPUT_COMMANDS) net.sendInput(this.netOut.slice(i, i + MAX_INPUT_COMMANDS));
      this.netOut = [];
      this.netLastSendAt = now;
    }
  }

  /**
   * Con un menú abierto. Solo: comandos de pausa (el servidor no avanza la partida, como antes).
   * v0.13.1: en grupo la partida sigue: tu héroe se queda quieto y el resto se sigue dibujando.
   */
  private netIdle(delta: number): void {
    if (!this.netPlay) return;
    const steps = this.simClock.advance(delta);
    this.carryPressed = 0;
    this.carryReleased = 0;
    const coop = this.match.players.length > 1;
    this.queueNetCommands({ ...emptyCommand(0), aim: this.getAimAngle(), held: coop ? 0 : BTN.pause }, steps);
    if (coop && this.netSynced) {
      this.advanceNetClock(delta);
      this.drawWorld(delta);
    }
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
      if (this.simWorld.terrain.doorsLocked !== this.doorsLocked) this.setDoorsLocked(this.simWorld.terrain.doorsLocked);
      ROOM_HANDLERS[this.currentRoom.kind].update?.(delta, this.currentRoom, this.roomCtx);
    }
  }

  /** Trucos del panel de depuración: en la partida local o, si cambian, en la del servidor. */
  private syncCheats(): void {
    if (!this.netPlay) {
      this.match.cheats.infiniteHp = debugCheats.infiniteHp;
      this.match.cheats.infiniteMana = debugCheats.infiniteMana;
      return;
    }
    const key = `${debugCheats.infiniteHp}|${debugCheats.infiniteMana}`;
    if (key === this.netCheats || !net.state.welcome?.debug) return;
    this.netCheats = key;
    net.sendDebug({ op: 'cheats', infiniteHp: debugCheats.infiniteHp, infiniteMana: debugCheats.infiniteMana });
  }

  /** Orienta al caballero hacia el cursor (o hacia donde camina) y sincroniza espada y escudo. */
  private updatePlayerFacing(isMoving: boolean): void {
    const aim = this.getAimAngle();

    updatePlayerAnim(this.player, aim, isMoving);
    const sword = getEquipped(this.run, 'sword');
    const shield = CLASS_BY_ID[this.run.classId].usesShield ? getEquipped(this.run, 'shield') : null;
    this.gearLayers.update({
      sword: sword && this.kit.showsEquippedSword() ? sword.rarity : null,
      shield: shield ? shield.rarity : null
    });
  }

  private getRoomHeader(): { title: string; subtitle: string } {
    const r = this.currentRoom;
    if (this.inHub) {
      return {
        title: `🏕️ Campamento — antes del ${this.dungeon.biome.name}`,
        subtitle: 'Tienda (pociones y bombas) · Forja (piezas maestras) · Portal al piso [E]'
      };
    }
    return ROOM_HANDLERS[r.kind].header(r, this.roomCtx);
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

    const header = this.getRoomHeader();
    const run = this.run;
    const xp = xpProgress(run);
    const cls = CLASS_BY_ID[run.classId];
    const kitHud = this.kit.hud();
    const skills = cls.skills.map((id, i) => {
      const def = SKILL_BY_ID[id];
      const st = computeSkillStats(run, id);
      const cd = this.kit.cooldownRemaining(id);
      return {
        key: def.key,
        icon: def.icon,
        name: def.name,
        unlocked: st.unlocked,
        tier: st.tier,
        cooldownRatio: def.cooldownMs > 0 ? Phaser.Math.Clamp(cd / def.cooldownMs, 0, 1) : 0,
        manaCost: st.manaCost,
        affordable: def.requiresFullMana ? run.mana + 1e-6 >= this.stats.maxMana : run.mana + 1e-6 >= st.manaCost,
        badge: kitHud.slotBadges[i] ?? null
      };
    });
    const snap: HudSnapshot = {
      hp: run.hp,
      maxHp: this.stats.maxHp,
      swordDamage: this.stats.swordDamage,
      defense: this.stats.defense,
      level: run.level,
      xpCurrent: xp.current,
      xpNeeded: xp.needed,
      xpRatio: xp.ratio,
      mana: run.mana,
      maxMana: this.stats.maxMana,
      gold: run.gold,
      potions: run.consumables.potion,
      bombs: run.consumables.bomb,
      codexPct: Math.round(globalCodexPct(run) * 100),
      skills,
      charge: kitHud.charge,
      ammo: kitHud.ammo,
      hasShield: Boolean(this.stats.shield),
      usesShield: cls.usesShield,
      controls: cls.controls,
      hintRoomId: this.hintRoomId,
      inHub: this.inHub,
      roomTitle: header.title,
      roomSubtitle: header.subtitle,
      currentRoomId: this.currentRoom.id,
      dungeon: this.dungeon,
      boss: this.currentRoom.kind === 'BOSS' ? this.bossSystem.state : null,
      bossName: this.dungeon.bossProfile.name,
      revealAllMap: this.revealAllMap,
      fullMapOpen: this.fullMapOpen,
      toastMessage: this.toastMessage
    };
    hud.events.emit('sync-hud', snap);
  }
}
