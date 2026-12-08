import { BALANCE } from '../../../data/balanceConfig';
import { wrapAngle } from '../types';
import type { KnightKitSim } from './kit';

/**
 * Caballero · Clic derecho: ESCUDO. Bloquea un % del daño que llega dentro de su arco; recién
 * levantado (ventana perfecta) bloquea todo.
 */

export function raiseShield(kit: KnightKitSim): void {
  const st = kit.player.state;
  if (!kit.env.stats().shield || st.shieldHeld || kit.sim.isLockingMovement()) return;
  st.shieldHeld = true;
  st.shieldRaisedAt = kit.env.world().timeMs;
}

export function lowerShield(kit: KnightKitSim): void {
  kit.player.state.shieldHeld = false;
}

/** ¿Sigue en la ventana del bloqueo perfecto? */
export function isPerfectWindow(kit: KnightKitSim): boolean {
  return kit.env.world().timeMs - kit.player.state.shieldRaisedAt <= BALANCE.shield.perfectWindowMs;
}

/** % de daño bloqueado según el origen del golpe (0 sin escudo o fuera del arco). */
export function shieldBlock(kit: KnightKitSim, srcX?: number, srcY?: number): { pct: number; perfect: boolean } {
  const shield = kit.env.stats().shield;
  if (!kit.shieldHeld || !shield || srcX === undefined || srcY === undefined) return { pct: 0, perfect: false };
  const p = kit.player.body;
  const toSrc = Math.atan2(srcY - p.y, srcX - p.x);
  const diff = Math.abs(wrapAngle(toSrc - kit.aim));
  if (diff > ((shield.arcDeg / 2) * Math.PI) / 180) return { pct: 0, perfect: false };
  const perfect = isPerfectWindow(kit);
  return { pct: perfect ? 100 : shield.blockPct, perfect };
}
