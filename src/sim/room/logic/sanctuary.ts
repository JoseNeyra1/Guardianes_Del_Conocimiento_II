import type { SimRoomLogic } from './types';
import { useShrine } from '../roomUse';
import { roomInteractionAt } from '../rooms';
import { setDoorsLocked } from '../terrain';

/** Santuario: la bendición (una por piso) y su hoja clave. */
export const SANCTUARY_ROOM: SimRoomLogic = {
  layout: (room) => room.specialInterior ?? null,
  enter: (match) => setDoorsLocked(match.world, false),
  interact: (ctx, room, p) => (roomInteractionAt(room, p.body.x, p.body.y) === 'shrine' ? useShrine(ctx, room) : null),
  inCombat: () => false
};
