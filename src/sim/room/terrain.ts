import type { GridPos } from '../../data/roomTemplates';
import { DIR_DELTAS, doorAt, type Direction, type DungeonRoom, type RoomKind } from '../../rules/dungeonGenerator';
import { cellTileOrigin, hasCell, roomCells, type CellOffset } from '../../rules/roomShape';
import { emit } from '../events';
import { circleRectContact, type Rect } from '../physics';
import type { SimPlayer } from '../player/playerSim';
import { boundsFromBox, setRoomGeometry, type SimWorld } from '../world';
import { GRID_COLS, GRID_ROWS, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, ROOM_WORLD_MARGIN, TILE_SIZE, roomBox, tileToWorld } from './layout';

/**
 * v0.11.4: TERRENO de la sala en la simulación: muros, rocas, pinchos y puertas.
 * Antes eran cuerpos estáticos de Phaser y la simulación copiaba sus rectángulos; ahora se
 * calculan aquí a partir de la sala (las mismas medidas) y Phaser solo dibuja.
 */

/** Cuerpo de una roca dentro de su baldosa de 64 px (el sprite está centrado). */
export const ROCK_RECT = { w: 60, h: 52, offX: 2, offY: 4 };
/** Pinchos: 46 × 46 centrados en la baldosa. */
export const SPIKE_SIZE = 46;
/** Bloqueo de una puerta cerrada o muro agrietado. */
export const DOOR_SIZE = 60;
/** Distancia al centro de la puerta para pasar a la sala vecina. */
export const DOOR_REACH = 38;
/** Distancia para pulsar [E] junto a un muro agrietado. */
export const SECRET_WALL_REACH = 78;
export const SPIKE_DAMAGE = 10;

export interface SimDoor {
  dir: Direction;
  targetRoomId: string;
  targetKind: RoomKind;
  /** Muro agrietado que tapa la Sala Secreta (solo se abre con una bomba). */
  hiddenSecret: boolean;
  x: number;
  y: number;
}

/** Un trozo de muro (la vista elige la textura con `cell`, `side` e `index`). */
export interface SimWall {
  rect: Rect;
  x: number;
  y: number;
  cell: CellOffset;
  side: Direction;
  /** Columna (muros N y S, -1 y GRID_COLS son esquinas) o fila (muros O y E). */
  index: number;
}

export interface SimTerrain {
  /** Caja interior de la sala. */
  box: { x: number; y: number; w: number; h: number };
  walls: SimWall[];
  rocks: Rect[];
  spikes: Rect[];
  doors: SimDoor[];
  doorsLocked: boolean;
}

export function emptyTerrain(): SimTerrain {
  return { box: { x: ROOM_INNER_X, y: ROOM_INNER_Y, w: ROOM_INNER_W, h: ROOM_INNER_H }, walls: [], rocks: [], spikes: [], doors: [], doorsLocked: false };
}

function centered(x: number, y: number, w: number, h: number): Rect {
  return { x: x - w / 2, y: y - h / 2, w, h };
}

/**
 * Muros y puertas de la sala. Recorre las celdas: entre dos celdas de la misma sala XL no hay
 * muro, y cada puerta va al medio de su lado (v0.17.0: en la ancla o en otra celda, `doorAt`).
 * `kindOf` da el tipo de la sala vecina (y si es una Sala Secreta aún escondida).
 */
export function buildRoomTerrain(
  room: Pick<DungeonRoom, 'doors' | 'cellDoors' | 'xl'>,
  kindOf: (roomId: string) => { kind: RoomKind; secretHidden: boolean } | undefined
): SimTerrain {
  const t = emptyTerrain();
  t.box = roomBox(room);
  const W = ROOM_INNER_W;
  const H = ROOM_INNER_H;
  const midCol = Math.floor(GRID_COLS / 2);
  const midRow = Math.floor(GRID_ROWS / 2);
  const open = (cell: CellOffset, dir: Direction) => hasCell(room, cell.dx + DIR_DELTAS[dir].dx, cell.dy + DIR_DELTAS[dir].dy);

  const addDoor = (dir: Direction, targetRoomId: string, x: number, y: number) => {
    const target = kindOf(targetRoomId);
    const targetKind: RoomKind = target ? target.kind : 'COMBAT';
    t.doors.push({ dir, targetRoomId, targetKind, hiddenSecret: Boolean(target && target.kind === 'SECRET' && target.secretHidden), x, y });
  };
  const addWall = (x: number, y: number, cell: CellOffset, side: Direction, index: number) => {
    t.walls.push({ rect: centered(x, y, TILE_SIZE, TILE_SIZE), x, y, cell, side, index });
  };

  for (const cell of roomCells(room)) {
    const o = cellTileOrigin(room, cell);
    const x0 = ROOM_INNER_X + o.col * TILE_SIZE;
    const y0 = ROOM_INNER_Y + o.row * TILE_SIZE;
    const door = (dir: Direction) => doorAt(room, cell.dx, cell.dy, dir);
    const wallN = !open(cell, 'N');
    const wallS = !open(cell, 'S');

    // Muros norte y sur (las esquinas solo si la celda de al lado no es de la misma sala)
    const cFrom = open(cell, 'W') ? 0 : -1;
    const cTo = open(cell, 'E') ? GRID_COLS - 1 : GRID_COLS;
    for (let c = cFrom; c <= cTo; c++) {
      const wx = x0 + c * TILE_SIZE + 32;
      if (wallN) {
        if (c === midCol && door('N')) addDoor('N', door('N')!, wx, y0 - 32);
        else addWall(wx, y0 - 32, cell, 'N', c);
      }
      if (wallS) {
        if (c === midCol && door('S')) addDoor('S', door('S')!, wx, y0 + H + 32);
        else addWall(wx, y0 + H + 32, cell, 'S', c);
      }
    }

    // Muros oeste y este
    for (let r = 0; r < GRID_ROWS; r++) {
      const wy = y0 + r * TILE_SIZE + 32;
      if (!open(cell, 'W')) {
        if (r === midRow && door('W')) addDoor('W', door('W')!, x0 - 32, wy);
        else addWall(x0 - 32, wy, cell, 'W', r);
      }
      if (!open(cell, 'E')) {
        if (r === midRow && door('E')) addDoor('E', door('E')!, x0 + W + 32, wy);
        else addWall(x0 + W + 32, wy, cell, 'E', r);
      }
    }
  }
  return t;
}

/**
 * v0.15.1 (mejoras4): ROCAS VECINAS. Cada roca sabe en qué lados tiene otra roca pegada
 * (bits: N = 1, E = 2, S = 4, O = 8). La vista elige con eso la pieza del dibujo combinado
 * (`obstacle_rock_<mask>`), y la colisión se estira hasta el borde de la baldosa en esos lados,
 * así no queda hueco entre dos rocas juntas.
 */
export const ROCK_N = 1;
export const ROCK_E = 2;
export const ROCK_S = 4;
export const ROCK_W = 8;

export interface RockTile extends GridPos {
  mask: number;
}

export function rockTiles(obstacles: readonly GridPos[]): RockTile[] {
  const at = new Set(obstacles.map((o) => `${o.col},${o.row}`));
  const has = (c: number, r: number): boolean => at.has(`${c},${r}`);
  return obstacles.map((o) => ({
    col: o.col,
    row: o.row,
    mask:
      (has(o.col, o.row - 1) ? ROCK_N : 0) |
      (has(o.col + 1, o.row) ? ROCK_E : 0) |
      (has(o.col, o.row + 1) ? ROCK_S : 0) |
      (has(o.col - 1, o.row) ? ROCK_W : 0)
  }));
}

/** Rectángulo de la roca dentro de su baldosa (offset y tamaño), estirado hacia sus vecinas. */
export function rockBodyInTile(mask: number): { offX: number; offY: number; w: number; h: number } {
  const left = mask & ROCK_W ? 0 : ROCK_RECT.offX;
  const top = mask & ROCK_N ? 0 : ROCK_RECT.offY;
  const right = mask & ROCK_E ? TILE_SIZE : ROCK_RECT.offX + ROCK_RECT.w;
  const bottom = mask & ROCK_S ? TILE_SIZE : ROCK_RECT.offY + ROCK_RECT.h;
  return { offX: left, offY: top, w: right - left, h: bottom - top };
}

/** v0.18.5: clave de una roca en `DungeonRoom.brokenRocks`. */
export function rockKey(o: GridPos): string {
  return `${o.col},${o.row}`;
}

/** v0.18.5: las rocas de la sala que siguen en pie. */
export function standingRocks(obstacles: readonly GridPos[], broken: readonly string[] | undefined): readonly GridPos[] {
  if (!broken || broken.length === 0) return obstacles;
  const gone = new Set(broken);
  return obstacles.filter((o) => !gone.has(rockKey(o)));
}

/** Los cuerpos de las rocas (las juntas se estiran hacia sus vecinas). */
export function setTerrainRocks(t: SimTerrain, obstacles: readonly GridPos[]): void {
  t.rocks = [];
  for (const rock of rockTiles(obstacles)) {
    const p = tileToWorld(rock.col, rock.row);
    const b = rockBodyInTile(rock.mask);
    t.rocks.push({ x: p.x - TILE_SIZE / 2 + b.offX, y: p.y - TILE_SIZE / 2 + b.offY, w: b.w, h: b.h });
  }
}

/** Rocas (sólidas) y pinchos (dañan) en celdas de la cuadrícula. v0.18.5: sin las rotas. */
export function addTerrainLayout(
  t: SimTerrain,
  layout: { obstacles: readonly GridPos[]; hazards: readonly GridPos[] },
  broken?: readonly string[]
): void {
  setTerrainRocks(t, standingRocks(layout.obstacles, broken));
  for (const haz of layout.hazards) {
    const p = tileToWorld(haz.col, haz.row);
    t.spikes.push(centered(p.x, p.y, SPIKE_SIZE, SPIKE_SIZE));
  }
}

/** ¿La puerta frena el paso? (cerrada o muro agrietado). */
export function doorBlocks(t: SimTerrain, d: SimDoor): boolean {
  return d.hiddenSecret || t.doorsLocked;
}

/** Sólidos de la sala para la física: muros, rocas y puertas cerradas. */
export function terrainSolids(t: SimTerrain): Rect[] {
  const out: Rect[] = t.walls.map((w) => w.rect);
  for (const r of t.rocks) out.push(r);
  for (const d of t.doors) if (doorBlocks(t, d)) out.push(centered(d.x, d.y, DOOR_SIZE, DOOR_SIZE));
  return out;
}

/** Pone el terreno en el mundo: caja de la sala, sólidos y hasta dónde llega el jugador. */
export function applyTerrain(world: SimWorld, t: SimTerrain): void {
  world.terrain = t;
  syncTerrainSolids(world);
}

export function syncTerrainSolids(world: SimWorld): void {
  const t = world.terrain;
  const b = t.box;
  setRoomGeometry(world, boundsFromBox(b.x, b.y, b.w, b.h), terrainSolids(t));
  const m = ROOM_WORLD_MARGIN;
  world.playerBounds = boundsFromBox(b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m);
}

export function setDoorsLocked(world: SimWorld, locked: boolean): void {
  world.terrain.doorsLocked = locked;
  syncTerrainSolids(world);
}

/** Derriba el muro agrietado (bomba). Devuelve false si estaba cerrado o no era secreto. */
export function revealSecretDoor(world: SimWorld, door: SimDoor): boolean {
  if (!door.hiddenSecret || world.terrain.doorsLocked) return false;
  door.hiddenSecret = false;
  syncTerrainSolids(world);
  return true;
}

/** Puerta abierta a la que llegó el jugador (pasa a la sala vecina), o null. */
export function doorReached(world: SimWorld, x: number, y: number): SimDoor | null {
  const t = world.terrain;
  if (t.doorsLocked) return null;
  for (const d of t.doors) {
    if (d.hiddenSecret) continue;
    if (Math.hypot(x - d.x, y - d.y) < DOOR_REACH) return d;
  }
  return null;
}

/** Muro agrietado al alcance de [E] (solo con las puertas abiertas). */
export function secretWallNear(world: SimWorld, x: number, y: number): SimDoor | null {
  const t = world.terrain;
  if (t.doorsLocked) return null;
  return t.doors.find((d) => d.hiddenSecret && Math.hypot(x - d.x, y - d.y) < SECRET_WALL_REACH) ?? null;
}

/** Pinchos: si el jugador los pisa (y no está en dash) emite `hazardTouched`. */
export function stepHazards(world: SimWorld, p: SimPlayer): void {
  if (p.state.dashActiveMs > 0) return;
  for (const s of world.terrain.spikes) {
    if (circleRectContact(p.body, s)) {
      emit(world.events, { type: 'hazardTouched', playerId: p.id, damage: SPIKE_DAMAGE });
      return;
    }
  }
}
