import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { globalCodexPct } from './codexBook';
import type { RunState } from './runState';

/** Maná por golpe de espada acertado, potenciado por el % global del Códice. */
export function manaPerSwordHit(run: RunState): number {
  const m = BALANCE.mana;
  return m.perSwordHit * (1 + globalCodexPct(run) * m.codexHitBonus);
}

/** v0.9.0: el maná máximo depende de la clase. */
export function maxManaOf(run: RunState): number {
  return CLASS_BY_ID[run.classId].base.maxMana;
}

export function addMana(run: RunState, amount: number): number {
  const before = run.mana;
  run.mana = Math.min(maxManaOf(run), Math.max(0, run.mana + amount));
  return run.mana - before;
}

export function gainManaOnSwordHit(run: RunState): number {
  return addMana(run, manaPerSwordHit(run));
}

/** Regeneración pasiva: solo fuera de combate (sala despejada o sin enemigos). */
export function regenMana(run: RunState, deltaMs: number, inCombat: boolean): void {
  if (inCombat) return;
  addMana(run, (BALANCE.mana.regenOutOfCombatPerSec * deltaMs) / 1000);
}

export function hasMana(run: RunState, cost: number): boolean {
  return run.mana + 1e-6 >= cost;
}

export function trySpendMana(run: RunState, cost: number): boolean {
  if (!hasMana(run, cost)) return false;
  run.mana = Math.max(0, run.mana - cost);
  return true;
}

export function isManaFull(run: RunState): boolean {
  return run.mana + 1e-6 >= maxManaOf(run);
}
