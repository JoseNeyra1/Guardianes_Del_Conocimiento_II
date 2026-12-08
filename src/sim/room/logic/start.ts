import type { SimRoomLogic } from './types';
import { useAtril } from '../roomUse';
import { roomInteractionAt } from '../rooms';
import { setDoorsLocked } from '../terrain';

/** Sala de inicio: el atril con las hojas clave de respaldo. */
export const START_ROOM: SimRoomLogic = {
  enter: (match) => setDoorsLocked(match.world, false),
  interact: (ctx, room, p) => (roomInteractionAt(room, p.body.x, p.body.y) === 'atril' ? useAtril(ctx, room) : null),
  inCombat: () => false
};
