import type { SimWorld } from '../world';
import { kunturPush } from './kuntur';
import type { BossThread, BossTide } from './types';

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
  if (!b || b.defeated) return 1;
  if (b.webs.length > 0 && b.webs.some((t) => onThread(t, x, y, r))) return THREAD_SLOW;
  // v0.27.4: barro del Amaru (Ola de Huayco)
  if (b.mud.length > 0 && b.mud.some((m) => Math.hypot(x - m.x, y - m.y) <= m.r + r * 0.5)) return MUD_SLOW;
  return 1;
}

/** v0.27.4: velocidad al pisar barro. */
export const MUD_SLOW = 0.55;

/** v0.27.2: ola de marea: medio ancho del frente, medio grosor y empuje (px/s). */
export const TIDE_HALF_W = 95;
export const TIDE_HALF_T = 16;
export const TIDE_PUSH = 150;

/** ¿La ola toca el círculo (x, y, r)? */
export function tideTouches(t: BossTide, x: number, y: number, r: number): boolean {
  const rx = x - t.x;
  const ry = y - t.y;
  return Math.abs(rx * t.dx + ry * t.dy) <= TIDE_HALF_T + r && Math.abs(ry * t.dx - rx * t.dy) <= TIDE_HALF_W + r;
}

/** Empuje del jefe en (x, y), en px/s: la corriente de las esferas y las olas de marea. Lo suma a `vel`. */
export function addBossPush(world: SimWorld, x: number, y: number, r: number, vel: { vx: number; vy: number }): void {
  const b = world.boss;
  if (!b || b.defeated) return;
  if (b.state.phase === 'SHIELDED_MINIGAME' && b.state.activeMinigame?.kind === 'ESFERAS') vel.vy += SPHERES_WIND;
  // v0.27.5: Vientos Ígneos y vendaval del Kuntur
  kunturPush(b, x, y, r, vel);
  const tide = b.tides.find((t) => tideTouches(t, x, y, r));
  if (!tide) return;
  vel.vx += tide.dx * TIDE_PUSH;
  vel.vy += tide.dy * TIDE_PUSH;
}
