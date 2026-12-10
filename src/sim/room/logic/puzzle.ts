import type { SimRoomLogic } from './types';
import { outOfPlay } from '../../player/playerSim';
import { openPuzzleChest } from '../roomUse';
import { setDoorsLocked } from '../terrain';

/**
 * Sala del acertijo: pedestales y pilar (sólidos para los jugadores), el enunciado, los golpes
 * de espada a los pedestales y el cofre al resolverlo. El estado vive en `match.puzzle`.
 */
export const PUZZLE_ROOM: SimRoomLogic = {
  enter(match, room) {
    if (room.puzzle) match.puzzle.build(room);
    setDoorsLocked(match.world, false);
  },
  step(match, room, dtMs) {
    if (!room.puzzle) return;
    for (const p of match.players) if (!outOfPlay(p)) match.puzzle.step(room, p, dtMs);
  },
  solids(match, room, out) {
    if (room.puzzle) for (const r of match.puzzle.solids(room)) out.push(r);
  },
  interact(ctx, room, p, facing) {
    if (!room.puzzle) return null;
    const res = ctx.puzzle.interact(room, p, facing);
    if (res?.kind === 'note') return { kind: 'puzzleNote', roomId: room.id };
    if (res?.kind === 'chest') return openPuzzleChest(ctx, room, res.tier);
    return null;
  },
  swordHit: (match, room, x, y, r, from) => match.puzzle.swordHit(room, x, y, r, from),
  inCombat: () => false
};
