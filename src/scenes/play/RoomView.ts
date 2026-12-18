import Phaser from 'phaser';
import {
  GRID_COLS,
  GRID_ROWS,
  ROOM_BOUNDS,
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  ROOM_INNER_H,
  ROOM_INNER_W,
  ROOM_INNER_X,
  ROOM_INNER_Y,
  setRoomBounds,
  TILE_SIZE,
  tileToWorld,
  worldSize
} from '../../game/roomGeometry';
import { sfx } from '../../game/soundFx';
import { CAMP, rockBodyInTile, rockTiles, standingRocks } from '../../sim';
import type { GridPos } from '../../data/roomTemplates';
import { DIR_DELTAS, doorAt, type Direction, type DungeonMap, type DungeonRoom, type RoomKind } from '../../rules/dungeonGenerator';
import { SeededRng } from '../../rules/prng';
import { cellTileOrigin, hasCell, roomCells, roomFootprint, type CellOffset } from '../../rules/roomShape';
import { doorTextureKey, ROOM_KIND_STYLE } from '../../data/roomKindStyle';
import type { TerrainLayout } from '../rooms';

/**
 * v0.14.8: LA VISTA DE LA SALA (antes dentro de `PlayScene`): suelo, muros, puertas, rocas,
 * pinchos, antorchas y el decorado de la sala o del campamento. Solo dibuja: qué hay en la sala
 * lo decide la partida (`sim/match/rooms.ts`).
 */


export interface DoorVisual {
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

/** Lo que la vista de la sala necesita de la escena. */
export interface RoomViewHost {
  dungeon(): DungeonMap;
  sparks(x: number, y: number, color: number, count?: number): void;
  shake(ms: number, intensity: number): void;
  toast(msg: string): void;
  syncHud(): void;
}

/** v0.12.5: la "sala" del campamento entre pisos (sin puertas ni nada que hacer: solo su dibujo). */
export function campRoom(): DungeonRoom {
  return {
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
}

export class RoomView {
  private floorGfx: Phaser.GameObjects.Graphics;
  private floorRT: Phaser.GameObjects.RenderTexture;
  private readonly walls: Phaser.Physics.Arcade.StaticGroup;
  private readonly obstacles: Phaser.Physics.Arcade.StaticGroup;
  private readonly hazards: Phaser.Physics.Arcade.StaticGroup;
  private decor: Phaser.GameObjects.GameObject[] = [];
  private torches: AnimatedTorch[] = [];
  /** v0.18.5: rocas de la sala (las del diseño), y cuántas rotas hay dibujadas. */
  private rockLayout: readonly GridPos[] | null = null;
  private rockSprites: Phaser.Physics.Arcade.Sprite[] = [];
  private rocksBroken = 0;
  private doors: DoorVisual[] = [];
  /** Tipo de la sala dibujada (para la textura de sus puertas). */
  private kind: RoomKind = 'SANCTUARY';
  /** ¿Las puertas se dibujan cerradas? (lo dice la partida: `terrain.doorsLocked`) */
  doorsLocked = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: RoomViewHost
  ) {
    // v0.6.0: el suelo de la sala se hornea en una sola textura (antes eran ~91 imágenes por sala)
    this.floorRT = scene.add.renderTexture(ROOM_INNER_X, ROOM_INNER_Y, ROOM_INNER_W, ROOM_INNER_H).setOrigin(0, 0).setDepth(0);
    this.floorGfx = scene.add.graphics().setDepth(0);
    this.walls = scene.physics.add.staticGroup();
    this.obstacles = scene.physics.add.staticGroup();
    this.hazards = scene.physics.add.staticGroup();
  }

  /** Borra lo dibujado de la sala anterior (muros, puertas, terreno y decorado). */
  clear(): void {
    this.obstacles.clear(true, true);
    this.rockLayout = null;
    this.rockSprites = [];
    this.rocksBroken = 0;
    this.hazards.clear(true, true);
    this.walls.clear(true, true);
    for (const d of this.doors) {
      d.sprite.destroy();
      d.blocker.destroy();
    }
    this.doors = [];
    for (const obj of this.decor) {
      this.scene.tweens.killTweensOf(obj);
      obj.destroy();
    }
    this.decor = [];
    this.torches = [];
  }

  /** Objetos de la sala que se borran al salir (los agregan las salas de `scenes/rooms/`). */
  addDecor(...objs: Phaser.GameObjects.GameObject[]): void {
    this.decor.push(...objs);
  }

  /** Un objeto que choca con los muros de la sala (su colisión se borra con la sala). */
  collideWithWalls(obj: Phaser.Types.Physics.Arcade.ArcadeColliderType): void {
    const col = this.scene.physics.add.collider(obj, this.walls);
    this.decor.push(col as unknown as Phaser.GameObjects.GameObject);
  }

  /** Dónde está la puerta hacia otra sala. */
  doorTo(roomId: string): { x: number; y: number } | undefined {
    const d = this.doors.find((door) => door.targetRoomId === roomId);
    return d ? { x: d.x, y: d.y } : undefined;
  }

  /** Antorchas y halos cálidos que parpadean (cada cuadro). */
  animate(time: number): void {
    for (const at of this.torches) {
      const f = Math.floor((time + at.phaseOffset) / 160) % 2;
      if (at.lastFrame !== f) {
        at.lastFrame = f;
        at.sprite.setTexture(f === 0 ? at.texA : at.texB);
      }
      at.glow.setAlpha(0.3 + Math.sin((time + at.phaseOffset) * 0.012) * 0.05);
    }
  }

  private biomeSuffix(): 'b1' | 'b2' | 'b3' {
    const idx = ((Math.max(1, this.host.dungeon().floorNumber) - 1) % 3) + 1;
    return idx === 1 ? 'b1' : idx === 2 ? 'b2' : 'b3';
  }

  /** Esquina superior izquierda (en píxeles) de una celda de la sala. */
  private cellRect(room: DungeonRoom, cell: CellOffset): { x: number; y: number } {
    const o = cellTileOrigin(room, cell);
    return { x: ROOM_INNER_X + o.col * TILE_SIZE, y: ROOM_INNER_Y + o.row * TILE_SIZE };
  }

  /**
   * v0.8.5: ajusta medidas, física y cámara a la sala. Las salas de una celda se ven igual que
   * siempre (cámara quieta); las XL agrandan el mundo y la cámara sigue al jugador.
   */
  private applyBounds(room: DungeonRoom): void {
    const fp = roomFootprint(room);
    setRoomBounds(fp.w, fp.h);
    const b = ROOM_BOUNDS;
    this.scene.physics.world.setBounds(b.x - 36, b.y - 36, b.w + 72, b.h + 72);
    if (this.floorRT.width !== b.w || this.floorRT.height !== b.h) {
      // Se crea de nuevo: `resize` deja mal las coordenadas de dibujo de la textura
      this.floorRT.destroy();
      this.floorRT = this.scene.add.renderTexture(b.x, b.y, b.w, b.h).setOrigin(0, 0).setDepth(0);
    }
    const ws = worldSize();
    const cam = this.scene.cameras.main;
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
  draw(room: DungeonRoom): void {
    this.kind = room.kind;
    this.doorsLocked = false;
    this.floorGfx.clear();
    this.applyBounds(room);

    const bSuffix = this.biomeSuffix();
    const tileRng = new SeededRng(`tiles_${this.host.dungeon().seed}_${room.id}`);
    const cells = roomCells(room);
    const W = ROOM_INNER_W;
    const H = ROOM_INNER_H;
    /** ¿La celda vecina en esa dirección es parte de la misma sala? */
    const open = (cell: CellOffset, dir: Direction) => hasCell(room, cell.dx + DIR_DELTAS[dir].dx, cell.dy + DIR_DELTAS[dir].dy);

    // 1. Suelo de losas Pixel Art 64x64 con variaciones orgánicas por celda
    const floorStyle = ROOM_KIND_STYLE[room.kind].floor;
    this.floorRT.clear();
    this.floorRT.beginDraw();
    for (const cell of cells) {
      const o = cellTileOrigin(room, cell);
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          const p = tileToWorld(o.col + c, o.row + r);
          // v0.14.2: el suelo propio de la sala sale de ROOM_KIND_STYLE (la losa del bioma se tira
          // siempre, así las salas especiales se ven igual que antes)
          const biomeKey = `floor_${bSuffix}_${tileRng.int(0, 3)}`;
          const texKey = floorStyle ? `floor_${floorStyle.key}_${tileRng.int(0, floorStyle.variants - 1)}` : biomeKey;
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
        this.decor.push(this.scene.add.rectangle(x, y, W, H, 0x0b0810).setOrigin(0, 0).setDepth(-1));
      }
    }

    // Sombra perimetral proyectada por las murallas sobre los bordes del suelo caminable
    const g = this.floorGfx;
    g.setDepth(2);
    g.fillStyle(0x09060d, 0.44);
    for (const cell of cells) {
      const { x, y } = this.cellRect(room, cell);
      if (!open(cell, 'N')) g.fillRect(x, y, W, 18); // Norte
    }
    g.fillStyle(0x09060d, 0.28);
    for (const cell of cells) {
      const { x, y } = this.cellRect(room, cell);
      if (!open(cell, 'S')) g.fillRect(x, y + H - 10, W, 10); // Sur
      if (!open(cell, 'W')) g.fillRect(x, y, 10, H); // Oeste
      if (!open(cell, 'E')) g.fillRect(x + W - 10, y, 10, H); // Este
    }

    // Marco interior nítido que delimita el área exacta donde el jugador puede pisar
    g.lineStyle(2, 0x0d0911, 0.85);
    for (const cell of cells) {
      const { x, y } = this.cellRect(room, cell);
      if (!open(cell, 'N')) g.lineBetween(x, y, x + W, y);
      if (!open(cell, 'S')) g.lineBetween(x, y + H, x + W, y + H);
      if (!open(cell, 'W')) g.lineBetween(x, y, x, y + H);
      if (!open(cell, 'E')) g.lineBetween(x + W, y, x + W, y + H);
    }

    const midCol = Math.floor(GRID_COLS / 2); // 6
    const midRow = Math.floor(GRID_ROWS / 2); // 3
    const muralCols = new Set([2, 4, 8, 10]);

    for (const cell of cells) {
      const { x: x0, y: y0 } = this.cellRect(room, cell);
      const door = (dir: Direction) => doorAt(room, cell.dx, cell.dy, dir);
      const wallN = !open(cell, 'N');
      const wallS = !open(cell, 'S');

      // 2. Muro Norte 3/4 (con esquinas NW/NE y murales tallados) y Muro Sur (con esquinas SW/SE).
      // Las esquinas solo se ponen si la celda de al lado no es de la misma sala.
      const cFrom = open(cell, 'W') ? 0 : -1;
      const cTo = open(cell, 'E') ? GRID_COLS - 1 : GRID_COLS;
      for (let c = cFrom; c <= cTo; c++) {
        const wx = x0 + c * TILE_SIZE + 32;
        if (wallN) {
          if (c === midCol && door('N')) {
            this.createDoor('N', door('N')!, wx, y0 - 32);
          } else {
            const northTex =
              c === -1 ? `wall_nw_${bSuffix}` : c === GRID_COLS ? `wall_ne_${bSuffix}` : muralCols.has(c) ? `wall_mural_${bSuffix}` : `wall_top_${bSuffix}`;
            this.walls.create(wx, y0 - 32, northTex);
          }
        }
        if (wallS) {
          if (c === midCol && door('S')) {
            this.createDoor('S', door('S')!, wx, y0 + H + 32);
          } else {
            const southTex = c === -1 ? `wall_sw_${bSuffix}` : c === GRID_COLS ? `wall_se_${bSuffix}` : `wall_south_${bSuffix}`;
            this.walls.create(wx, y0 + H + 32, southTex);
          }
        }
      }

      // 3. Muros Oeste y Este con bordillo brillante hacia el interior caminable
      for (let r = 0; r < GRID_ROWS; r++) {
        const wy = y0 + r * TILE_SIZE + 32;
        if (!open(cell, 'W')) {
          if (r === midRow && door('W')) this.createDoor('W', door('W')!, x0 - 32, wy);
          else this.walls.create(x0 - 32, wy, `wall_west_${bSuffix}`);
        }
        if (!open(cell, 'E')) {
          if (r === midRow && door('E')) this.createDoor('E', door('E')!, x0 + W + 32, wy);
          else this.walls.create(x0 + W + 32, wy, `wall_east_${bSuffix}`);
        }
      }

      // 4. Antorchas murales animadas en el muro norte proyectando luz cálida 2D
      if (!wallN) continue;
      for (const tc of [3, 9]) {
        const tx = x0 + tc * TILE_SIZE + 32;
        const ty = y0 - 22;
        const sconce = this.scene.add.image(tx, ty, 'wall_torch_0').setDepth(4);
        const glow = this.glow(tx, ty + 18, 0xf97316, 0.32, 1.45, 3);
        this.decor.push(sconce, glow);
        this.torches.push({ sprite: sconce, texA: 'wall_torch_0', texB: 'wall_torch_1', glow, phaseOffset: tc * 190 + (x0 - ROOM_INNER_X) });
      }
    }
  }

  /** Halo de luz aditivo (antorchas, fogata, portal). */
  private glow(x: number, y: number, tint: number, alpha: number, scale: number, depth: number): Phaser.GameObjects.Image {
    return this.scene.add.image(x, y, 'light_glow_soft').setTint(tint).setAlpha(alpha).setScale(scale).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth);
  }

  /**
   * v0.12.5: el CAMPAMENTO entre pisos: la sala vacía con la alfombra, la fogata, la tienda, la
   * forja, el portal y sus carteles (los lugares son los de la simulación, `CAMP`).
   */
  drawCamp(room: DungeonRoom): void {
    this.draw(room);
    const s = this.scene;
    const label = (x: number, y: number, text: string, color: string) =>
      s.add
        .text(x, y, text, {
          fontFamily: 'Glifos, Consolas, "Segoe UI", monospace',
          fontSize: '13px',
          fontStyle: 'bold',
          color,
          align: 'center',
          backgroundColor: '#110c15ee',
          padding: { x: 8, y: 3 }
        })
        .setOrigin(0.5)
        .setDepth(8);

    const rug = s.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 20, 'rug_ceremonial').setDepth(1);
    const fire = s.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 30, 'torch_prop').setDepth(4).setScale(1.3);
    const fireGlow = this.glow(ROOM_CENTER_X, ROOM_CENTER_Y + 26, 0xf97316, 0.4, 2, 3);
    this.torches.push({ sprite: fire, texA: 'torch_prop', texB: 'torch_prop_alt', glow: fireGlow, phaseOffset: 0 });

    const shop = s.add.image(CAMP.shop.x, CAMP.shop.y, 'hub_shop').setDepth(5);
    const forge = s.add.image(CAMP.forge.x, CAMP.forge.y, 'hub_forge').setDepth(5);
    const forgeGlow = this.glow(CAMP.forge.x + 22, CAMP.forge.y - 30, 0xf97316, 0.35, 1, 4);
    const portal = s.add.image(CAMP.portal.x, CAMP.portal.y, 'hub_portal').setDepth(5);
    s.tweens.add({ targets: portal, angle: 360, duration: 6000, repeat: -1 });
    const portalGlow = this.glow(CAMP.portal.x, CAMP.portal.y, 0x818cf8, 0.45, 1.8, 4);

    this.decor.push(
      rug,
      fire,
      fireGlow,
      shop,
      forge,
      forgeGlow,
      portal,
      portalGlow,
      label(CAMP.shop.x, CAMP.shop.y + 58, '🛒 Tienda [E]\nPociones y bombas', '#fde68a'),
      label(CAMP.forge.x, CAMP.forge.y + 52, '⚒️ Forja [E]\nRecurso + oro → pieza maestra', '#fdba74'),
      label(CAMP.portal.x, CAMP.portal.y + 58, `🌀 Entrar al ${this.host.dungeon().biome.name} [E]`, '#c7d2fe'),
      label(ROOM_CENTER_X, ROOM_INNER_Y + ROOM_INNER_H - 22, '🎒 Inventario [I] · 📖 Códice [TAB]', '#a7f3d0')
    );
  }

  /** Vasijas decorativas en dos esquinas. */
  spawnCornerPots(): void {
    for (const s of [tileToWorld(0, 0), tileToWorld(12, 6)]) this.decor.push(this.scene.add.image(s.x, s.y, 'pot_prop').setDepth(4));
  }

  private doorTexture(neighborKind: RoomKind, locked: boolean): string {
    return doorTextureKey(this.kind, neighborKind, locked);
  }

  private createDoor(dir: Direction, targetRoomId: string, x: number, y: number): void {
    const targetRoom = this.host.dungeon().rooms[targetRoomId];
    const targetKind: RoomKind = targetRoom ? targetRoom.kind : 'COMBAT';
    const isHiddenSecretWall = Boolean(targetRoom && targetRoom.kind === 'SECRET' && targetRoom.secretHidden);
    const tex = isHiddenSecretWall ? 'wall_cracked' : this.doorTexture(targetKind, false);
    const sprite = this.scene.add.image(x, y, tex).setDepth(2);
    const blocker = this.scene.add.rectangle(x, y, 60, 60, 0x000000, 0);
    this.scene.physics.add.existing(blocker, true);
    (blocker.body as Phaser.Physics.Arcade.StaticBody).enable = isHiddenSecretWall;
    // v0.11.2: la puerta cerrada frena al jugador y a los enemigos en la simulación (syncSimGeometry)
    this.doors.push({ dir, targetRoomId, targetKind, isHiddenSecretWall, x, y, sprite, blocker });
  }

  /** Dibujo de las puertas (v0.12.5: si están cerradas lo dice la partida: `terrain.doorsLocked`). */
  setDoorsLocked(locked: boolean): void {
    this.doorsLocked = locked;
    for (const d of this.doors) {
      if (d.isHiddenSecretWall) {
        d.sprite.setTexture('wall_cracked');
        (d.blocker.body as Phaser.Physics.Arcade.StaticBody).enable = true;
        continue;
      }
      d.sprite.setTexture(this.doorTexture(d.targetKind, locked));
      (d.blocker.body as Phaser.Physics.Arcade.StaticBody).enable = locked;
    }
  }

  /** Una bomba derribó el muro agrietado (la partida ya abrió el paso, evento `secretRevealed`). */
  revealSecret(targetRoomId: string): void {
    const door = this.doors.find((d) => d.targetRoomId === targetRoomId);
    if (!door?.isHiddenSecretWall) return;
    door.isHiddenSecretWall = false;
    door.sprite.setTexture('door_secret_open');
    (door.blocker.body as Phaser.Physics.Arcade.StaticBody).enable = false;
    sfx.bossVulnerable();
    this.host.shake(200, 0.011);
    this.host.sparks(door.x, door.y, 0xfacc15, 12);
    this.host.toast('💥 ¡MURO SECRETO DERRIBADO! Has abierto el pasadizo a la Sala Secreta.');
    this.host.syncHud();
  }

  /** v0.12.0: rocas, pinchos y antorchas ya están en el terreno de la partida (`enterMatchRoom`); aquí su dibujo. */
  spawnTerrain(interior?: TerrainLayout, brokenRocks?: readonly string[]): void {
    if (!interior) return;
    this.rockLayout = interior.obstacles;
    this.drawRocks(brokenRocks);
    for (const haz of interior.hazards) {
      const p = tileToWorld(haz.col, haz.row);
      const spike = this.hazards.create(p.x, p.y, 'hazard_spikes') as Phaser.Physics.Arcade.Sprite;
      spike.setDepth(1);
      const body = spike.body as Phaser.Physics.Arcade.StaticBody;
      body.setSize(46, 46);
      body.setOffset(9, 9);
    }
    for (const t of interior.torches ?? []) {
      const p = tileToWorld(t.col, t.row);
      const torch = this.scene.add.image(p.x, p.y, 'torch_prop').setDepth(4);
      const glow = this.glow(p.x, p.y - 4, 0xf97316, 0.36, 1.35, 3);
      this.decor.push(torch, glow);
      this.torches.push({ sprite: torch, texA: 'torch_prop', texB: 'torch_prop_alt', glow, phaseOffset: (t.col + t.row) * 140 });
    }
  }

  /** v0.15.1: cada roca usa la pieza según sus vecinas, y las rocas juntas se ven como una sola. v0.18.5: sin las rotas. */
  private drawRocks(broken: readonly string[] | undefined): void {
    for (const r of this.rockSprites) r.destroy();
    this.rockSprites = [];
    this.rocksBroken = broken?.length ?? 0;
    if (!this.rockLayout) return;
    for (const obs of rockTiles(standingRocks(this.rockLayout, broken))) {
      const p = tileToWorld(obs.col, obs.row);
      const rock = this.obstacles.create(p.x, p.y, `obstacle_rock_${obs.mask}`) as Phaser.Physics.Arcade.Sprite;
      rock.setDepth(5);
      const b = rockBodyInTile(obs.mask);
      const body = rock.body as Phaser.Physics.Arcade.StaticBody;
      body.setSize(b.w, b.h);
      body.setOffset(b.offX, b.offY);
      this.rockSprites.push(rock);
    }
  }

  /** v0.18.5: si la partida rompió rocas (Salto del guerrero), se vuelven a dibujar sin ellas. */
  syncBrokenRocks(broken: readonly string[] | undefined): void {
    if ((broken?.length ?? 0) !== this.rocksBroken) this.drawRocks(broken);
  }
}
