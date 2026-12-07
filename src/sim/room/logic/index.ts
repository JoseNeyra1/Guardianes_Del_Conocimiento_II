import type { DungeonRoom, RoomKind } from '../../../rules/dungeonGenerator';
import { emit } from '../../events';
import type { SimPlayer } from '../../player/playerSim';
import type { RoomUse, RoomUseCtx } from '../roomUse';
import { BOSS_ROOM } from './boss';
import { CHEST_ROOM, SECRET_ROOM } from './chest';
import { COMBAT_ROOM } from './combat';
import { PUZZLE_ROOM } from './puzzle';
import { SANCTUARY_ROOM } from './sanctuary';
import { START_ROOM } from './start';
import type { SimRoomLogic } from './types';

export type { RoomLayout, SimRoomLogic } from './types';

/**
 * v0.14.2: REGISTRO DE SALAS de la simulación. Al ser `Record<RoomKind, …>`, TypeScript da error si
 * un tipo de sala nuevo no tiene su lógica. Un tipo de sala nuevo = un archivo aquí + su fila en
 * `ROOM_HANDLERS` (navegador) + su fila en `ROOM_KIND_STYLE` + su lugar en el generador.
 */
export const SIM_ROOMS: Record<RoomKind, SimRoomLogic> = {
  START: START_ROOM,
  COMBAT: COMBAT_ROOM,
  CHEST: CHEST_ROOM,
  SECRET: SECRET_ROOM,
  SANCTUARY: SANCTUARY_ROOM,
  PUZZLE: PUZZLE_ROOM,
  BOSS: BOSS_ROOM
};

/**
 * [E] de un jugador en la sala: lo resuelve la lógica del tipo de sala y lo emite (`roomUsed`).
 * Devuelve null si no había nada (los acertijos que solo cambian el estado del puzle también
 * devuelven null: sus efectos salen como `roomFx`).
 */
export function useRoom(ctx: RoomUseCtx, room: DungeonRoom, p: SimPlayer, facing = Math.PI / 2): RoomUse | null {
  const use = SIM_ROOMS[room.kind].interact?.(ctx, room, p, facing) ?? null;
  if (use) emit(ctx.world.events, { type: 'roomUsed', playerId: p.id, use });
  return use;
}
