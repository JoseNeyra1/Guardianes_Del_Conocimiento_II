import { BALANCE } from '../data/balanceConfig';
import { bossOverlaps, cutBossThreads, damageBoss } from './boss/bossSim';
import { damageEnemy, destroyEnemyBulletsInCircle } from './enemySim';
import { emit } from './events';
import { revealSecretDoor } from './room/terrain';
import { allocId, type SimWorld } from './world';

/**
 * v0.12.1: BOMBAS en la simulación (antes eran objetos de Phaser con su mecha en
 * `PlayerConsumables`). Al acabarse la mecha explotan: dañan a los enemigos y al jefe, borran
 * balas enemigas y derriban los muros agrietados (si las puertas están abiertas).
 */
export interface SimBomb {
  id: number;
  x: number;
  y: number;
  fuseMs: number;
  /** Quién la soltó (para los eventos). */
  by: string;
}

/** Distancia extra a la que una explosión alcanza un muro agrietado (la de siempre). */
export const BOMB_WALL_EXTRA = 40;
/** Margen del jefe: la explosión lo alcanza si su cuerpo toca el círculo de radio r − 30. */
export const BOMB_BOSS_MARGIN = 30;
export const BOMB_KNOCKBACK = 420;

export function dropBomb(world: SimWorld, by: string, x: number, y: number): SimBomb {
  const b: SimBomb = { id: allocId(world), x, y, fuseMs: BALANCE.economy.bombFuseMs, by };
  world.bombs.push(b);
  emit(world.events, { type: 'bombDropped', id: b.id, by, x, y });
  return b;
}

export function clearBombs(world: SimWorld): void {
  world.bombs.length = 0;
}

/** Explota una bomba ya sacada de la lista. */
function explode(world: SimWorld, b: SimBomb): void {
  const { x, y } = b;
  const r = BALANCE.economy.bombRadius;
  emit(world.events, { type: 'bombExploded', id: b.id, by: b.by, x, y, r });
  for (const e of [...world.enemies]) {
    if (Math.hypot(e.body.x - x, e.body.y - y) <= r) damageEnemy(world, e, BALANCE.economy.bombDamage, x, y, BOMB_KNOCKBACK);
  }
  destroyEnemyBulletsInCircle(world, x, y, r);
  cutBossThreads(world, x, y, r);
  if (world.boss && bossOverlaps(world, x, y, r - BOMB_BOSS_MARGIN)) damageBoss(world, BALANCE.economy.bombDamage);
  // Las bombas también derriban muros agrietados
  for (const d of world.terrain.doors) {
    if (!d.hiddenSecret || Math.hypot(x - d.x, y - d.y) > r + BOMB_WALL_EXTRA) continue;
    if (revealSecretDoor(world, d)) emit(world.events, { type: 'secretRevealed', targetRoomId: d.targetRoomId });
  }
}

export function stepBombs(world: SimWorld, dtMs: number): void {
  if (world.bombs.length === 0) return;
  const ready: SimBomb[] = [];
  for (const b of world.bombs) {
    b.fuseMs -= dtMs;
    if (b.fuseMs <= 0) ready.push(b);
  }
  if (ready.length === 0) return;
  world.bombs = world.bombs.filter((b) => b.fuseMs > 0);
  for (const b of ready) explode(world, b);
}
