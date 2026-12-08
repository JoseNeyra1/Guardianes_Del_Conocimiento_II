import { SKILL_BY_ID, type SkillId } from '../../../data/skillCatalog';
import { setPlayerVelocity } from '../../player/playerSim';
import { emitFx } from '../types';
import type { KnightSim } from './index';

/**
 * Caballero: lo que comparten sus habilidades (avisos y comprobaciones al lanzar).
 */

export function failCast(k: KnightSim, reason: 'locked' | 'mana', id: SkillId): void {
  const def = SKILL_BY_ID[id];
  if (reason === 'locked') {
    emitFx(k.ctx, { k: 'toast', msg: `🔒 ${def.name} aún no está desbloqueada (niveles 3 · 5 · 8 · 10).` });
  } else {
    emitFx(k.ctx, { k: 'sfx', name: 'noMana' });
    emitFx(k.ctx, {
      k: 'toast',
      msg: def.requiresFullMana ? `⚡ ${def.name} necesita la barra de maná LLENA.` : `💧 Maná insuficiente para ${def.name}.`
    });
  }
}

export function preCheck(k: KnightSim, id: SkillId): boolean {
  if (!k.ctx.run().skillsUnlocked.includes(id)) {
    failCast(k, 'locked', id);
    return false;
  }
  if ((k.cooldowns[id] ?? 0) > 0) return false;
  if (k.isLockingMovement()) return false;
  return true;
}

export function stopPlayer(k: KnightSim): void {
  setPlayerVelocity(k.ctx.player, 0, 0);
}
