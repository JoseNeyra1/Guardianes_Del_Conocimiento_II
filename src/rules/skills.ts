import { BALANCE } from '../data/balanceConfig';
import { EMBISTE_TIER3, SKILL_BY_ID, type SkillBaseStats, type SkillId } from '../data/skillCatalog';
import { affinityPageCount, affinityTierFromPages } from './codexBook';
import { applyOrnnUpgrade } from './equipment';
import { hasMana, isManaFull, maxManaOf } from './mana';
import type { RunState } from './runState';
import { levelGrowthMultiplier } from './stats';

export interface SkillRuntimeStats extends SkillBaseStats {
  id: SkillId;
  tier: 1 | 2 | 3;
  affinityPages: number;
  hasTier3: boolean;
  unlocked: boolean;
}

/**
 * Estadísticas finales de una habilidad:
 *  - Tier según las hojas de su sección afín del Códice (2 hojas → II, 4 hojas → III).
 *  - Tier II/III: regla Ornn con la MITAD del presupuesto de las armas (daño, alcance, duración y costo).
 *  - +3% de daño por cada hoja afín y el mismo crecimiento moderado por nivel que el personaje.
 *  - Tier III hereda lo del Tier II y añade su atributo.
 */
export function computeSkillStats(run: RunState, id: SkillId): SkillRuntimeStats {
  const def = SKILL_BY_ID[id];
  const pages = affinityPageCount(run, def.affinity);
  const tier = affinityTierFromPages(pages);

  let stats: SkillBaseStats = { ...def.base };
  if (tier >= 2) {
    const eligible = def.requiresFullMana
      ? ['damage', 'range', 'durationMs']
      : ['damage', 'range', 'durationMs', 'manaCost'];
    stats = applyOrnnUpgrade(stats as unknown as Record<string, number>, eligible, BALANCE.ornn.skillBudget) as unknown as SkillBaseStats;
  }

  const dmgMult = (1 + BALANCE.codex.damagePerAffinityPage * pages) * levelGrowthMultiplier(run.level);
  stats.damage = Math.round(stats.damage * dmgMult);
  if (def.requiresFullMana) stats.manaCost = maxManaOf(run);

  return {
    ...stats,
    id,
    tier,
    affinityPages: pages,
    hasTier3: tier >= 3,
    unlocked: run.skillsUnlocked.includes(id)
  };
}

/** v0.10.0: duración del embiste. En Tier III va más lento y recorre la misma distancia. */
export function embisteDurationMs(range: number, baseSpeed: number, tier3: boolean): number {
  const speed = tier3 ? baseSpeed * EMBISTE_TIER3.speedMult : baseSpeed;
  return (range / speed) * 1000;
}

/** v0.10.0: daño total de la ráfaga de estocadas (si todas aciertan al mismo objetivo). */
export function embisteStabsTotalDamage(embisteDamage: number): number {
  return EMBISTE_TIER3.stabs * Math.round(embisteDamage * EMBISTE_TIER3.stabDamageRatio);
}

/** ¿Se puede lanzar ahora? (desbloqueada, sin enfriamiento y con maná suficiente). */
export function canCastSkill(run: RunState, id: SkillId, cooldownRemainingMs: number): boolean {
  if (!run.skillsUnlocked.includes(id)) return false;
  if (cooldownRemainingMs > 0) return false;
  const def = SKILL_BY_ID[id];
  if (def.requiresFullMana) return isManaFull(run);
  return hasMana(run, computeSkillStats(run, id).manaCost);
}
