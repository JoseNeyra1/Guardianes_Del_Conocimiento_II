import type { SimRoomLogic } from './types';
import type { SimMatch } from '../../match/types';
import { bossInteract, bossTaunter, spawnBoss, stepBoss } from '../../boss/bossSim';
import { nearestPlayer, outOfPlay } from '../../player/playerSim';
import { roomInteractionAt } from '../rooms';
import { setDoorsLocked } from '../terrain';

/** El jefe del piso. v0.27.0: los íconos de sus minijuegos salen de las fichas de la clase (o las de prueba). */
export function spawnFloorBoss(match: SimMatch): void {
  spawnBoss(match.world, match.dungeon.bossProfile, match.content ? { pool: match.content.entities, fill: match.content.review } : null);
}

/**
 * Sala del jefe: su arena, el jefe al entrar y las puertas cerradas hasta vencerlo. [E] usa la
 * piedra del Amaru mientras pelea y la trampilla al siguiente piso cuando cae.
 */
export const BOSS_ROOM: SimRoomLogic = {
  layout: (room) => room.bossArena ?? null,
  enter(match, room) {
    if (!room.cleared) spawnFloorBoss(match);
    setDoorsLocked(match.world, !room.cleared);
  },
  step(match, _room, dtMs) {
    // El jefe va por el jugador más cercano (en la 0.13.3 sus ataques alcanzan a todos);
    // v0.18.2: provocado, va por quien lo provocó mientras siga en pie
    const b = match.world.boss;
    const taunter = b ? bossTaunter(b) : '';
    const forced = taunter ? match.players.find((p) => p.id === taunter && !outOfPlay(p)) : undefined;
    const focus = forced ?? (b ? nearestPlayer(match.players, b.body.x, b.body.y) : null);
    if (focus) stepBoss(match.world, focus, dtMs);
  },
  interact(ctx, room, p) {
    if (!room.cleared) {
      bossInteract(ctx.world, p);
      return null;
    }
    return roomInteractionAt(room, p.body.x, p.body.y) === 'trapdoor' ? { kind: 'trapdoor', roomId: room.id } : null;
  },
  inCombat: (room) => !room.cleared
};
