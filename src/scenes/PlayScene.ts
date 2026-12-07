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
  TILE_SIZE,
  tileToWorld
} from '../game/roomGeometry';
import { sfx } from '../game/soundFx';
import type { SpecialRoomInterior } from '../data/roomTemplates';
import {
  generateDungeon,
  pathFromStart,
  revealEntireMap,
  revealNeighbors,
  type Direction,
  type DungeonMap,
  type DungeonRoom,
  type MapSizePreset,
  type RoomKind
} from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
import { createPuzzleInstance, type ChestTier, type PuzzleKind } from '../rules/puzzleRules';
import {
  closePuzzleNoteModal,
  hideNoteBanner,
  isCodexOpen,
  isPuzzleNoteModalOpen,
  toggleCodex
} from '../ui/codexModal';
import {
  isGeneratorModalOpen,
  makeIsaacStyleSeed,
  syncGeneratorModalFields,
  type GeneratorConfigRequest
} from '../ui/generatorModal';
import type { HudScene, HudSnapshot } from './HudScene';
import { BALANCE, RARITY_LABEL } from '../data/balanceConfig';
import { KEY_PAGE_FOR_PUZZLE, KEY_PAGE_SEALS, KEY_PAGE_FINAL, PAGE_BY_ID } from '../data/codexPages';
import { ITEM_BY_ID } from '../data/itemCatalog';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { FINAL_FLOOR } from '../rules/dungeonGenerator';
import { addPage, globalCodexPct, hasPage } from '../rules/codexBook';
import {
  addForgeResource,
  addGold,
  applyChestLoot,
  qualityFromChestTier,
  rollChestLoot,
  useConsumable,
  type ChestKind
} from '../rules/economy';
import { addMana, gainManaOnSwordHit, regenMana } from '../rules/mana';
import { grantXp, xpForBoss, xpForEnemyKind, xpProgress } from '../rules/progression';
import { computeSkillStats } from '../rules/skills';
import { clampRunVitals, computeDamageTaken, computePlayerStats, type PlayerStats } from '../rules/stats';
import { track } from '../rules/telemetry';
import type { ActiveEnemy } from '../game/EnemySystem';
import { SkillSystem } from '../game/SkillSystem';
import { findChestTile } from '../rules/chestPlacement';
import {
  PLAYER_BODY,
  PLAYER_ORIGIN,
  PLAYER_SHEET,
  PLAYER_START_FRAME,
  PlayerGearLayers,
  playPlayerSlash,
  playerGhost,
  updatePlayerAnim
} from '../game/playerSprite';
import { getEquipped } from '../rules/equipment';
import { DEBUG_MODE } from '../game/debugMode';
import { QuizRoomSystem } from '../game/QuizRoomSystem';
import { reportAnswers, reportCronica, reportFloor, session, startRunOnServer } from '../game/session';
import { TOPIC_BY_ID } from '../data/history';
import { pickCronicaTopics } from '../rules/questionGen';
import { prepareQuiz } from '../rules/quizRules';
import { openQuizPanel } from '../ui/quizPanel';
import { resetRun, runCtx } from '../game/runContext';
import { debugCheats } from '../ui/debugPanel';
import { closeGamePanel, currentGamePanelTitle, isGamePanelOpen } from '../ui/gamePanel';
import {
  openForgePanel,
  openInventoryPanel,
  openShopPanel,
  openSkillChoicePanel,
  openUltimateUnlockedPanel,
  openVictoryPanel
} from '../ui/runScreens';

interface Pickup {
  sprite: Phaser.GameObjects.Image;
  kind: 'gold' | 'mana';
  amount: number;
}

interface LiveBomb {
  sprite: Phaser.GameObjects.Image;
  fuseMs: number;
}

const SKILL_ORDER: SkillId[] = ['embiste', 'sierra', 'tajo', 'juicio'];
/** Colisión de las rocas (textura 64×64): igual al dibujo, casi la casilla entera (v0.8.1). */
const ROCK_BODY = { w: 60, h: 52, offX: 2, offY: 4 };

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
  public dungeon!: DungeonMap;
  public currentRoom!: DungeonRoom;
  public player!: Phaser.Physics.Arcade.Sprite;

  // Estadísticas RPG v0.6: TODO sale de runCtx.run + pipeline computePlayerStats (sin campos sueltos)
  private stats!: PlayerStats;
  private get run() {
    return runCtx.run;
  }
  private skillSystem!: SkillSystem;

  // v0.6: hub entre pisos, recolectables, bombas, escudo
  private inHub = false;
  private pickups: Pickup[] = [];
  private bombs: LiveBomb[] = [];
  private shieldHeld = false;
  private shieldRaisedAt = 0;
  private shieldGfx!: Phaser.GameObjects.Graphics;
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private hintRoomId: string | null = null;
  private pendingLevelPanels = false;
  /** v0.6.0: desde update() el HUD se sincroniza a ~20 Hz; los eventos lo siguen forzando al instante. */
  private lastHudSyncAt = -Infinity;

  // Configuración del Generador estilo Isaac
  public currentSeed = 'ISAAC-0001';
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
  private animatedTorches: AnimatedTorch[] = [];
  private doors: DoorVisual[] = [];
  private doorsLocked = false;

  private enemySystem!: EnemySystem;
  private puzzleSystem!: PuzzleRoomSystem;
  private quizSystem!: QuizRoomSystem;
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
  private facingAngle = 0;
  private comboIndex = 0;
  private comboResetMs = 0;
  private attackCooldownMs = 0;
  private attackLungeMs = 0;
  private dashActiveMs = 0;
  private dashCooldownMs = 0;
  private dashDirX = 1;
  private dashDirY = 0;
  private invulnMs = 0;
  private roomTransitionGraceMs = 0;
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
    this.pickups = [];
    this.bombs = [];
    this.shieldHeld = false;
    this.doorsLocked = false;
    this.fullMapOpen = false;
    this.comboIndex = 0;
    this.attackCooldownMs = 0;
    this.dashActiveMs = 0;
    this.dashCooldownMs = 0;
    this.invulnMs = 0;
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

    this.enemySystem = new EnemySystem(this);
    this.puzzleSystem = new PuzzleRoomSystem(this);
    this.quizSystem = new QuizRoomSystem(this);
    this.bossSystem = new BossSystem(this);

    // Halo de luz cálida sutil alrededor del jugador
    this.playerLight = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y, 'light_glow_soft')
      .setTint(0xfde68a)
      .setAlpha(0.22)
      .setScale(1.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(8);

    // Crear jugador: caballero LPC de 4 direcciones (x/y = centro del torso)
    this.player = this.physics.add.sprite(ROOM_CENTER_X, ROOM_CENTER_Y, PLAYER_SHEET, PLAYER_START_FRAME);
    this.player.setOrigin(PLAYER_ORIGIN.x, PLAYER_ORIGIN.y);
    this.player.setDepth(10);
    this.player.setCircle(PLAYER_BODY.radius, PLAYER_BODY.offsetX, PLAYER_BODY.offsetY);
    this.player.setCollideWorldBounds(true);

    // Espada y escudo LPC: siguen la mano y el brazo del caballero en cada frame
    this.gearLayers = new PlayerGearLayers(this, this.player);

    // Viñeta atmosférica sobre los bordes de la mazmorra
    this.roomVignette = this.add
      .image(600, 380, 'room_vignette')
      .setScale(2)
      .setDepth(17)
      .setAlpha(0.85);

    // Colisiones permanentes
    this.physics.add.collider(this.player, this.wallsGroup);
    this.physics.add.collider(this.player, this.obstaclesGroup);
    this.physics.add.collider(this.enemySystem.enemiesGroup, this.wallsGroup);
    this.physics.add.collider(this.enemySystem.enemiesGroup, this.obstaclesGroup);
    this.physics.add.collider(this.enemySystem.enemiesGroup, this.enemySystem.enemiesGroup);

    this.physics.add.collider(this.enemySystem.bulletsGroup, this.obstaclesGroup, (b) => {
      (b as Phaser.Physics.Arcade.Sprite).disableBody(true, true);
    });
    this.physics.add.collider(this.enemySystem.bulletsGroup, this.wallsGroup, (b) => {
      (b as Phaser.Physics.Arcade.Sprite).disableBody(true, true);
    });
    this.physics.add.collider(this.bossSystem.bulletsGroup, this.obstaclesGroup, (b) => {
      (b as Phaser.Physics.Arcade.Sprite).disableBody(true, true);
    });
    this.physics.add.collider(this.bossSystem.bulletsGroup, this.wallsGroup, (b) => {
      (b as Phaser.Physics.Arcade.Sprite).disableBody(true, true);
    });

    this.physics.add.overlap(this.player, this.enemySystem.bulletsGroup, (_p, b) => {
      const bullet = b as Phaser.Physics.Arcade.Sprite;
      if (!bullet.active) return;
      if (this.dashActiveMs > 0) return;
      const body = bullet.body as Phaser.Physics.Arcade.Body;
      // Origen aproximado del disparo (para el arco del escudo): detrás de la bala según su velocidad
      const srcX = bullet.x - body.velocity.x;
      const srcY = bullet.y - body.velocity.y;
      bullet.disableBody(true, true);
      this.damagePlayer((bullet.getData('damage') as number | undefined) ?? 12, srcX, srcY);
    });

    this.physics.add.overlap(this.player, this.bossSystem.bulletsGroup, (_p, b) => {
      const bullet = b as Phaser.Physics.Arcade.Sprite;
      if (!bullet.active) return;
      if (this.dashActiveMs > 0) return;
      const body = bullet.body as Phaser.Physics.Arcade.Body;
      const srcX = bullet.x - body.velocity.x;
      const srcY = bullet.y - body.velocity.y;
      bullet.disableBody(true, true);
      this.damagePlayer(14, srcX, srcY);
    });

    this.physics.add.overlap(this.player, this.hazardsGroup, () => {
      if (this.dashActiveMs > 0) return;
      this.damagePlayer(10);
    });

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
    this.shieldGfx = this.add.graphics().setDepth(12);
    this.skillSystem = new SkillSystem({
      scene: this,
      player: this.player,
      enemies: this.enemySystem,
      boss: this.bossSystem,
      isBossRoom: () => !this.inHub && this.currentRoom?.kind === 'BOSS',
      aimAngle: () => this.getAimAngle(),
      toast: (m) => this.showToast(m),
      sparks: (x, y, c, n) => this.spawnPixelSparks(x, y, c, n),
      onBossDefeated: () => this.onBossDefeated()
    });
    this.enemySystem.onEnemyKilled = (e) => this.onEnemyKilled(e);
    this.puzzleSystem.pillarExtraHint = (room) => this.missingPageHintForPuzzle(room);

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

    // Clic derecho = escudo (mantener): sin menú contextual del navegador
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.isAnyModalOpen() || this.fullMapOpen) return;
      if (pointer.rightButtonDown()) {
        this.raiseShield();
        return;
      }
      if (pointer.leftButtonDown()) {
        const angle = Phaser.Math.Angle.Between(
          this.player.x,
          this.player.y,
          pointer.worldX,
          pointer.worldY
        );
        this.performSwordAttack(angle);
      }
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.rightButtonDown()) this.lowerShield();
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

    this.startNewDungeon(this.currentSeed, 1, 'STANDARD', true);
  }

  private isAnyModalOpen(): boolean {
    return isCodexOpen() || isGeneratorModalOpen() || isPuzzleNoteModalOpen() || isGamePanelOpen();
  }

  private getAimAngle(): number {
    const ptr = this.input.activePointer;
    return ptr && (ptr.worldX !== 0 || ptr.worldY !== 0)
      ? Phaser.Math.Angle.Between(this.player.x, this.player.y, ptr.worldX, ptr.worldY)
      : this.facingAngle;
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
    this.currentFloor = floor;
    this.mapSizePreset = sizePreset;
    this.fullMapOpen = false;

    if (resetPlayerStats) {
      resetRun(seed);
      this.ultimateAnnounced = false;
      this.pendingLevelPanels = false;
      startRunOnServer();
    } else {
      reportFloor(floor);
    }
    this.run.floor = floor;
    this.refreshStats();
    this.hintRoomId = null;

    this.dungeon = generateDungeon(seed, { floor, sizePreset });
    if (this.revealAllMap) {
      revealEntireMap(this.dungeon);
    }
    track('floor_enter', { floor, level: this.run.level, codexPct: Math.round(globalCodexPct(this.run) * 100) });

    syncGeneratorModalFields(seed, floor, sizePreset, this.revealAllMap);
    // v0.6: cada piso (y el inicio de la run) empieza en el Hub: tienda + forja + portal
    this.enterHub();
    const pages = this.grantCronicaPages();
    this.showToast(
      pages.length > 0
        ? `📜 Nuevas hojas de la Crónica del Perú: ${pages.join(' · ')}. Léelas en el Códice [TAB].`
        : `🏕️ Campamento antes del ${this.dungeon.biome.name}${DEBUG_MODE ? ` (Semilla: ${seed})` : ''}. Tienda, Forja y Portal [E].`
    );
  }

  /** v0.5.0: al entrar a cada piso se ganan 2 hojas de la Crónica (temas activos de la clase). */
  private grantCronicaPages(): string[] {
    const fresh = pickCronicaTopics(session.pool, this.run.cronica, session.seen, 2);
    this.run.cronica.push(...fresh);
    reportCronica(fresh);
    if (fresh.length > 0) track('cronica_pages', { topics: fresh, floor: this.currentFloor });
    return fresh.map((id) => TOPIC_BY_ID[id]?.title ?? `Tema ${id}`);
  }

  // ============================== PANEL DE DEBUG (?debug=1) ==============================
  public debugKillAll(): void {
    if (this.inHub) return;
    if (this.currentRoom.kind === 'BOSS' && !this.currentRoom.cleared) {
      this.bossSystem.debugForceNextLock((m) => this.showToast(m), () => this.onBossDefeated());
      return;
    }
    this.enemySystem.debugKillAll();
  }

  public debugOpenDoors(): void {
    if (this.inHub) return;
    this.setDoorsLocked(false);
    this.showToast('[DEBUG] Puertas abiertas.');
  }

  /** En el campamento entra al piso; en un piso baja al siguiente (pasa por el campamento). */
  public debugNextFloor(): void {
    if (this.inHub) {
      this.enterRoom(this.dungeon.startRoomId, null);
      return;
    }
    if (this.currentFloor >= FINAL_FLOOR) {
      this.showToast('[DEBUG] Ya estás en el último piso.');
      return;
    }
    this.descendToNextFloor();
  }

  public descendToNextFloor(): void {
    if (this.currentFloor >= FINAL_FLOOR) return;
    const nextFloor = this.currentFloor + 1;
    this.run.hp = Math.min(this.stats.maxHp, this.run.hp + 25);
    sfx.puzzleSolved();
    this.startNewDungeon(this.currentSeed, nextFloor, this.mapSizePreset, false);
  }

  // ============================== HUB ENTRE PISOS ==============================
  private clearRoomObjects(): void {
    this.enemySystem.clearAll();
    this.puzzleSystem.clear();
    this.quizSystem.clear();
    this.bossSystem.clear();
    this.skillSystem.clear();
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
    for (const p of this.pickups) p.sprite.destroy();
    this.pickups = [];
    for (const b of this.bombs) b.sprite.destroy();
    this.bombs = [];
    this.lowerShield();
    hideNoteBanner();
  }

  private static readonly HUB_SHOP = { x: ROOM_CENTER_X - 300, y: ROOM_CENTER_Y };
  private static readonly HUB_FORGE = { x: ROOM_CENTER_X + 300, y: ROOM_CENTER_Y };
  private static readonly HUB_PORTAL = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y - 110 };

  private enterHub(): void {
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
    this.player.setPosition(ROOM_CENTER_X, ROOM_CENTER_Y + 110);
    (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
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

  private handleHubInteract(): void {
    const H = PlayScene;
    const near = (p: { x: number; y: number }, r: number) =>
      Phaser.Math.Distance.Between(this.player.x, this.player.y, p.x, p.y) < r;
    const after = () => {
      this.refreshStats();
      this.syncHud();
    };
    if (near(H.HUB_SHOP, 100)) {
      openShopPanel(after, after);
    } else if (near(H.HUB_FORGE, 100)) {
      openForgePanel(after, after);
    } else if (near(H.HUB_PORTAL, 90)) {
      this.inHub = false;
      sfx.bossVulnerable();
      this.enterRoom(this.dungeon.startRoomId, null);
      this.showToast(
        `🎲 ${this.dungeon.biome.name} (${this.dungeon.roomList.length} salas) — Jefe: ${this.dungeon.bossProfile.name}`
      );
    }
  }

  public enterRoom(roomId: string, entryFromDir: Direction | null): void {
    const room = this.dungeon.rooms[roomId];
    if (!room) return;
    this.inHub = false;
    this.clearRoomObjects();

    this.currentRoom = room;
    if (this.hintRoomId === room.id) this.hintRoomId = null;
    if (room.kind === 'SECRET') {
      room.secretHidden = false;
    }
    revealNeighbors(this.dungeon.rooms, room);

    this.drawRoomFloorAndWalls(room);

    if (entryFromDir === 'N') {
      this.player.setPosition(ROOM_CENTER_X, ROOM_INNER_Y + 46);
    } else if (entryFromDir === 'S') {
      this.player.setPosition(ROOM_CENTER_X, ROOM_INNER_Y + ROOM_INNER_H - 46);
    } else if (entryFromDir === 'W') {
      this.player.setPosition(ROOM_INNER_X + 46, ROOM_CENTER_Y);
    } else if (entryFromDir === 'E') {
      this.player.setPosition(ROOM_INNER_X + ROOM_INNER_W - 46, ROOM_CENTER_Y);
    } else {
      this.player.setPosition(ROOM_CENTER_X, ROOM_CENTER_Y + 75);
    }
    (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    this.roomTransitionGraceMs = 320;

    if (room.kind === 'START') {
      this.setupStartRoom();
      if (this.currentFloor === 1 && !this.floorOneGuideShown) {
        this.floorOneGuideShown = true;
        this.showFloorOneGuide();
      }
    } else if (room.kind === 'CHEST') {
      this.setupChestRoom(room, false);
    } else if (room.kind === 'SECRET') {
      this.setupChestRoom(room, true);
    } else if (room.kind === 'SANCTUARY') {
      this.setupSanctuaryRoom(room);
    } else if (room.kind === 'COMBAT') {
      this.setupCombatRoom(room);
    } else if (room.kind === 'PUZZLE') {
      if (room.quiz) this.quizSystem.build(room, this.player);
      else this.puzzleSystem.buildPuzzleRoom(room, this.player, (msg) => this.showToast(msg));
      this.spawnDecorativeCornerPots();
      this.setDoorsLocked(false);
    } else if (room.kind === 'BOSS') {
      this.setupBossRoom(room);
    }

    this.syncHud();
  }

  private getBiomeSuffix(): 'b1' | 'b2' | 'b3' {
    const idx = ((Math.max(1, this.dungeon.floorNumber) - 1) % 3) + 1;
    return idx === 1 ? 'b1' : idx === 2 ? 'b2' : 'b3';
  }

  /**
   * Construye piso de losas Pixel Art con grietas/musgo, muros 3/4 con murales prehispánicos
   * y antorchas de pared norte con iluminación dinámica cálida.
   */
  private drawRoomFloorAndWalls(room: DungeonRoom): void {
    this.floorGfx.clear();

    const bSuffix = this.getBiomeSuffix();
    const tileRng = new SeededRng(`tiles_${this.dungeon.seed}_${room.id}`);

    // 1. Suelo de losas Pixel Art 64x64 con variaciones orgánicas por celda
    this.floorRT.clear();
    this.floorRT.beginDraw();
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const p = tileToWorld(c, r);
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
    this.floorRT.endDraw();

    // Sombra perimetral proyectada por las 4 murallas sobre los bordes del suelo caminable
    this.floorGfx.setDepth(2);
    this.floorGfx.fillStyle(0x09060d, 0.44);
    this.floorGfx.fillRect(ROOM_INNER_X, ROOM_INNER_Y, ROOM_INNER_W, 18); // Norte
    this.floorGfx.fillStyle(0x09060d, 0.28);
    this.floorGfx.fillRect(ROOM_INNER_X, ROOM_INNER_Y + ROOM_INNER_H - 10, ROOM_INNER_W, 10); // Sur
    this.floorGfx.fillRect(ROOM_INNER_X, ROOM_INNER_Y, 10, ROOM_INNER_H); // Oeste
    this.floorGfx.fillRect(ROOM_INNER_X + ROOM_INNER_W - 10, ROOM_INNER_Y, 10, ROOM_INNER_H); // Este

    // Marco interior nítido que delimita el área exacta donde el jugador puede pisar
    this.floorGfx.lineStyle(2, 0x0d0911, 0.85);
    this.floorGfx.strokeRect(ROOM_INNER_X, ROOM_INNER_Y, ROOM_INNER_W, ROOM_INNER_H);

    const midCol = Math.floor(GRID_COLS / 2); // 6
    const midRow = Math.floor(GRID_ROWS / 2); // 3
    const muralCols = new Set([2, 4, 8, 10]);

    // 2. Muro Norte 3/4 (con esquinas NW/NE y murales tallados) y Muro Sur (con esquinas SW/SE)
    for (let c = -1; c <= GRID_COLS; c++) {
      const wx = ROOM_INNER_X + c * TILE_SIZE + 32;
      if (c === midCol && room.doors.N) {
        this.createDoor('N', room.doors.N, wx, ROOM_INNER_Y - 32);
      } else {
        const northTex =
          c === -1
            ? `wall_nw_${bSuffix}`
            : c === GRID_COLS
              ? `wall_ne_${bSuffix}`
              : muralCols.has(c)
                ? `wall_mural_${bSuffix}`
                : `wall_top_${bSuffix}`;
        this.wallsGroup.create(wx, ROOM_INNER_Y - 32, northTex);
      }

      if (c === midCol && room.doors.S) {
        this.createDoor('S', room.doors.S, wx, ROOM_INNER_Y + ROOM_INNER_H + 32);
      } else {
        const southTex =
          c === -1
            ? `wall_sw_${bSuffix}`
            : c === GRID_COLS
              ? `wall_se_${bSuffix}`
              : `wall_south_${bSuffix}`;
        this.wallsGroup.create(wx, ROOM_INNER_Y + ROOM_INNER_H + 32, southTex);
      }
    }

    // 3. Muros Oeste y Este con bordillo brillante hacia el interior caminable
    for (let r = 0; r < GRID_ROWS; r++) {
      const wy = ROOM_INNER_Y + r * TILE_SIZE + 32;
      if (r === midRow && room.doors.W) {
        this.createDoor('W', room.doors.W, ROOM_INNER_X - 32, wy);
      } else {
        this.wallsGroup.create(ROOM_INNER_X - 32, wy, `wall_west_${bSuffix}`);
      }

      if (r === midRow && room.doors.E) {
        this.createDoor('E', room.doors.E, ROOM_INNER_X + ROOM_INNER_W + 32, wy);
      } else {
        this.wallsGroup.create(ROOM_INNER_X + ROOM_INNER_W + 32, wy, `wall_east_${bSuffix}`);
      }
    }

    // 4. Antorchas murales animadas en el muro norte proyectando luz cálida 2D
    for (const tc of [3, 9]) {
      const tx = ROOM_INNER_X + tc * TILE_SIZE + 32;
      const ty = ROOM_INNER_Y - 22;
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
        phaseOffset: tc * 190
      });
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
    const k = this.currentRoom.kind;
    if (k === 'BOSS' || neighborKind === 'BOSS') {
      return locked ? 'door_boss_closed' : 'door_boss_open';
    }
    if (k === 'SECRET' || neighborKind === 'SECRET') {
      return locked ? 'door_closed' : 'door_secret_open';
    }
    if (k === 'CHEST' || neighborKind === 'CHEST') {
      return locked ? 'door_treasure_closed' : 'door_treasure_open';
    }
    if (k === 'PUZZLE' || neighborKind === 'PUZZLE') {
      return locked ? 'door_puzzle_closed' : 'door_puzzle_open';
    }
    if (k === 'SANCTUARY' || neighborKind === 'SANCTUARY') {
      return locked ? 'door_sanctuary_closed' : 'door_sanctuary_open';
    }
    return locked ? 'door_closed' : 'door_open';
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
    const col = this.physics.add.collider(this.player, blocker);
    const enemyCol = this.physics.add.collider(this.enemySystem.enemiesGroup, blocker);
    this.roomDecorObjects.push(
      col as unknown as Phaser.GameObjects.GameObject,
      enemyCol as unknown as Phaser.GameObjects.GameObject
    );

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

  private revealSecretDoor(door: DoorVisual): void {
    if (!door.isHiddenSecretWall || this.doorsLocked) return;
    const targetRoom = this.dungeon.rooms[door.targetRoomId];
    if (targetRoom) {
      targetRoom.secretHidden = false;
      targetRoom.discovered = true;
    }
    door.isHiddenSecretWall = false;
    door.sprite.setTexture('door_secret_open');
    (door.blocker.body as Phaser.Physics.Arcade.StaticBody).enable = false;

    sfx.bossVulnerable();
    this.cameras.main.shake(200, 0.011);
    this.spawnPixelSparks(door.x, door.y, 0xfacc15, 12);

    this.showToast('💥 ¡MURO SECRETO DERRIBADO! Has abierto el pasadizo a la Sala Secreta.');
    this.syncHud();
  }

  private spawnInteriorProps(interior?: SpecialRoomInterior): void {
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
    for (const t of interior.torches) {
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

  /**
   * Tutorial del Piso I: flechas en el suelo desde el centro hasta la puerta que
   * lleva por el camino más corto hacia el jefe. Solo en la primera sala y la
   * primera vez; desaparecen al salir (son objetos de la sala).
   */
  private showFloorOneGuide(): void {
    const path = pathFromStart(this.dungeon.rooms, this.dungeon.startRoomId, this.dungeon.bossRoomId, ['SECRET']);
    const door = path.length > 1 ? this.doors.find((d) => d.targetRoomId === path[1].id) : undefined;
    if (!door) return;

    // Empiezan fuera de la alfombra central (≈ 120 px) y terminan antes de la puerta
    const fromX = ROOM_CENTER_X;
    const fromY = ROOM_CENTER_Y;
    const angle = Phaser.Math.Angle.Between(fromX, fromY, door.x, door.y);
    const dist = Phaser.Math.Distance.Between(fromX, fromY, door.x, door.y) - 70;
    const step = 46;
    for (let i = 0, d = 125; d < dist; i++, d += step) {
      const x = fromX + Math.cos(angle) * d;
      const y = fromY + Math.sin(angle) * d;
      const g = this.add.graphics().setDepth(2).setPosition(x, y).setRotation(angle);
      // Chevrón ">" a ras del suelo
      g.lineStyle(5, 0xfde68a, 1);
      g.beginPath();
      g.moveTo(-9, -12);
      g.lineTo(5, 0);
      g.lineTo(-9, 12);
      g.strokePath();
      g.setAlpha(0.25);
      this.tweens.add({ targets: g, alpha: 0.95, duration: 420, delay: i * 140, yoyo: true, repeat: -1, repeatDelay: 600 });
      this.roomDecorObjects.push(g);
    }

    const hint = this.add
      .text(ROOM_CENTER_X, ROOM_INNER_Y + 22, '➜ Sigue las flechas: ese camino lleva al Guardián. Explora las demás salas para encontrar hojas del Códice.', {
        fontFamily: 'Consolas, "Segoe UI", monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fde68a',
        backgroundColor: '#110c15ee',
        padding: { x: 8, y: 3 },
        wordWrap: { width: 760 },
        align: 'center'
      })
      .setOrigin(0.5, 0)
      .setDepth(7);
    this.roomDecorObjects.push(hint);
  }

  private setupStartRoom(): void {
    const rug = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y - 2, 'rug_ceremonial').setDepth(1);
    const dais = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y - 4, 'dais_stone').setDepth(2);
    const warmGlow = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 'light_glow_soft')
      .setTint(0xfbbf24)
      .setAlpha(0.32)
      .setScale(1.7)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);

    const homeTxt = this.add
      .text(
        ROOM_CENTER_X,
        ROOM_CENTER_Y - 68,
        `🏠 ${this.dungeon.biome.name.toUpperCase()}`,
        {
          fontFamily: 'Consolas, "Segoe UI", monospace',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#86efac',
          backgroundColor: '#110c15dd',
          padding: { x: 8, y: 2 }
        }
      )
      .setOrigin(0.5)
      .setDepth(6);

    const stand = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y - 12, 'codex_stand').setDepth(5);
    const standLbl = this.add
      .text(
        ROOM_CENTER_X,
        ROOM_CENTER_Y + 34,
        DEBUG_MODE ? '📖 Códice [E / TAB]  ·  🗺️ Mapa [M]  ·  🎲 Semilla [G]' : '📖 Códice [E / TAB]  ·  🗺️ Mapa [M]',
        {
          fontFamily: 'Consolas, "Segoe UI", monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#fef08a',
          backgroundColor: '#110c15ee',
          padding: { x: 8, y: 3 }
        }
      )
      .setOrigin(0.5)
      .setDepth(6);

    this.spawnDecorativeCornerPots();
    this.roomDecorObjects.push(rug, dais, warmGlow, homeTxt, stand, standLbl);
    this.setDoorsLocked(false);
  }

  private setupChestRoom(room: DungeonRoom, isSecret: boolean): void {
    this.spawnInteriorProps(room.specialInterior);
    this.spawnDecorativeCornerPots();

    const rug = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'rug_ceremonial').setDepth(1);
    const dais = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'dais_stone').setDepth(2);
    const chestGlow = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 4, 'light_glow_soft')
      .setTint(isSecret ? 0xc084fc : 0xfacc15)
      .setAlpha(room.chestOpened ? 0.16 : 0.42)
      .setScale(1.6)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);

    const chestImg = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 6, room.chestOpened ? 'chest_open' : 'chest_unlocked')
      .setDepth(6)
      .setName('free_chest_img');

    const labelStr = room.chestOpened
      ? 'Cofre Abierto'
      : isSecret
        ? `🕯️ Abrir Cofre Secreto (${room.chestRewardTier}) [E]`
        : `🎁 Abrir Cofre ${room.chestRewardTier} [E]`;

    const chestLbl = this.add
      .text(ROOM_CENTER_X, ROOM_CENTER_Y + 40, labelStr, {
        fontFamily: 'Consolas, "Segoe UI", monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: isSecret ? '#f5d0fe' : '#fde68a',
        backgroundColor: '#110c15ee',
        padding: { x: 6, y: 2 }
      })
      .setOrigin(0.5)
      .setDepth(7)
      .setName('free_chest_lbl');

    this.roomDecorObjects.push(rug, dais, chestGlow, chestImg, chestLbl);
    this.setDoorsLocked(false);
  }

  private setupSanctuaryRoom(room: DungeonRoom): void {
    this.spawnInteriorProps(room.specialInterior);

    const rug = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'rug_ceremonial').setDepth(1);
    const dais = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'dais_stone').setDepth(2);
    const sanctGlow = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 'light_glow_soft')
      .setTint(0x34d399)
      .setAlpha(room.sanctuaryUsed ? 0.14 : 0.45)
      .setScale(1.7)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);

    const fountain = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 'sanctuary_fountain')
      .setDepth(6)
      .setAlpha(room.sanctuaryUsed ? 0.55 : 1)
      .setName('sanctuary_fountain_img');

    const lbl = this.add
      .text(
        ROOM_CENTER_X,
        ROOM_CENTER_Y + 40,
        room.sanctuaryUsed
          ? 'Santuario Consumido'
          : '✦ Recibir Bendición Ancestral (+45 Vida y +4 Espada) [E]',
        {
          fontFamily: 'Consolas, "Segoe UI", monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#a7f3d0',
          backgroundColor: '#110c15ee',
          padding: { x: 6, y: 2 }
        }
      )
      .setOrigin(0.5)
      .setDepth(7)
      .setName('sanctuary_fountain_lbl');

    this.roomDecorObjects.push(rug, dais, sanctGlow, fountain, lbl);
    this.setDoorsLocked(false);
  }

  private setupCombatRoom(room: DungeonRoom): void {
    const tpl = room.combatTemplate;
    if (!tpl) return;

    for (const obs of tpl.obstacles) {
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

    for (const haz of tpl.hazards) {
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

    this.enemySystem.setupBushes(room.bushes, room.cleared);

    if (!room.cleared) {
      for (const sp of tpl.initialEnemies) {
        const p = tileToWorld(sp.col, sp.row);
        this.enemySystem.spawnEnemy(p.x, p.y, sp.kind);
      }
      this.setDoorsLocked(true);
    } else {
      this.setDoorsLocked(false);
      if (room.rewardChest && !room.rewardChest.opened) this.spawnRewardChest();
    }
  }

  /** Cofre de recompensa de sala de combate (aparece al limpiarla, si la semilla lo decidió). */
  /** Posición del cofre de recompensa: el centro, o la celda libre más cercana si hay roca, pinchos o arbusto. */
  private rewardChestPos(): { x: number; y: number } {
    const tpl = this.currentRoom.combatTemplate;
    if (!tpl) return { x: ROOM_CENTER_X, y: ROOM_CENTER_Y };
    const tile = findChestTile([...tpl.obstacles, ...tpl.hazards, ...this.currentRoom.bushes]);
    return tileToWorld(tile.col, tile.row);
  }

  private spawnRewardChest(): void {
    const { x, y } = this.rewardChestPos();
    const glow = this.add
      .image(x, y, 'light_glow_soft')
      .setTint(0xfacc15)
      .setAlpha(0.35)
      .setScale(1.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3)
      .setName('reward_chest_glow');
    const img = this.add.image(x, y, 'chest_reward').setDepth(6).setName('reward_chest_img');
    const lbl = this.add
      .text(x, y + 30, '🎁 Cofre de recompensa [E]', {
        fontFamily: 'Consolas, "Segoe UI", monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fde68a',
        backgroundColor: '#110c15ee',
        padding: { x: 6, y: 2 }
      })
      .setOrigin(0.5)
      .setDepth(7)
      .setName('reward_chest_lbl');
    img.setScale(0.3);
    this.tweens.add({ targets: img, scale: 1, duration: 260, ease: 'Back.Out' });
    this.roomDecorObjects.push(glow, img, lbl);
  }

  /** Abre un cofre normal (tesoro, secreto o de combate): oro + equipo + hoja del Códice. */
  private openNormalChest(kind: ChestKind, room: DungeonRoom): void {
    const rng = new SeededRng(`${this.dungeon.seed}::F${this.currentFloor}::${room.id}::${kind}`);
    const loot = rollChestLoot(this.run, kind, rng, room.keyPageId ?? null, this.currentFloor);
    const item = applyChestLoot(this.run, loot);
    sfx.coin();
    const parts = [`💰 +${loot.gold} oro`];
    if (item) {
      const def = ITEM_BY_ID[item.defId];
      parts.push(`${def.icon} ${def.name} (${RARITY_LABEL[item.rarity]}) → Inventario [I]`);
    }
    if (loot.pageId) {
      const page = PAGE_BY_ID[loot.pageId];
      parts.push(`📜 Hoja «${page.title}»${page.isKey ? ' (CLAVE)' : ''}`);
      track('page_found', { pageId: loot.pageId, codexPct: Math.round(globalCodexPct(this.run) * 100) });
      if (this.hintRoomId === room.id) this.hintRoomId = null;
    }
    track('chest_opened', { kind, gold: loot.gold, item: item?.defId ?? null, page: loot.pageId });
    this.showToast(parts.join(' · '));
    this.refreshStats();
    this.syncHud();
  }

  /** Aviso del Pilar si falta la hoja clave de este acertijo, y marca en el minimapa dónde está. */
  private missingPageHintForPuzzle(room: DungeonRoom): string | null {
    if (!room.puzzle) return null;
    const pageId = KEY_PAGE_FOR_PUZZLE[room.puzzle.kind];
    return this.missingPageHint(pageId);
  }

  private missingPageHint(pageId: string): string | null {
    if (hasPage(this.run, pageId)) return null;
    const page = PAGE_BY_ID[pageId];
    const holder = this.dungeon.roomList.find(
      (r) => r.keyPageId === pageId && !(r.kind === 'SANCTUARY' ? r.sanctuaryUsed : r.kind === 'COMBAT' ? r.rewardChest?.opened : r.chestOpened)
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

  private setupBossRoom(room: DungeonRoom): void {
    const sealPage = this.currentFloor >= FINAL_FLOOR ? KEY_PAGE_FINAL : KEY_PAGE_SEALS;
    const hint = this.missingPageHint(sealPage);
    if (hint && !room.cleared) {
      this.time.delayedCall(1800, () => this.showToast(hint));
    }
    if (room.bossArena) {
      this.spawnInteriorProps({
        id: room.bossArena.id,
        obstacles: room.bossArena.obstacles,
        hazards: room.bossArena.hazards,
        torches: room.bossArena.torches
      });
    }

    this.bossSystem.spawnBoss(room.cleared, this.dungeon.bossProfile);
    if (this.bossSystem.sprite) {
      const bossWallCol = this.physics.add.collider(this.bossSystem.sprite, this.wallsGroup);
      this.roomDecorObjects.push(bossWallCol as unknown as Phaser.GameObjects.GameObject);
    }
    if (!room.cleared) {
      this.setDoorsLocked(true);
      this.showToast(
        `💀 ¡${this.dungeon.bossProfile.name.toUpperCase()}! Arena: ${room.bossArena?.name ?? 'Santuario'}`
      );
    } else {
      this.setDoorsLocked(false);
      this.spawnBossTrapdoorAndBanner();
    }
  }

  private performSwordAttack(angle: number): void {
    // Sello 5/5 del Amaru: con la piedra en la mano, el clic la lanza
    if (!this.inHub && this.currentRoom.kind === 'BOSS' && this.bossSystem.isCarryingStone()) {
      this.bossSystem.throwStone(this.player.x, this.player.y, angle);
      return;
    }
    if (this.attackCooldownMs > 0) return;
    // Sin arma (Sierra lanzada), con escudo levantado o durante una habilidad no hay ataque básico
    if (this.skillSystem.isSwordAway() || this.shieldHeld || this.skillSystem.isLockingMovement()) return;

    this.facingAngle = angle;
    this.comboIndex = (this.comboIndex + 1) % 3;
    this.comboResetMs = 950;
    this.attackCooldownMs = this.comboIndex === 0 ? 310 : 215;
    this.attackLungeMs = 90;
    playPlayerSlash(this.player, angle);

    sfx.swordSlash();
    this.enemySystem.resetSwingFlags();
    this.bossSystem.resetSwingFlags();

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(Math.cos(angle) * 240, Math.sin(angle) * 240);

    const isFinisher = this.comboIndex === 0;
    const slashRadius = isFinisher ? 82 : 70;
    const arcHalf = isFinisher ? 1.15 : 0.92;
    const slashColor = isFinisher ? 0xfacc15 : 0xf97316;

    // Estela de espada escalonada estilo Pixel Art + chispas cuadradas
    const slashGfx = this.add.graphics().setDepth(13);
    slashGfx.lineStyle(isFinisher ? 8 : 6, 0x110c15, 0.9);
    slashGfx.beginPath();
    slashGfx.arc(this.player.x, this.player.y, slashRadius, angle - arcHalf, angle + arcHalf, false);
    slashGfx.strokePath();

    slashGfx.lineStyle(isFinisher ? 6 : 4, slashColor, 0.98);
    slashGfx.beginPath();
    slashGfx.arc(this.player.x, this.player.y, slashRadius - 2, angle - arcHalf, angle + arcHalf, false);
    slashGfx.strokePath();

    slashGfx.lineStyle(2, 0xfef9c3, 0.95);
    slashGfx.beginPath();
    slashGfx.arc(
      this.player.x,
      this.player.y,
      slashRadius - 6,
      angle - arcHalf * 0.8,
      angle + arcHalf * 0.8,
      false
    );
    slashGfx.strokePath();

    this.tweens.add({
      targets: slashGfx,
      alpha: 0,
      duration: 155,
      onComplete: () => slashGfx.destroy()
    });

    const hitCenterX = this.player.x + Math.cos(angle) * (slashRadius * 0.55);
    const hitCenterY = this.player.y + Math.sin(angle) * (slashRadius * 0.55);
    const dmg = isFinisher ? Math.round(this.stats.swordDamage * 1.25) : this.stats.swordDamage;

    // Atributo Tier III de la espada maestra: el golpe final lanza una onda corta
    if (isFinisher && this.stats.attributes.includes('ONDA_FINAL')) {
      this.skillSystem.spawnWave(this.player.x, this.player.y, angle, {
        damage: Math.round(this.stats.swordDamage * 0.8),
        range: 260,
        speed: 640,
        pierce: true,
        destroyBullets: false,
        stunMs: 0,
        scale: 0.7
      });
    }

    // 1. Impactar enemigos comunes
    let landedHit = false;
    for (const enemy of [...this.enemySystem.activeEnemies]) {
      if (enemy.hitThisSwing) continue;
      const dist = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        enemy.sprite.x,
        enemy.sprite.y
      );
      const angToEnemy = Phaser.Math.Angle.Between(
        this.player.x,
        this.player.y,
        enemy.sprite.x,
        enemy.sprite.y
      );
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angle - angToEnemy));
      if (dist <= slashRadius + 20 && diff <= arcHalf + 0.38) {
        enemy.hitThisSwing = true;
        landedHit = true;
        this.spawnPixelSparks(enemy.sprite.x, enemy.sprite.y, 0xfef08a, 6);
        this.enemySystem.damageEnemy(enemy, dmg, this.player.x, this.player.y);
      }
    }
    // Maná por golpe acertado (potenciado por el % del Códice); un golpe por tajo
    if (landedHit) gainManaOnSwordHit(this.run);


    // 3. Impactar mecanismos de sala de acertijo
    if (this.currentRoom.kind === 'PUZZLE') {
      this.puzzleSystem.handleSwordHit(
        this.currentRoom,
        hitCenterX,
        hitCenterY,
        46,
        (msg) => this.showToast(msg)
      );
    }

    // 4. Impactar Jefe u Orbes del Jefe
    if (this.currentRoom.kind === 'BOSS' && !this.inHub) {
      const hpBefore = this.bossSystem.state?.hp ?? 0;
      this.bossSystem.handlePlayerSwordArc(
        hitCenterX,
        hitCenterY,
        slashRadius * 0.75,
        dmg,
        (msg) => this.showToast(msg),
        () => this.onBossDefeated()
      );
      const hpAfter = this.bossSystem.state?.hp ?? 0;
      if (hpAfter < hpBefore) gainManaOnSwordHit(this.run);
    }
  }

  // ============================== ESCUDO (clic derecho) ==============================
  private raiseShield(): void {
    if (!this.stats.shield || this.shieldHeld) return;
    if (this.skillSystem.isLockingMovement()) return;
    this.shieldHeld = true;
    this.shieldRaisedAt = this.time.now;
  }

  private lowerShield(): void {
    this.shieldHeld = false;
    this.shieldGfx?.clear();
  }

  private drawShield(): void {
    this.shieldGfx.clear();
    if (!this.shieldHeld || !this.stats.shield) return;
    const a = this.getAimAngle();
    const half = Phaser.Math.DegToRad(this.stats.shield.arcDeg / 2);
    const perfect = this.time.now - this.shieldRaisedAt <= BALANCE.shield.perfectWindowMs;
    this.shieldGfx.lineStyle(perfect ? 7 : 5, perfect ? 0xfde047 : 0x93c5fd, 0.9);
    this.shieldGfx.beginPath();
    this.shieldGfx.arc(this.player.x, this.player.y, 34, a - half, a + half, false);
    this.shieldGfx.strokePath();
    this.shieldGfx.fillStyle(0x60a5fa, 0.12);
    this.shieldGfx.slice(this.player.x, this.player.y, 34, a - half, a + half, false);
    this.shieldGfx.fillPath();
  }

  /** % de daño bloqueado por el escudo según el origen del golpe (0 si está fuera del arco). */
  private shieldBlockFor(srcX?: number, srcY?: number): { pct: number; perfect: boolean } {
    if (!this.shieldHeld || !this.stats.shield || srcX === undefined || srcY === undefined) {
      return { pct: 0, perfect: false };
    }
    const toSrc = Phaser.Math.Angle.Between(this.player.x, this.player.y, srcX, srcY);
    const diff = Math.abs(Phaser.Math.Angle.Wrap(toSrc - this.getAimAngle()));
    if (diff > Phaser.Math.DegToRad(this.stats.shield.arcDeg / 2)) return { pct: 0, perfect: false };
    const perfect = this.time.now - this.shieldRaisedAt <= BALANCE.shield.perfectWindowMs;
    return { pct: perfect ? 100 : this.stats.shield.blockPct, perfect };
  }

  // ============================== CONSUMIBLES ==============================
  private usePotion(): void {
    if (this.run.hp >= this.stats.maxHp) {
      this.showToast('🧪 Ya tienes la vida completa.');
      return;
    }
    if (!useConsumable(this.run, 'potion')) {
      this.showToast('🧪 No te quedan pociones (cómpralas en la Tienda del campamento).');
      return;
    }
    this.run.hp = Math.min(this.stats.maxHp, this.run.hp + BALANCE.economy.potionHeal);
    sfx.heal();
    this.spawnPixelSparks(this.player.x, this.player.y, 0x4ade80, 10);
    track('consumable_used', { kind: 'potion' });
    this.showToast(`🧪 +${BALANCE.economy.potionHeal} de vida.`);
  }

  private dropBomb(): void {
    if (this.inHub) return;
    if (!useConsumable(this.run, 'bomb')) {
      this.showToast('💣 No te quedan bombas (cómpralas en la Tienda del campamento).');
      return;
    }
    const sprite = this.add.image(this.player.x, this.player.y + 8, 'item_bomb').setDepth(7);
    this.tweens.add({ targets: sprite, scale: 1.25, yoyo: true, repeat: -1, duration: 180 });
    this.bombs.push({ sprite, fuseMs: BALANCE.economy.bombFuseMs });
    track('consumable_used', { kind: 'bomb' });
  }

  private explodeBomb(b: LiveBomb): void {
    const { x, y } = b.sprite;
    const r = BALANCE.economy.bombRadius;
    b.sprite.destroy();
    sfx.explosion();
    this.cameras.main.shake(260, 0.016);
    const ring = this.add.circle(x, y, r * 0.4, 0xf97316, 0.65).setDepth(13);
    this.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 320, onComplete: () => ring.destroy() });
    this.spawnPixelSparks(x, y, 0xfb923c, 14);

    for (const e of [...this.enemySystem.activeEnemies]) {
      if (Phaser.Math.Distance.Between(x, y, e.sprite.x, e.sprite.y) <= r) {
        this.enemySystem.damageEnemy(e, BALANCE.economy.bombDamage, x, y, 420);
      }
    }
    this.enemySystem.destroyBulletsInCircle(x, y, r);
    if (this.currentRoom.kind === 'BOSS' && this.bossSystem.bossOverlaps(x, y, r - 30)) {
      this.bossSystem.damageBossDirect(BALANCE.economy.bombDamage, (m) => this.showToast(m), () => this.onBossDefeated());
    }
    // Las bombas también derriban muros agrietados
    if (!this.doorsLocked) {
      for (const d of this.doors) {
        if (d.isHiddenSecretWall && Phaser.Math.Distance.Between(x, y, d.x, d.y) <= r + 40) {
          this.revealSecretDoor(d);
        }
      }
    }
  }

  // ============================== BOTÍN DE ENEMIGOS ==============================
  private onEnemyKilled(e: ActiveEnemy): void {
    this.run.counters.kills += 1;
    const xp = xpForEnemyKind(e.kind);
    track('enemy_killed', { kind: e.kind, floor: this.currentFloor, level: this.run.level });
    this.giveXp(xp, e.sprite.x, e.sprite.y);

    if (Math.random() < BALANCE.economy.enemyGoldChance) {
      const [gMin, gMax] = BALANCE.economy.enemyGold;
      this.spawnPickup('gold', Phaser.Math.Between(gMin, gMax), e.sprite.x - 8, e.sprite.y);
    }
    if (Math.random() < BALANCE.mana.orbDropChance) {
      this.spawnPickup('mana', BALANCE.mana.orbAmount, e.sprite.x + 8, e.sprite.y);
    }
  }

  private spawnPickup(kind: Pickup['kind'], amount: number, x: number, y: number): void {
    const sprite = this.add.image(x, y, kind === 'gold' ? 'pickup_gold' : 'pickup_mana').setDepth(6);
    this.tweens.add({
      targets: sprite,
      x: x + Phaser.Math.Between(-24, 24),
      y: y + Phaser.Math.Between(-24, 24),
      duration: 260,
      ease: 'Cubic.Out'
    });
    this.pickups.push({ sprite, kind, amount });
  }

  private updatePickups(delta: number): void {
    for (const p of [...this.pickups]) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, p.sprite.x, p.sprite.y);
      if (d < 130) {
        const a = Phaser.Math.Angle.Between(p.sprite.x, p.sprite.y, this.player.x, this.player.y);
        const speed = (420 * delta) / 1000;
        p.sprite.x += Math.cos(a) * speed;
        p.sprite.y += Math.sin(a) * speed;
      }
      if (d < 24) {
        if (p.kind === 'gold') {
          addGold(this.run, p.amount);
          sfx.coin();
        } else {
          addMana(this.run, p.amount);
          sfx.pickup();
        }
        p.sprite.destroy();
        this.pickups = this.pickups.filter((x) => x !== p);
      }
    }
  }

  /** Suma XP con número flotante, sube de nivel y abre la elección de habilidad si toca. */
  private giveXp(amount: number, x: number, y: number): void {
    const res = grantXp(this.run, amount);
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
      sfx.levelUp();
      this.spawnPixelSparks(this.player.x, this.player.y, 0xfde047, 16);
      track('level_up', { level: this.run.level, floor: this.currentFloor });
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
    (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    const afterChoice = () => {
      this.refreshStats();
      if (this.run.skillsUnlocked.includes('juicio') && !this.ultimateAnnounced) {
        this.ultimateAnnounced = true;
        openUltimateUnlockedPanel(() => this.syncHud());
      }
      this.syncHud();
    };
    if (this.run.pendingSkillChoices > 0) {
      openSkillChoicePanel(afterChoice);
    } else {
      afterChoice();
    }
  }
  private ultimateAnnounced = false;

  private performDash(moveX: number, moveY: number): void {
    if (this.dashCooldownMs > 0 || this.dashActiveMs > 0) return;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      this.dashDirX = moveX / len;
      this.dashDirY = moveY / len;
    } else {
      this.dashDirX = Math.cos(this.facingAngle);
      this.dashDirY = Math.sin(this.facingAngle);
    }

    this.dashActiveMs = 155;
    this.dashCooldownMs = 520;
    sfx.dash();
    this.spawnPixelSparks(this.player.x, this.player.y + 10, 0x38bdf8, 5);

    for (let i = 1; i <= 2; i++) {
      this.time.delayedCall(i * 40, () => {
        const ghost = playerGhost(this, this.player)
          .setAlpha(0.55)
          .setTintFill(0x38bdf8)
          .setDepth(9);
        this.tweens.add({
          targets: ghost,
          alpha: 0,
          duration: 180,
          onComplete: () => ghost.destroy()
        });
      });
    }
  }

  /**
   * Daño al jugador. Si se conoce el origen (srcX/srcY) el escudo puede bloquearlo dentro de su arco.
   * Orden: inmunidades → escudo (% bloqueado o bloqueo perfecto) → defensa del pipeline.
   */
  private damagePlayer(amount: number, srcX?: number, srcY?: number): void {
    if (debugCheats.infiniteHp) return;
    if (this.invulnMs > 0 || this.dashActiveMs > 0 || this.skillSystem.isInvulnerable()) return;
    const block = this.shieldBlockFor(srcX, srcY);
    if (block.pct > 0) {
      track('shield_block', { perfect: block.perfect, pct: block.pct });
      if (block.perfect) {
        sfx.shieldPerfect();
        this.spawnPixelSparks(this.player.x, this.player.y, 0xfde047, 10);
        this.showToast('🛡️ ¡BLOQUEO PERFECTO!');
        // Guardia de Descarga (escudo maestro Épico): aturde a los enemigos cercanos
        if (this.stats.attributes.includes('GUARDIA_DE_DESCARGA')) {
          const r = BALANCE.shield.perfectStunRadius;
          const ring = this.add.circle(this.player.x, this.player.y, 20, 0x93c5fd, 0.6).setDepth(13);
          this.tweens.add({ targets: ring, scale: r / 20, alpha: 0, duration: 280, onComplete: () => ring.destroy() });
          for (const e of this.enemySystem.activeEnemies) {
            if (Phaser.Math.Distance.Between(this.player.x, this.player.y, e.sprite.x, e.sprite.y) <= r) {
              this.enemySystem.stunEnemy(e, BALANCE.shield.perfectStunMs);
            }
          }
        }
        this.invulnMs = 250;
        return;
      }
      sfx.shieldBlock();
    }

    const taken = computeDamageTaken(amount, this.stats.defense, block.pct);
    if (taken <= 0) return;
    this.run.hp = Math.max(0, this.run.hp - taken);
    this.invulnMs = 680;
    sfx.playerHurt();
    this.cameras.main.shake(150, 0.009);
    this.player.setTint(0xf87171);
    this.spawnPixelSparks(this.player.x, this.player.y, 0xef4444, 7);
    // Armadura maestra Épica: recuperas maná al recibir golpes
    if (this.stats.attributes.includes('MANA_AL_GOLPE')) addMana(this.run, 10);

    if (this.run.hp <= 0) {
      this.run.counters.deaths += 1;
      track('player_death', { floor: this.currentFloor, room: this.currentRoom.kind, level: this.run.level });
      this.run.hp = this.stats.maxHp;
      this.showToast('💀 Caíste en combate — Renaciendo en la Cámara de Inicio con salud completa.');
      this.enterRoom(this.dungeon.startRoomId, null);
    }
    this.syncHud();
  }

  /** Cofre de acertijo: recurso de forja (calidad según errores) + algo de oro. */
  private applyPuzzleReward(tier: ChestTier): void {
    const quality = qualityFromChestTier(tier);
    addForgeResource(this.run, quality, this.currentFloor);
    const [gMin, gMax] = BALANCE.economy.chestGold.puzzle;
    const gold = Phaser.Math.Between(gMin, gMax);
    addGold(this.run, gold);
    this.run.counters.puzzlesSolved += 1;
    const mistakes = this.currentRoom.puzzle?.mistakes ?? this.currentRoom.quiz?.mistakes ?? 0;
    this.run.counters.puzzleMistakes += mistakes;
    track('puzzle_solved', { kind: this.currentRoom.puzzle?.kind ?? 'PREGUNTAS', mistakes, quality });
    sfx.coin();
    this.showToast(
      `⚒️ Recurso de forja ${RARITY_LABEL[quality]} + 💰 ${gold} oro. Fórjalo en el campamento entre pisos.`
    );
    this.syncHud();
  }

  private onBossDefeated(): void {
    if (this.currentRoom.cleared) return;
    this.currentRoom.cleared = true;
    this.setDoorsLocked(false);
    const isFinal = Boolean(this.dungeon.bossProfile.isFinal);
    track(isFinal ? 'final_boss_defeated' : 'boss_defeated', {
      floor: this.currentFloor,
      level: this.run.level,
      codexPct: Math.round(globalCodexPct(this.run) * 100)
    });
    this.giveXp(xpForBoss(this.currentFloor), this.player.x, this.player.y - 30);

    if (isFinal) {
      this.run.finalBossDefeated = true;
      reportFloor(this.currentFloor, true);
      this.showToast('🏆 ¡EL AMARU HA SIDO SELLADO! Fin de la run.');
      this.time.delayedCall(1200, () => {
        openVictoryPanel(() => this.startNewDungeon(makeIsaacStyleSeed(), 1, this.mapSizePreset, true));
      });
      this.syncHud();
      return;
    }

    this.spawnBossTrapdoorAndBanner();
    this.showToast(
      `🏆 ¡${this.dungeon.bossProfile.name.toUpperCase()} DERROTADO! Baja por la Trampilla [E] al campamento del Piso ${this.currentFloor + 1}.`
    );
    this.syncHud();
  }

  private spawnBossTrapdoorAndBanner(): void {
    if (this.dungeon.bossProfile.isFinal) return;
    const trapX = ROOM_CENTER_X;
    const trapY = ROOM_CENTER_Y + 34;

    const glow = this.add
      .image(trapX, trapY, 'light_glow_soft')
      .setTint(0xf59e0b)
      .setAlpha(0.38)
      .setScale(1.4)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);

    const hatch = this.add.image(trapX, trapY, 'trapdoor_open').setDepth(5);
    const hatchLbl = this.add
      .text(trapX, trapY + 46, `🪜 Descender al Piso ${this.currentFloor + 1} [E]`, {
        fontFamily: 'Consolas, "Segoe UI", monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: '#110c15ee',
        padding: { x: 8, y: 3 }
      })
      .setOrigin(0.5)
      .setDepth(8);

    const trophy = this.add
      .text(
        ROOM_CENTER_X,
        ROOM_CENTER_Y - 52,
        `🏆 ¡${this.dungeon.bossProfile.name.toUpperCase()} DERROTADO!\nUsa la Trampilla [E] para bajar al siguiente piso${DEBUG_MODE ? ' o [N] para otra semilla' : ''}`,
        {
          fontFamily: 'Consolas, "Segoe UI", monospace',
          fontSize: '14px',
          fontStyle: 'bold',
          align: 'center',
          color: '#fde047',
          backgroundColor: '#140e1aee',
          padding: { x: 14, y: 8 }
        }
      )
      .setOrigin(0.5)
      .setDepth(12);

    this.roomDecorObjects.push(glow, hatch, hatchLbl, trophy);
  }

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
  }

  update(time: number, delta: number): void {
    if (isGamePanelOpen()) {
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      const closeInv = Phaser.Input.Keyboard.JustDown(this.keys.I) && currentGamePanelTitle()?.includes('Inventario');
      this.drainKeys();
      this.lowerShield();
      if (closeInv) closeGamePanel();
      return;
    }
    if (isCodexOpen() || isGeneratorModalOpen()) {
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      this.drainKeys();
      this.lowerShield();
      return;
    }

    if (isPuzzleNoteModalOpen()) {
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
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
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      return;
    }

    if (this.attackCooldownMs > 0) this.attackCooldownMs -= delta;
    if (this.attackLungeMs > 0) this.attackLungeMs -= delta;
    if (this.dashCooldownMs > 0) this.dashCooldownMs -= delta;
    if (this.roomTransitionGraceMs > 0) this.roomTransitionGraceMs -= delta;
    if (this.comboResetMs > 0) {
      this.comboResetMs -= delta;
      if (this.comboResetMs <= 0) this.comboIndex = 0;
    }
    if (this.invulnMs > 0) {
      this.invulnMs -= delta;
      this.player.setAlpha(Math.sin(time * 0.035) > 0 ? 1 : 0.45);
      if (this.invulnMs <= 0) {
        this.player.setAlpha(1);
        this.player.clearTint();
      }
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
      this.puzzleSystem.buildPuzzleRoom(this.currentRoom, this.player, (m) => this.showToast(m));
      this.syncHud();
      return;
    }

    const moveX =
      (this.keys.D.isDown || this.cursors.right.isDown ? 1 : 0) -
      (this.keys.A.isDown || this.cursors.left.isDown ? 1 : 0);
    const moveY =
      (this.keys.S.isDown || this.cursors.down.isDown ? 1 : 0) -
      (this.keys.W.isDown || this.cursors.up.isDown ? 1 : 0);

    if (
      Phaser.Input.Keyboard.JustDown(this.keys.SPACE) ||
      Phaser.Input.Keyboard.JustDown(this.keys.SHIFT)
    ) {
      this.performDash(moveX, moveY);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.J)) {
      this.performSwordAttack(this.getAimAngle());
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      if (this.inHub) this.handleHubInteract();
      else this.handleInteract();
    }

    // v0.6: inventario, consumibles, habilidades y depuración
    if (Phaser.Input.Keyboard.JustDown(this.keys.I)) {
      openInventoryPanel(
        () => {
          this.refreshStats();
          this.syncHud();
        },
        () => this.syncHud()
      );
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.usePotion();
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.dropBomb();
    // Habilidades (también se pueden practicar en el campamento)
    if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) this.skillSystem.tryCast('embiste');
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) this.skillSystem.tryCast('sierra');
    if (Phaser.Input.Keyboard.JustDown(this.keys.X)) this.skillSystem.tryCast('juicio');
    if (Phaser.Input.Keyboard.JustDown(this.keys.F)) {
      this.lowerShield();
      this.skillSystem.tryCast('tajo');
    }
    if (Phaser.Input.Keyboard.JustUp(this.keys.F) || (!this.keys.F.isDown && this.skillSystem.isChargingTajo())) {
      this.skillSystem.releaseTajo();
    }
    if (DEBUG_MODE && Phaser.Input.Keyboard.JustDown(this.keys.F7)) {
      // Depuración: +150 XP para probar niveles y habilidades
      this.giveXp(150, this.player.x, this.player.y);
    }
    if (DEBUG_MODE && Phaser.Input.Keyboard.JustDown(this.keys.F8) && this.currentRoom.kind === 'BOSS' && !this.inHub) {
      this.bossSystem.debugForceNextLock((m) => this.showToast(m), () => this.onBossDefeated());
    }
    if (this.shieldHeld && !this.input.activePointer.rightButtonDown()) this.lowerShield();

    this.skillSystem.update(delta);

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const shieldFactor = this.shieldHeld ? BALANCE.shield.moveSpeedFactor : 1;
    if (this.skillSystem.isEmbisteActive()) {
      const v = this.skillSystem.embisteVelocity();
      body.setVelocity(v.x, v.y);
    } else if (this.skillSystem.isLockingMovement()) {
      body.setVelocity(0, 0);
    } else if (this.dashActiveMs > 0) {
      this.dashActiveMs -= delta;
      body.setVelocity(this.dashDirX * 590, this.dashDirY * 590);
    } else if (this.attackLungeMs <= 0) {
      const moveSpeed = this.stats.moveSpeed * shieldFactor;
      body.setVelocity(moveX, moveY);
      if (moveX !== 0 || moveY !== 0) {
        body.velocity.normalize().scale(moveSpeed);
        this.facingAngle = Math.atan2(body.velocity.y, body.velocity.x);
      }
    }

    // Animar al caballero LPC y acoplar halo y espada
    const isMoving = body.velocity.lengthSq() > 1;
    this.playerLight.setPosition(this.player.x, this.player.y);
    this.updatePlayerFacing(isMoving);
    this.drawShield();

    // Bombas y recolectables
    for (const b of this.bombs) { // v0.6.0: sin copia (la baja usa filter)
      b.fuseMs -= delta;
      if (b.fuseMs <= 0) {
        this.bombs = this.bombs.filter((x) => x !== b);
        this.explodeBomb(b);
      }
    }
    this.updatePickups(delta);

    const inCombat =
      !this.inHub &&
      ((this.currentRoom.kind === 'COMBAT' || this.currentRoom.kind === 'BOSS') && !this.currentRoom.cleared);
    regenMana(this.run, delta, inCombat);
    if (debugCheats.infiniteMana) this.run.mana = BALANCE.mana.max;

    if (this.inHub) {
      // sin enemigos ni puertas
    } else if (this.currentRoom.kind === 'COMBAT') {
      this.enemySystem.update(delta, this.player.x, this.player.y, (dmg, sx, sy) => {
        this.damagePlayer(dmg, sx, sy);
      });
      if (!this.currentRoom.cleared && !this.enemySystem.hasPendingThreat()) {
        this.currentRoom.cleared = true;
        this.setDoorsLocked(false);
        sfx.puzzleSolved();
        if (this.currentRoom.rewardChest && !this.currentRoom.rewardChest.opened) {
          this.spawnRewardChest();
          this.showToast('✔ ¡Cuarto despejado! Apareció un cofre de recompensa [E].');
        } else {
          this.showToast('✔ ¡Cuarto despejado! Puertas abiertas.');
        }
      }
    } else if (this.currentRoom.kind === 'PUZZLE') {
      this.puzzleSystem.update(delta, this.currentRoom, this.player.x, this.player.y, (m) =>
        this.showToast(m)
      );
    } else if (this.currentRoom.kind === 'BOSS') {
      this.bossSystem.update(
        delta,
        this.player.x,
        this.player.y,
        (amt) => this.damagePlayer(amt, this.bossSystem.sprite?.x, this.bossSystem.sprite?.y),
        (msg) => this.showToast(msg)
      );
    }

    this.flushLevelPanels();

    if (!this.doorsLocked && this.roomTransitionGraceMs <= 0) {
      for (const d of this.doors) {
        if (d.isHiddenSecretWall) continue;
        const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, d.x, d.y);
        if (dist < 38) {
          const oppMap: Record<Direction, Direction> = { N: 'S', S: 'N', E: 'W', W: 'E' };
          this.enterRoom(d.targetRoomId, oppMap[d.dir]);
          return;
        }
      }
    }

    if (time - this.lastHudSyncAt >= 50) this.syncHud();
  }

  /** v0.5.0: Pilar de la Crónica (abre las preguntas) o cofre de la sala de preguntas. */
  private handleQuizInteract(room: DungeonRoom): void {
    const quiz = room.quiz!;
    const action = this.quizSystem.interactionAt(room, this.player.x, this.player.y);
    if (action === 'CHEST') {
      this.quizSystem.openChest(room);
      this.applyPuzzleReward(quiz.chestTier);
      return;
    }
    if (action !== 'PILLAR') return;
    prepareQuiz(quiz, session.pool, this.run.cronica, this.run.answered);
    sfx.puzzleStepOk();
    openQuizPanel(
      quiz,
      (correct) => {
        const last = quiz.results[quiz.results.length - 1];
        this.run.answered.push(last.questionId);
        reportAnswers([last]);
        track('question_answered', { id: last.questionId, topic: last.topic, correct });
        if (correct) sfx.puzzleStepOk();
        else sfx.puzzleFail();
        this.quizSystem.refresh(room);
      },
      () => {
        sfx.puzzleSolved();
        this.quizSystem.refresh(room);
        this.showToast('🔓 Respondiste el Pilar de la Crónica: el cofre se desbloqueó. Ábrelo con [E].');
      }
    );
  }

  private handleInteract(): void {
    if (!this.doorsLocked) {
      for (const d of this.doors) {
        if (d.isHiddenSecretWall) {
          const distWall = Phaser.Math.Distance.Between(this.player.x, this.player.y, d.x, d.y);
          if (distWall < 78) {
            // El muro secreto solo se derriba con una bomba
            this.showToast('🧱 El muro está agrietado... Una bomba [2] podría derribarlo.');
            return;
          }
        }
      }
    }

    if (this.currentRoom.kind === 'START') {
      const d = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        ROOM_CENTER_X,
        ROOM_CENTER_Y - 12
      );
      if (d < 92) {
        // Atril: entrega las hojas clave de respaldo (último recurso de la garantía) y abre el Códice
        const fresh = this.dungeon.startPageIds.filter((id) => addPage(this.run, id));
        if (fresh.length > 0) {
          sfx.pickup();
          for (const id of fresh) track('page_found', { pageId: id, source: 'atril' });
          this.showToast(`📜 El atril te entrega: ${fresh.map((id) => `«${PAGE_BY_ID[id]?.title ?? id}»`).join(', ')}`);
          if (this.hintRoomId === this.currentRoom.id) this.hintRoomId = null;
          this.refreshStats();
        }
        toggleCodex();
      }
      return;
    }

    // Cofre de recompensa de sala de combate
    if (this.currentRoom.kind === 'COMBAT' && this.currentRoom.cleared && this.currentRoom.rewardChest && !this.currentRoom.rewardChest.opened) {
      const chest = this.rewardChestPos();
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, chest.x, chest.y);
      if (d < 80) {
        this.currentRoom.rewardChest.opened = true;
        this.spawnPixelSparks(chest.x, chest.y - 8, 0xfacc15, 10);
        (this.children.getByName('reward_chest_img') as Phaser.GameObjects.Image | null)?.setTexture('chest_open').setScale(0.7);
        (this.children.getByName('reward_chest_lbl') as Phaser.GameObjects.Text | null)?.setText('Cofre Abierto');
        (this.children.getByName('reward_chest_glow') as Phaser.GameObjects.Image | null)?.setAlpha(0.1);
        this.openNormalChest('combat', this.currentRoom);
      }
      return;
    }

    if (
      (this.currentRoom.kind === 'CHEST' || this.currentRoom.kind === 'SECRET') &&
      !this.currentRoom.chestOpened
    ) {
      const d = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        ROOM_CENTER_X,
        ROOM_CENTER_Y
      );
      if (d < 88) {
        this.currentRoom.chestOpened = true;
        sfx.puzzleSolved();
        this.spawnPixelSparks(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 0xfacc15, 10);
        const img = this.children.getByName('free_chest_img') as Phaser.GameObjects.Image | null;
        const lbl = this.children.getByName('free_chest_lbl') as Phaser.GameObjects.Text | null;
        img?.setTexture('chest_open');
        lbl?.setText('Cofre Abierto');
        this.openNormalChest(this.currentRoom.kind === 'SECRET' ? 'secret' : 'treasure', this.currentRoom);
      }
      return;
    }

    if (this.currentRoom.kind === 'SANCTUARY' && !this.currentRoom.sanctuaryUsed) {
      const d = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        ROOM_CENTER_X,
        ROOM_CENTER_Y
      );
      if (d < 90) {
        this.currentRoom.sanctuaryUsed = true;
        // La bendición pasa por el pipeline como capa plana (+4 daño)
        this.run.blessings.damage += 4;
        this.refreshStats();
        this.run.hp = Math.min(this.stats.maxHp, this.run.hp + 45);
        let pageMsg = '';
        const pid = this.currentRoom.keyPageId;
        if (pid && addPage(this.run, pid)) {
          pageMsg = ` · 📜 Hoja «${PAGE_BY_ID[pid]?.title ?? pid}»`;
          track('page_found', { pageId: pid, source: 'santuario' });
          if (this.hintRoomId === this.currentRoom.id) this.hintRoomId = null;
        }
        sfx.puzzleSolved();
        this.spawnPixelSparks(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 0x4ade80, 10);
        const img = this.children.getByName(
          'sanctuary_fountain_img'
        ) as Phaser.GameObjects.Image | null;
        const lbl = this.children.getByName(
          'sanctuary_fountain_lbl'
        ) as Phaser.GameObjects.Text | null;
        img?.setAlpha(0.55);
        lbl?.setText('Santuario Consumido');
        this.showToast(`✦ ¡Bendición Ancestral! +45 Vida y +4 Daño de Espada${pageMsg}`);
        this.syncHud();
      }
      return;
    }

    if (this.currentRoom.kind === 'BOSS' && !this.currentRoom.cleared) {
      this.bossSystem.handleInteract(this.player.x, this.player.y, (m) => this.showToast(m));
      return;
    }

    if (this.currentRoom.kind === 'BOSS' && this.currentRoom.cleared) {
      const d = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        ROOM_CENTER_X,
        ROOM_CENTER_Y + 34
      );
      if (d < 84) {
        this.descendToNextFloor();
      }
      return;
    }

    if (this.currentRoom.kind === 'PUZZLE' && this.currentRoom.quiz) {
      this.handleQuizInteract(this.currentRoom);
      return;
    }

    if (this.currentRoom.kind === 'PUZZLE') {
      this.puzzleSystem.handleInteractKey(
        this.currentRoom,
        this.player.x,
        this.player.y,
        (msg) => this.showToast(msg),
        (tier) => this.applyPuzzleReward(tier),
        this.getAimAngle()
      );
    }
  }

  /** Orienta al caballero hacia el cursor (o hacia donde camina) y sincroniza espada y escudo. */
  private updatePlayerFacing(isMoving: boolean): void {
    const ptr = this.input.activePointer;
    const aim =
      ptr && (ptr.worldX !== 0 || ptr.worldY !== 0)
        ? Phaser.Math.Angle.Between(this.player.x, this.player.y, ptr.worldX, ptr.worldY)
        : this.facingAngle;

    updatePlayerAnim(this.player, aim, isMoving);
    const sword = getEquipped(this.run, 'sword');
    const shield = getEquipped(this.run, 'shield');
    this.gearLayers.update({
      sword: sword && !this.skillSystem.isSwordAway() ? sword.rarity : null,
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
    if (r.kind === 'START') {
      return {
        title: `🏠 ${this.dungeon.biome.name}`,
        subtitle: `${this.dungeon.biome.subtitle}${DEBUG_MODE ? ' · [G] Semilla' : ''} · [M] Mapa`
      };
    }
    if (r.kind === 'CHEST') {
      return {
        title: `🎁 Cámara del Tesoro (${r.chestRewardTier})`,
        subtitle: 'Callejón dorado estilo Isaac — Abre el cofre [E]: oro, equipo y una hoja del Códice'
      };
    }
    if (r.kind === 'SECRET') {
      return {
        title: '🕯️ Sala Secreta Ancestral',
        subtitle: 'Cámara oculta tras muros agrietados entre salas adyacentes — Cofre con mejor botín'
      };
    }
    if (r.kind === 'SANCTUARY') {
      return {
        title: '✦ Santuario de Restauración',
        subtitle: 'Descanso previo al clímax — Cura, templa tu espada y guarda una hoja clave [E]'
      };
    }
    if (r.kind === 'PUZZLE' && r.quiz) {
      return {
        title: '📜 Sala de la Crónica — Preguntas de Historia',
        subtitle: 'Pilar de la Crónica [E] · 3 preguntas de tus hojas de la Crónica · cada error baja la calidad del cofre'
      };
    }
    if (r.kind === 'PUZZLE' && r.puzzle) {
      return {
        title: `❓ Sala de Acertijo — ${r.puzzle.kind}`,
        subtitle: `4 espacios (I–IV) + Pilar del problema [E] + Cofre central${DEBUG_MODE ? ' ([T] cambiar tipo)' : ''}`
      };
    }
    if (r.kind === 'BOSS') {
      return {
        title: `💀 ${this.dungeon.bossProfile.name} — ${r.bossArena?.name ?? 'Santuario'}`,
        subtitle: `${this.dungeon.bossProfile.title} · ${this.dungeon.bossProfile.isFinal ? "5 bloqueos (83·66·50·33·16%)" : "Bloqueos en 75%, 50% y 25%"}`
      };
    }
    if (r.combatTemplate) {
      return {
        title: `⚔️ ${r.combatTemplate.name} (Dist. ${r.distanceFromStart})`,
        subtitle: r.combatTemplate.description
      };
    }
    return { title: 'Cuarto', subtitle: '' };
  }

  private syncHud(): void {
    const hud = this.scene.get('hud') as HudScene | undefined;
    if (!hud || !this.scene.isActive('hud')) return;
    this.lastHudSyncAt = this.time.now;

    const header = this.getRoomHeader();
    const run = this.run;
    const xp = xpProgress(run);
    const skills = SKILL_ORDER.map((id) => {
      const def = SKILL_BY_ID[id];
      const st = computeSkillStats(run, id);
      const cd = this.skillSystem.cooldownRemaining(id);
      return {
        key: def.key,
        icon: def.icon,
        name: def.name,
        unlocked: st.unlocked,
        tier: st.tier,
        cooldownRatio: def.cooldownMs > 0 ? Phaser.Math.Clamp(cd / def.cooldownMs, 0, 1) : 0,
        manaCost: st.manaCost,
        affordable: def.requiresFullMana ? run.mana + 1e-6 >= BALANCE.mana.max : run.mana + 1e-6 >= st.manaCost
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
      tajoCharge: this.skillSystem.isChargingTajo() ? this.skillSystem.tajoChargeRatio() : 0,
      hasShield: Boolean(this.stats.shield),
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
