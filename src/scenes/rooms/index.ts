import type { RoomKind } from '../../rules/dungeonGenerator';
import { BossRoom } from './BossRoom';
import { ChestRoom, SecretRoom } from './ChestRoom';
import { CombatRoom } from './CombatRoom';
import { PuzzleRoom } from './PuzzleRoom';
import { SanctuaryRoom } from './SanctuaryRoom';
import { StartRoom } from './StartRoom';
import type { RoomHandler } from './types';

/**
 * Registro de tipos de sala. Al ser `Record<RoomKind, …>`, TypeScript da error si se agrega
 * un `RoomKind` nuevo y no se registra aquí.
 *
 * Para agregar un tipo de sala:
 * 1. Sumarlo a `RoomKind` en `rules/dungeonGenerator.ts` y decidir dónde lo coloca el generador.
 * 2. Crear `rooms/MiSala.ts` que exporte un `RoomHandler` (setup y header; si hace falta,
 *    update, onInteract, isCombat y hasPendingReward).
 * 3. Registrarlo en esta tabla.
 */
export const ROOM_HANDLERS: Record<RoomKind, RoomHandler> = {
  START: StartRoom,
  CHEST: ChestRoom,
  SECRET: SecretRoom,
  SANCTUARY: SanctuaryRoom,
  COMBAT: CombatRoom,
  PUZZLE: PuzzleRoom,
  BOSS: BossRoom
};

/** true si la sala todavía guarda su recompensa (por defecto: su cofre sigue cerrado). */
export function roomHasPendingReward(room: Parameters<RoomHandler['setup']>[0]): boolean {
  const h = ROOM_HANDLERS[room.kind];
  return h.hasPendingReward ? h.hasPendingReward(room) : !room.chestOpened;
}

export { showBossCleared } from './BossRoom';
export type { PlayerId, RoomCtx, RoomHandler, RoomHeader, RoomSystems, TerrainLayout } from './types';
export { LOCAL_PLAYER } from './types';
