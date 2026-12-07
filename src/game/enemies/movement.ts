import type Phaser from 'phaser';
import { ROOM_BOUNDS } from '../roomGeometry';
import type { ActiveEnemy } from './types';

/** Límites duros donde puede estar un enemigo (dentro de las 4 paredes de la sala actual). */
const ENEMY_WALL_PAD = 22;
export function enemyBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
  const b = ROOM_BOUNDS;
  return {
    minX: b.x + ENEMY_WALL_PAD,
    maxX: b.x + b.w - ENEMY_WALL_PAD,
    minY: b.y + ENEMY_WALL_PAD,
    maxY: b.y + b.h - ENEMY_WALL_PAD
  };
}

/** Entero al azar en [min, max] (igual que `Phaser.Math.Between`, sin importar Phaser). */
export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function randBetween(range: readonly [number, number]): number {
  return randInt(range[0], range[1]);
}

/** Movimiento "mantener distancia" compartido por ranged y cuervo. */
export function keepDistance(
  e: ActiveEnemy,
  body: Phaser.Physics.Arcade.Body,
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
    const b = enemyBounds();
    const nearHorizWall = (e.sprite.x <= b.minX + 6 && vx < 0) || (e.sprite.x >= b.maxX - 6 && vx > 0);
    const nearVertWall = (e.sprite.y <= b.minY + 6 && vy < 0) || (e.sprite.y >= b.maxY - 6 && vy > 0);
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
  body.setVelocity(vx, vy);
}
