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
}

export class PlayScene extends Phaser.Scene {
  public dungeon!: DungeonMap;
  public currentRoom!: DungeonRoom;
  public player!: Phaser.Physics.Arcade.Sprite;

  // Estadísticas RPG estilo Hades (persisten entre pisos)
  public hp = 100;
  public maxHp = 100;
  public swordDamage = 28;
  public upgradesCount = 0;

  // Configuración del Generador estilo Isaac
  public currentSeed = 'ISAAC-0001';
  public currentFloor = 1;
  public mapSizePreset: MapSizePreset = 'STANDARD';
  public revealAllMap = false;
  public fullMapOpen = false;

  private floorGfx!: Phaser.GameObjects.Graphics;
  private wallsGroup!: Phaser.Physics.Arcade.StaticGroup;
  private obstaclesGroup!: Phaser.Physics.Arcade.StaticGroup;
  private hazardsGroup!: Phaser.Physics.Arcade.StaticGroup;
  private roomDecorObjects: Phaser.GameObjects.GameObject[] = [];
  private animatedTorches: AnimatedTorch[] = [];
  private doors: DoorVisual[] = [];
  private doorsLocked = false;

  private enemySystem!: EnemySystem;
  private puzzleSystem!: PuzzleRoomSystem;
  public bossSystem!: BossSystem;

  // Iluminación dinámica suave del jugador + espada pixel-art + viñeta
  private playerLight!: Phaser.GameObjects.Image;
  private heldSwordSprite!: Phaser.GameObjects.Image;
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

  constructor() {
    super('play');
  }

  init(): void {
    this.hp = 100;
    this.maxHp = 100;
    this.swordDamage = 28;
    this.upgradesCount = 0;
    this.currentFloor = 1;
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

    this.floorGfx = this.add.graphics().setDepth(0);
    this.wallsGroup = this.physics.add.staticGroup();
    this.obstaclesGroup = this.physics.add.staticGroup();
    this.hazardsGroup = this.physics.add.staticGroup();

    this.enemySystem = new EnemySystem(this);
    this.puzzleSystem = new PuzzleRoomSystem(this);
    this.bossSystem = new BossSystem(this);

    // Halo de luz cálida sutil alrededor del jugador
    this.playerLight = this.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y, 'light_glow_soft')
      .setTint(0xfde68a)
      .setAlpha(0.22)
      .setScale(1.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(8);

    // Crear jugador Pixel Art 3/4
    this.player = this.physics.add.sprite(ROOM_CENTER_X, ROOM_CENTER_Y, 'player_knight');
    this.player.setDepth(10);
    this.player.setCircle(15, 9, 9);
    this.player.setCollideWorldBounds(true);

    // Espada Pixel Art acoplada a la mano del guerrero
    this.heldSwordSprite = this.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'sword_pixel').setDepth(11);
    this.heldSwordSprite.setOrigin(0.15, 0.5);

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
      bullet.disableBody(true, true);
      this.damagePlayer(12);
    });

    this.physics.add.overlap(this.player, this.bossSystem.bulletsGroup, (_p, b) => {
      const bullet = b as Phaser.Physics.Arcade.Sprite;
      if (!bullet.active) return;
      if (this.dashActiveMs > 0) return;
      bullet.disableBody(true, true);
      this.damagePlayer(14);
    });

    this.physics.add.overlap(this.player, this.hazardsGroup, () => {
      if (this.dashActiveMs > 0) return;
      this.damagePlayer(10);
    });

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
      V: kb.addKey(Phaser.Input.Keyboard.KeyCodes.V)
    };

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (isCodexOpen() || isGeneratorModalOpen() || isPuzzleNoteModalOpen() || this.fullMapOpen) return;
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
      this.hp = 100;
      this.maxHp = 100;
      this.swordDamage = 28;
      this.upgradesCount = 0;
    }

    this.dungeon = generateDungeon(seed, { floor, sizePreset });
    if (this.revealAllMap) {
      revealEntireMap(this.dungeon);
    }

    syncGeneratorModalFields(seed, floor, sizePreset, this.revealAllMap);
    this.enterRoom(this.dungeon.startRoomId, null);
    this.showToast(
      `🎲 ${this.dungeon.biome.name} generado (Semilla: ${seed} · ${this.dungeon.roomList.length} salas)`
    );
  }

  public descendToNextFloor(): void {
    const nextFloor = this.currentFloor + 1;
    this.hp = Math.min(this.maxHp, this.hp + 25);
    sfx.puzzleSolved();
    this.startNewDungeon(this.currentSeed, nextFloor, this.mapSizePreset, false);
    this.showToast(
      `🪜 Descendiste al ${this.dungeon.biome.name} (+25 Vida) — Nuevo Jefe: ${this.dungeon.bossProfile.name}`
    );
  }

  public enterRoom(roomId: string, entryFromDir: Direction | null): void {
    const room = this.dungeon.rooms[roomId];
    if (!room) return;

    this.enemySystem.clearAll();
    this.puzzleSystem.clear();
    this.bossSystem.clear();
    this.obstaclesGroup.clear(true, true);
    this.hazardsGroup.clear(true, true);
    this.wallsGroup.clear(true, true);
    for (const d of this.doors) {
      d.sprite.destroy();
      d.blocker.destroy();
    }
    this.doors = [];
    for (const obj of this.roomDecorObjects) {
      obj.destroy();
    }
    this.roomDecorObjects = [];
    this.animatedTorches = [];
    hideNoteBanner();

    this.currentRoom = room;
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
    } else if (room.kind === 'CHEST') {
      this.setupChestRoom(room, false);
    } else if (room.kind === 'SECRET') {
      this.setupChestRoom(room, true);
    } else if (room.kind === 'SANCTUARY') {
      this.setupSanctuaryRoom(room);
    } else if (room.kind === 'COMBAT') {
      this.setupCombatRoom(room);
    } else if (room.kind === 'PUZZLE') {
      this.puzzleSystem.buildPuzzleRoom(room, this.player, (msg) => this.showToast(msg));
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

        const tileSpr = this.add.image(p.x, p.y, texKey).setDepth(0);
        this.roomDecorObjects.push(tileSpr);
      }
    }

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

  private spawnPixelSparks(x: number, y: number, colorHex: number, count: number = 7): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Phaser.Math.FloatBetween(-0.25, 0.25);
      const dist = Phaser.Math.Between(18, 44);
      const sp = this.add
        .image(x, y, 'pixel_spark')
        .setTint(colorHex)
        .setScale(Phaser.Math.Between(1, 2))
        .setDepth(15);
      this.tweens.add({
        targets: sp,
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        alpha: 0,
        duration: Phaser.Math.Between(160, 260),
        onComplete: () => sp.destroy()
      });
    }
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
      body.setSize(48, 44);
      body.setOffset(8, 10);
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
        '📖 Códice [E / TAB]  ·  🗺️ Mapa [M]  ·  🎲 Semilla [G]',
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
      body.setSize(48, 44);
      body.setOffset(8, 10);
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
    }
  }

  private setupBossRoom(room: DungeonRoom): void {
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
    if (this.attackCooldownMs > 0) return;

    this.facingAngle = angle;
    this.comboIndex = (this.comboIndex + 1) % 3;
    this.comboResetMs = 950;
    this.attackCooldownMs = this.comboIndex === 0 ? 310 : 215;
    this.attackLungeMs = 90;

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
    const dmg = isFinisher ? Math.round(this.swordDamage * 1.25) : this.swordDamage;

    // 1. Impactar enemigos comunes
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
        this.spawnPixelSparks(enemy.sprite.x, enemy.sprite.y, 0xfef08a, 6);
        this.enemySystem.damageEnemy(enemy, dmg, this.player.x, this.player.y);
      }
    }

    // 2. Golpear Muros Agrietados para revelar Sala Secreta
    if (!this.doorsLocked) {
      for (const d of this.doors) {
        if (!d.isHiddenSecretWall) continue;
        const distWall = Phaser.Math.Distance.Between(hitCenterX, hitCenterY, d.x, d.y);
        if (distWall <= slashRadius + 24) {
          this.revealSecretDoor(d);
        }
      }
    }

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
    if (this.currentRoom.kind === 'BOSS') {
      this.bossSystem.handlePlayerSwordArc(
        hitCenterX,
        hitCenterY,
        slashRadius * 0.75,
        dmg,
        (msg) => this.showToast(msg),
        () => this.onBossDefeated()
      );
    }
  }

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
        const ghost = this.add
          .image(this.player.x, this.player.y, this.player.texture.key)
          .setFlipX(this.player.flipX)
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

  private damagePlayer(amount: number): void {
    if (this.invulnMs > 0 || this.dashActiveMs > 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnMs = 680;
    sfx.playerHurt();
    this.cameras.main.shake(150, 0.009);
    this.player.setTint(0xf87171);
    this.spawnPixelSparks(this.player.x, this.player.y, 0xef4444, 7);

    if (this.hp <= 0) {
      this.hp = this.maxHp;
      this.showToast('💀 Caíste en combate — Renaciendo en la Cámara de Inicio con salud completa.');
      this.enterRoom(this.dungeon.startRoomId, null);
    }
    this.syncHud();
  }

  private applyRewardUpgrade(tier: ChestTier): void {
    this.upgradesCount += 1;
    if (tier === 'EPICO') {
      this.swordDamage += 12;
      this.maxHp += 30;
      this.hp = Math.min(this.maxHp, this.hp + 45);
      this.showToast('🌟 ¡ BENDICIÓN ÉPICA ! +12 Daño de Espada y +30 Vida Máxima.');
    } else if (tier === 'RARO') {
      this.swordDamage += 8;
      this.maxHp += 20;
      this.hp = Math.min(this.maxHp, this.hp + 30);
      this.showToast('🔷 ¡ MEJORA RARA ! +8 Daño de Espada y +20 Vida Máxima.');
    } else {
      this.swordDamage += 5;
      this.maxHp += 15;
      this.hp = Math.min(this.maxHp, this.hp + 25);
      this.showToast('🔸 ¡ MEJORA COMÚN ! +5 Daño de Espada y +15 Vida Máxima.');
    }
    this.syncHud();
  }

  private onBossDefeated(): void {
    this.currentRoom.cleared = true;
    this.setDoorsLocked(false);
    this.spawnBossTrapdoorAndBanner();
    this.showToast(
      `🏆 ¡${this.dungeon.bossProfile.name.toUpperCase()} DERROTADO! Baja por la Trampilla [E] al Piso ${this.currentFloor + 1} o pulsa [N].`
    );
    this.syncHud();
  }

  private spawnBossTrapdoorAndBanner(): void {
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
        `🏆 ¡${this.dungeon.bossProfile.name.toUpperCase()} DERROTADO!\nUsa la Trampilla [E] para bajar al siguiente piso o [N] para otra semilla`,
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

  update(time: number, delta: number): void {
    if (isCodexOpen() || isGeneratorModalOpen()) {
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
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
      at.sprite.setTexture(f === 0 ? at.texA : at.texB);
      const flicker = 0.3 + Math.sin((time + at.phaseOffset) * 0.012) * 0.05;
      at.glow.setAlpha(flicker);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.M)) {
      this.fullMapOpen = !this.fullMapOpen;
      this.syncHud();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.V)) {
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

    if (Phaser.Input.Keyboard.JustDown(this.keys.N)) {
      const nextSeed = makeIsaacStyleSeed();
      this.startNewDungeon(nextSeed, 1, this.mapSizePreset, true);
      return;
    }
    if (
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
      const ptr = this.input.activePointer;
      const aimAngle =
        ptr && (ptr.worldX !== 0 || ptr.worldY !== 0)
          ? Phaser.Math.Angle.Between(this.player.x, this.player.y, ptr.worldX, ptr.worldY)
          : this.facingAngle;
      this.performSwordAttack(aimAngle);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      this.handleInteract();
    }

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (this.dashActiveMs > 0) {
      this.dashActiveMs -= delta;
      body.setVelocity(this.dashDirX * 590, this.dashDirY * 590);
    } else if (this.attackLungeMs <= 0) {
      const moveSpeed = 245;
      body.setVelocity(moveX, moveY);
      if (moveX !== 0 || moveY !== 0) {
        body.velocity.normalize().scale(moveSpeed);
        this.facingAngle = Math.atan2(body.velocity.y, body.velocity.x);
      }
    }

    // Animar paso Pixel Art del caballero y acoplar halo y espada
    const isMoving = moveX !== 0 || moveY !== 0;
    const walkFrame = isMoving && Math.floor(time / 140) % 2 === 1;
    this.player.setTexture(walkFrame ? 'player_knight_walk' : 'player_knight');
    this.playerLight.setPosition(this.player.x, this.player.y);
    this.updateHeldSwordSprite();

    if (this.currentRoom.kind === 'COMBAT') {
      this.enemySystem.update(delta, this.player.x, this.player.y, () => {
        this.damagePlayer(14);
      });
      if (!this.currentRoom.cleared && !this.enemySystem.hasPendingThreat()) {
        this.currentRoom.cleared = true;
        this.setDoorsLocked(false);
        sfx.puzzleSolved();
        this.showToast('✔ ¡Cuarto despejado! Puertas abiertas.');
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
        (amt) => this.damagePlayer(amt),
        (msg) => this.showToast(msg)
      );
    }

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

    this.syncHud();
  }

  private handleInteract(): void {
    if (!this.doorsLocked) {
      for (const d of this.doors) {
        if (d.isHiddenSecretWall) {
          const distWall = Phaser.Math.Distance.Between(this.player.x, this.player.y, d.x, d.y);
          if (distWall < 78) {
            this.revealSecretDoor(d);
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
        toggleCodex();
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
        this.applyRewardUpgrade(this.currentRoom.chestRewardTier);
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
        this.upgradesCount += 1;
        this.swordDamage += 4;
        this.hp = Math.min(this.maxHp, this.hp + 45);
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
        this.showToast('✦ ¡Bendición Ancestral recibida! +45 Vida restaurada y +4 Daño de Espada.');
        this.syncHud();
      }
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

    if (this.currentRoom.kind === 'PUZZLE') {
      this.puzzleSystem.handleInteractKey(
        this.currentRoom,
        this.player.x,
        this.player.y,
        (msg) => this.showToast(msg),
        (tier) => this.applyRewardUpgrade(tier)
      );
    }
  }

  private updateHeldSwordSprite(): void {
    const ptr = this.input.activePointer;
    const aim =
      ptr && (ptr.worldX !== 0 || ptr.worldY !== 0)
        ? Phaser.Math.Angle.Between(this.player.x, this.player.y, ptr.worldX, ptr.worldY)
        : this.facingAngle;

    if (Math.cos(aim) < -0.18) {
      this.player.setFlipX(true);
    } else if (Math.cos(aim) > 0.18) {
      this.player.setFlipX(false);
    }

    const sideAngle = aim + (this.comboIndex % 2 === 0 ? 0.58 : -0.58);
    const handX = Math.round(this.player.x + Math.cos(sideAngle) * 14);
    const handY = Math.round(this.player.y + Math.sin(sideAngle) * 14);

    this.heldSwordSprite.setPosition(handX, handY);
    this.heldSwordSprite.setRotation(aim);
  }

  private getRoomHeader(): { title: string; subtitle: string } {
    const r = this.currentRoom;
    if (r.kind === 'START') {
      return {
        title: `🏠 ${this.dungeon.biome.name}`,
        subtitle: `${this.dungeon.biome.subtitle} · [G] Semilla · [M] Mapa`
      };
    }
    if (r.kind === 'CHEST') {
      return {
        title: `🎁 Cámara del Tesoro (${r.chestRewardTier})`,
        subtitle: 'Callejón dorado estilo Isaac — Abre el cofre central [E] para mejorar tu equipo'
      };
    }
    if (r.kind === 'SECRET') {
      return {
        title: '🕯️ Sala Secreta Ancestral',
        subtitle: 'Cámara oculta tras muros agrietados entre salas adyacentes — Recompensa Épica'
      };
    }
    if (r.kind === 'SANCTUARY') {
      return {
        title: '✦ Santuario de Restauración',
        subtitle: 'Descanso previo al clímax — Cura salud y templa tu espada [E]'
      };
    }
    if (r.kind === 'PUZZLE' && r.puzzle) {
      return {
        title: `❓ Sala de Acertijo — ${r.puzzle.kind}`,
        subtitle: '4 espacios (I–IV) + Pilar del problema [E] + Cofre central ([T] cambiar tipo)'
      };
    }
    if (r.kind === 'BOSS') {
      return {
        title: `💀 ${this.dungeon.bossProfile.name} — ${r.bossArena?.name ?? 'Santuario'}`,
        subtitle: `${this.dungeon.bossProfile.title} · Bloqueos en 75%, 50% y 25%`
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

    const header = this.getRoomHeader();
    const snap: HudSnapshot = {
      hp: this.hp,
      maxHp: this.maxHp,
      swordDamage: this.swordDamage,
      critBonusPct: 0,
      upgradesCount: this.upgradesCount,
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
