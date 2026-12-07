import { findChestTile } from '../../rules/chestPlacement';
import type { DungeonRoom, RoomKind } from '../../rules/dungeonGenerator';
import { CELL_COLS, CELL_ROWS, cellTileOrigin } from '../../rules/roomShape';
import { emit } from '../events';
import type { SimWorld } from '../world';
import { hasPendingThreat } from './bushes';
import { ROOM_CENTER_X, ROOM_CENTER_Y, tileToWorld } from './layout';
import { setDoorsLocked } from './terrain';

/**
 * v0.11.4: LÓGICA DE LAS SALAS que no necesita Phaser: cuándo se limpia una sala de combate y
 * qué objeto queda al alcance de [E] en cada tipo de sala. Los `RoomHandler` de
 * `scenes/rooms/` dibujan, abren paneles y reparten el botín con lo que esto decide.
 */

/** Distancias de [E] (las de siempre). */
export const REACH = {
  rewardChest: 80,
  freeChest: 88,
  atril: 92,
  shrine: 90,
  trapdoor: 84
} as const;

/** Trampilla al siguiente piso en la sala del jefe. */
export const TRAPDOOR = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 34 };
/** Atril de la sala de inicio. */
export const ATRIL = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y - 12 };

/**
 * Posición del cofre de recompensa de una sala de combate: el centro, o la celda libre más
 * cercana si hay roca, pinchos o arbusto. En las salas XL se busca en la celda ancla.
 */
export function rewardChestPos(room: DungeonRoom): { x: number; y: number } {
  const tpl = room.combatTemplate;
  if (!tpl) return { x: ROOM_CENTER_X, y: ROOM_CENTER_Y };
  const o = cellTileOrigin(room, { dx: 0, dy: 0 });
  const local = [...tpl.obstacles, ...tpl.hazards, ...room.bushes]
    .map((p) => ({ col: p.col - o.col, row: p.row - o.row }))
    .filter((p) => p.col >= 0 && p.col < CELL_COLS && p.row >= 0 && p.row < CELL_ROWS);
  const tile = findChestTile(local);
  return tileToWorld(tile.col + o.col, tile.row + o.row);
}

/**
 * Sala de combate: cuando no queda amenaza (enemigos ni arbustos activos) se limpia, se abren
 * las puertas y se emite `roomCleared`. Devuelve true el paso en que se limpia.
 */
export function stepCombatRoom(world: SimWorld, room: DungeonRoom): boolean {
  if (room.cleared || hasPendingThreat(world)) return false;
  room.cleared = true;
  setDoorsLocked(world, false);
  emit(world.events, { type: 'roomCleared', roomId: room.id, kind: room.kind });
  return true;
}

/** Lo que hay al alcance de [E] en la sala (sin contar los acertijos ni el jefe). */
export type RoomInteraction = 'rewardChest' | 'freeChest' | 'atril' | 'shrine' | 'trapdoor';

const near = (x: number, y: number, px: number, py: number, r: number) => Math.hypot(px - x, py - y) < r;

/**
 * Qué objeto de la sala alcanza un jugador en (x, y), o null. Solo mira si está a tiro y si el
 * objeto sigue disponible; lo que pasa al usarlo lo decide la sala.
 */
export function roomInteractionAt(room: DungeonRoom, x: number, y: number): RoomInteraction | null {
  const kind: RoomKind = room.kind;
  switch (kind) {
    case 'COMBAT': {
      if (!room.cleared || !room.rewardChest || room.rewardChest.opened) return null;
      const c = rewardChestPos(room);
      return near(x, y, c.x, c.y, REACH.rewardChest) ? 'rewardChest' : null;
    }
    case 'CHEST':
    case 'SECRET':
      return !room.chestOpened && near(x, y, ROOM_CENTER_X, ROOM_CENTER_Y, REACH.freeChest) ? 'freeChest' : null;
    case 'START':
      return near(x, y, ATRIL.x, ATRIL.y, REACH.atril) ? 'atril' : null;
    case 'SANCTUARY':
      return !room.sanctuaryUsed && near(x, y, ROOM_CENTER_X, ROOM_CENTER_Y, REACH.shrine) ? 'shrine' : null;
    case 'BOSS':
      return room.cleared && near(x, y, TRAPDOOR.x, TRAPDOOR.y, REACH.trapdoor) ? 'trapdoor' : null;
    default:
      return null;
  }
}
