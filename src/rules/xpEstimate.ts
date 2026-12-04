import { BALANCE } from '../data/balanceConfig';
import type { DungeonMap } from './dungeonGenerator';
import { xpForBoss, xpForEnemyKind } from './progression';

/**
 * XP máxima disponible en un piso si el jugador limpia todas las salas de combate
 * (enemigos iniciales + todo lo que sale de los arbustos) y vence al jefe.
 * Sirve para calibrar la curva de niveles (prueba de curva de XP).
 */
export function estimateFloorXp(map: DungeonMap): { rooms: number; boss: number; total: number } {
  let rooms = 0;
  for (const r of map.roomList) {
    if (r.kind !== 'COMBAT' || !r.combatTemplate) continue;
    for (const e of r.combatTemplate.initialEnemies) rooms += xpForEnemyKind(e.kind);
    for (const b of r.bushes) rooms += b.maxSpawns * xpForEnemyKind(b.spawnKind);
  }
  const boss = xpForBoss(map.floorNumber);
  return { rooms, boss, total: rooms + boss };
}

/** XP acumulada necesaria para alcanzar un nivel. */
export function xpToReachLevel(level: number): number {
  return BALANCE.levels.xpToReach[Math.min(BALANCE.levels.maxLevel, Math.max(1, level))];
}
