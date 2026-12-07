import type { SimRoomLogic } from './types';
import { spawnEnemy } from '../../enemySim';
import { setBushes } from '../bushes';
import { coopExtraSpawns } from '../coopSpawns';
import { tileToWorld } from '../layout';
import { openChest } from '../roomUse';
import { roomInteractionAt, stepCombatRoom } from '../rooms';
import { setDoorsLocked } from '../terrain';

/**
 * Sala de combate: arbustos y enemigos al entrar (más enemigos con más jugadores, v0.13.4),
 * puertas cerradas hasta limpiarla y el cofre de recompensa después.
 */
export const COMBAT_ROOM: SimRoomLogic = {
  layout: (room) => (room.combatTemplate ? { obstacles: room.combatTemplate.obstacles, hazards: room.combatTemplate.hazards } : null),
  enter(match, room) {
    const world = match.world;
    const tpl = room.combatTemplate;
    if (!tpl) {
      setDoorsLocked(world, false);
      return;
    }
    setBushes(world, room.bushes, room.cleared);
    if (!room.cleared) {
      for (const sp of tpl.initialEnemies) {
        const p = tileToWorld(sp.col, sp.row);
        spawnEnemy(world, p.x, p.y, sp.kind);
      }
      for (const ex of coopExtraSpawns(world, room.id, tpl.initialEnemies, match.players.length)) {
        spawnEnemy(world, ex.x, ex.y, ex.kind);
      }
    }
    setDoorsLocked(world, !room.cleared);
  },
  settle: (match, room) => {
    stepCombatRoom(match.world, room);
  },
  interact(ctx, room, p) {
    if (roomInteractionAt(room, p.body.x, p.body.y) !== 'rewardChest') return null;
    if (room.rewardChest) room.rewardChest.opened = true;
    return openChest(ctx, room, 'combat');
  },
  inCombat: (room) => !room.cleared
};
