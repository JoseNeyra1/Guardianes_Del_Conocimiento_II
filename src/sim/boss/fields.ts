import type { SimWorld } from '../world';
import type { BossThread } from './types';

/**
 * v0.27.1: lo que el jefe le hace al PASO del jugador: hilos que frenan y viento que empuja. Lo
 * lee `stepPlayer`, así el servidor y la predicción del cliente calculan lo mismo.
 */

/** Grosor de un hilo (además del radio del jugador). */
export const THREAD_R = 5;
/** Velocidad al pisar un hilo. */
export const THREAD_SLOW = 0.42;
/** Empuje hacia abajo en la Lluvia de Esferas (px/s); caminar va entre 230 y 260. */
export const SPHERES_WIND = 95;

/** Distancia de un punto a un hilo. */
export function threadDist(t: BossThread, x: number, y: number): number {
  const dx = t.x2 - t.x1;
  const dy = t.y2 - t.y1;
  const len2 = dx * dx + dy * dy;
  const k = len2 > 0 ? Math.min(1, Math.max(0, ((x - t.x1) * dx + (y - t.y1) * dy) / len2)) : 0;
  return Math.hypot(x - t.x1 - dx * k, y - t.y1 - dy * k);
}

/** ¿Toca un hilo ya tendido? */
export function onThread(t: BossThread, x: number, y: number, r: number): boolean {
  return t.warnMs <= 0 && threadDist(t, x, y) <= r + THREAD_R;
}

/** Factor de velocidad al caminar (1 si no pisa hilos). */
export function bossSlowAt(world: SimWorld, x: number, y: number, r: number): number {
  const b = world.boss;
  if (!b || b.defeated || b.webs.length === 0) return 1;
  return b.webs.some((t) => onThread(t, x, y, r)) ? THREAD_SLOW : 1;
}

/** Empuje vertical del viento (px/s). */
export function bossWind(world: SimWorld): number {
  const b = world.boss;
  return b && !b.defeated && b.state.phase === 'SHIELDED_MINIGAME' && b.state.activeMinigame?.kind === 'ESFERAS' ? SPHERES_WIND : 0;
}
