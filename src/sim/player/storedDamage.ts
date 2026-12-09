import { BALANCE } from '../../data/balanceConfig';
import type { PlayerState } from './state';

/**
 * v0.18.4: DAÑO ACUMULADO de un jugador (`PlayerState.storedDamage`, viaja en la foto). Suma el
 * daño que le quitan enemigos y jefes (no las trampas, ni el propio, ni el de aliados), hasta su
 * vida máxima. Tras 3 s sin recibir golpes baja un 15 % por segundo, un poco en cada tick. Hoy lo
 * gasta el Castigo del guerrero; cualquier clase puede usarlo.
 */
const D = BALANCE.storedDamage;

/** Un golpe de un enemigo o un jefe que le quitó `amount` de vida. */
export function storeDamage(p: PlayerState, amount: number, maxHp: number): void {
  if (amount <= 0) return;
  p.storedDamage = Math.min(maxHp, p.storedDamage + amount);
  p.storedIdleMs = 0;
}

/** Gasta todo lo acumulado y devuelve cuánto era. */
export function spendStoredDamage(p: PlayerState): number {
  const amount = p.storedDamage;
  p.storedDamage = 0;
  return amount;
}

export function clearStoredDamage(p: PlayerState): void {
  p.storedDamage = 0;
  p.storedIdleMs = 0;
}

/** v0.20.1: Castigo Tier III (rencor): lo acumulado no baja; se llama en cada tick del kit. */
export function holdStoredDamage(p: PlayerState): void {
  p.storedIdleMs = 0;
}

/** Lo llama `tickPlayerTimers`: tras la espera, lo acumulado se va gastando. */
export function decayStoredDamage(p: PlayerState, dtMs: number): void {
  p.storedIdleMs += dtMs;
  if (p.storedIdleMs <= D.idleMs) return;
  p.storedDamage -= p.storedDamage * D.decayPerSec * (dtMs / 1000);
  if (p.storedDamage < 0.5) p.storedDamage = 0;
}
