import { SKILL_BY_ID, type SkillId } from '../../../data/skillCatalog';
import { emitFx } from '../types';
import type { HealerKitSim } from './kit';

/** Curandero: avisos al lanzar y la comprobación común de las habilidades. */

export function failCast(kit: HealerKitSim, reason: 'locked' | 'mana', id: SkillId): void {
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

/** ¿Está desbloqueada? Si no, avisa. */
export function isUnlocked(kit: HealerKitSim, id: SkillId): boolean {
  if (kit.ctx.run().skillsUnlocked.includes(id)) return true;
  failCast(kit, 'locked', id);
  return false;
}
