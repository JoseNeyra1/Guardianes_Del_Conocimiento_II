import type { RoomKind } from '../../rules/dungeonGenerator';
import { ChestRoom, SecretRoom } from './ChestRoom';
import { LegacyRoom } from './LegacyRoom';
import { SanctuaryRoom } from './SanctuaryRoom';
import { StartRoom } from './StartRoom';
import type { RoomHandler } from './types';

/**
 * Registro de tipos de sala. Al ser `Record<RoomKind, …>`, TypeScript da error si se agrega
 * un `RoomKind` nuevo y no se registra aquí.
 *
 * Para agregar un tipo de sala:
 * 1. Sumarlo a `RoomKind` en `rules/dungeonGenerator.ts` y decidir dónde lo coloca el generador.
 * 2. Crear `rooms/MiSala.ts` que exporte un `RoomHandler` (setup, onInteract, header).
 * 3. Registrarlo en esta tabla.
 */
export const ROOM_HANDLERS: Record<RoomKind, RoomHandler> = {
  START: StartRoom,
  CHEST: ChestRoom,
  SECRET: SecretRoom,
  SANCTUARY: SanctuaryRoom,
  COMBAT: LegacyRoom,
  PUZZLE: LegacyRoom,
  BOSS: LegacyRoom
};

export type { PlayerId, RoomCtx, RoomHandler, RoomHeader } from './types';
export { LOCAL_PLAYER } from './types';
