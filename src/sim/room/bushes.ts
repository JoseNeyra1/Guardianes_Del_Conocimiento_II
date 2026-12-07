import { stepBushSpawner, type BushRuntimeState } from '../../rules/dungeonGenerator';
import { spawnEnemy } from '../enemySim';
import { emit } from '../events';
import type { SimWorld } from '../world';
import { tileToWorld } from './layout';

/**
 * v0.11.4: ARBUSTOS de las salas de combate (antes dentro de `EnemySystem`). Cada cierto tiempo
 * sueltan una criaturilla, hasta agotarse. El estado es el de la sala (`room.bushes`): se
 * guarda al salir y al volver.
 */
export function setBushes(world: SimWorld, bushes: BushRuntimeState[], roomAlreadyCleared: boolean): void {
  if (roomAlreadyCleared) for (const b of bushes) b.depleted = true;
  world.bushes = bushes;
}

export function clearBushes(world: SimWorld): void {
  world.bushes = [];
}

export function stepBushes(world: SimWorld, dtMs: number): void {
  for (const b of world.bushes) {
    if (b.depleted) continue;
    if (!stepBushSpawner(b, dtMs)) continue;
    const pos = tileToWorld(b.col, b.row);
    const rng = world.rng.combat;
    spawnEnemy(world, pos.x + rng.int(-18, 18), pos.y + rng.int(-18, 18), b.spawnKind);
    emit(world.events, { type: 'bushSpawned', bushId: b.id });
  }
}

/** Seca los arbustos (depuración: matar a todos). */
export function depleteBushes(world: SimWorld): void {
  for (const b of world.bushes) b.depleted = true;
}

/** ¿Queda amenaza en la sala? (enemigos vivos o arbustos que aún pueden soltar alguno). */
export function hasPendingThreat(world: SimWorld): boolean {
  return world.enemies.length > 0 || world.bushes.some((b) => !b.depleted);
}

/** El arbusto está por soltar una criaturilla (la vista lo hace temblar). */
export function bushAboutToSpawn(b: BushRuntimeState): boolean {
  return !b.depleted && b.elapsedMs > b.intervalMs - 650;
}
