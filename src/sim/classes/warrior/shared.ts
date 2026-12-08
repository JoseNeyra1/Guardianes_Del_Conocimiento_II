import { BALANCE } from '../../../data/balanceConfig';
import { SKILL_BY_ID, type SkillId } from '../../../data/skillCatalog';
import { emitFx } from '../types';
import type { WarriorKitSim } from './kit';

/**
 * Guerrero: lo que comparten el champi, el mazazo y las habilidades: el daño base (con la furia),
 * los golpes que cuentan para la curación de la furia y los avisos al lanzar.
 */

const F = BALANCE.warrior.fury;

/** ×1,1 en furia, ×1 fuera de ella. */
export function furyMult(kit: WarriorKitSim): number {
  return kit.sim.furyMs > 0 ? 1 + F.damageBonus : 1;
}

/** Daño base de sus golpes: el del arma, +10 % en furia. */
export function warriorDamage(kit: WarriorKitSim): number {
  const base = kit.env.stats().swordDamage;
  return kit.sim.furyMs > 0 ? Math.round(base * furyMult(kit)) : base;
}

/** Un golpe suyo a un enemigo: en furia, si ese enemigo muere, el guerrero se cura. */
export function noteWarriorHit(kit: WarriorKitSim, enemyId: number): void {
  if (kit.sim.furyMs > 0) kit.sim.furyHit.add(enemyId);
}

export function failCast(kit: WarriorKitSim, reason: 'locked' | 'mana', id: SkillId): void {
  const def = SKILL_BY_ID[id];
  if (reason === 'locked') {
    emitFx(kit.ctx, { k: 'toast', msg: `🔒 ${def.name} aún no está desbloqueada (niveles 3 · 5 · 8 · 10).` });
  } else {
    emitFx(kit.ctx, { k: 'sfx', name: 'noMana' });
    emitFx(kit.ctx, {
      k: 'toast',
      msg: def.requiresFullMana ? `⚡ ${def.name} necesita la barra de maná LLENA.` : `💧 Maná insuficiente para ${def.name}.`
    });
  }
}

/** Desbloqueada, sin enfriamiento y sin el mazazo ni el giro en curso; si no está desbloqueada, avisa. */
export function preCheck(kit: WarriorKitSim, id: SkillId): boolean {
  if (!kit.ctx.run().skillsUnlocked.includes(id)) {
    failCast(kit, 'locked', id);
    return false;
  }
  if ((kit.sim.cooldowns[id] ?? 0) > 0) return false;
  if (kit.sim.isLockingMovement()) return false;
  return true;
}
