import type { SeededRng } from '../../rules/prng';
import type { Bounds } from '../physics';
import type { SimEnemy } from './types';

/** Distancia mínima del centro de un enemigo a las paredes de la sala. */
export const ENEMY_WALL_PAD = 22;

/** Bordes donde puede estar el centro de un enemigo, a partir de la caja de la sala. */
export function enemyBoundsOf(room: Bounds, out: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 }): Bounds {
  out.minX = room.minX + ENEMY_WALL_PAD;
  out.minY = room.minY + ENEMY_WALL_PAD;
  out.maxX = room.maxX - ENEMY_WALL_PAD;
  out.maxY = room.maxY - ENEMY_WALL_PAD;
  return out;
}

export function randBetween(rng: SeededRng, range: readonly [number, number]): number {
  return rng.int(range[0], range[1]);
}

export function setVelocity(e: SimEnemy, vx: number, vy: number): void {
  e.body.vx = vx;
  e.body.vy = vy;
}

/** Movimiento "mantener distancia" compartido por ranged y cuervo. */
export function keepDistance(
  e: SimEnemy,
  b: Bounds,
  dist: number,
  angleToPlayer: number,
  idealMin: number,
  idealMax: number,
  speed: number
): void {
  let vx = 0;
  let vy = 0;
  if (dist < idealMin) {
    vx = -Math.cos(angleToPlayer) * speed;
    vy = -Math.sin(angleToPlayer) * speed;
    const x = e.body.x;
    const y = e.body.y;
    const nearHorizWall = (x <= b.minX + 6 && vx < 0) || (x >= b.maxX - 6 && vx > 0);
    const nearVertWall = (y <= b.minY + 6 && vy < 0) || (y >= b.maxY - 6 && vy > 0);
    if (nearHorizWall || nearVertWall) {
      const perp = angleToPlayer + Math.PI / 2;
      vx = Math.cos(perp) * speed * 0.9;
      vy = Math.sin(perp) * speed * 0.9;
    }
  } else if (dist > idealMax) {
    vx = Math.cos(angleToPlayer) * speed;
    vy = Math.sin(angleToPlayer) * speed;
  } else {
    const perp = angleToPlayer + Math.PI / 2;
    vx = Math.cos(perp) * speed * 0.62;
    vy = Math.sin(perp) * speed * 0.62;
  }
  setVelocity(e, vx, vy);
}
