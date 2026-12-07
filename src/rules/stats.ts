import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { resolveHit, type DamageModifier } from './damage';
import type { Tier3AttributeId } from '../data/itemCatalog';
import { getEquipped, getItemAttribute, getItemEffectiveStats } from './equipment';
import type { RunState } from './runState';

export interface PlayerStats {
  level: number;
  maxHp: number;
  swordDamage: number;
  defense: number;
  moveSpeed: number;
  maxMana: number;
  shield: { blockPct: number; arcDeg: number } | null;
  attributes: Tier3AttributeId[];
}

/** Multiplicador moderado por nivel sobre las stats BASE (nivel 1 = x1). */
export function levelGrowthMultiplier(level: number): number {
  return 1 + BALANCE.levels.growthPerLevelPct * (Math.max(1, level) - 1);
}

/**
 * PIPELINE ÚNICO DE ESTADÍSTICAS (función pura, orden fijo):
 *   1. Base de la clase (v0.9.0: `classCatalog.ts`)
 *   2. Crecimiento por nivel (solo sobre la base)
 *   3. Equipo (espada, armadura, escudo) con su tier/rareza
 *   4. Bendiciones planas (Santuario)
 *   5. Topes
 * Ningún sistema debe tocar estas cifras por su cuenta: nivel, equipo y bendiciones
 * pasan todos por aquí para que el balance sea predecible.
 */
export function computePlayerStats(run: RunState): PlayerStats {
  const p = BALANCE.player;
  const cls = CLASS_BY_ID[run.classId];
  const growth = levelGrowthMultiplier(run.level);

  // 1 + 2. Base de la clase escalada por nivel
  let maxHp = cls.base.maxHp * growth;
  let swordDamage = cls.base.damage * growth;
  let defense = p.baseDefense;
  let moveSpeed = cls.base.moveSpeed;
  const maxMana = cls.base.maxMana;

  // 3. Equipo
  const attributes: Tier3AttributeId[] = [];
  let shield: PlayerStats['shield'] = null;
  for (const slot of ['sword', 'armor', 'shield'] as const) {
    const inst = getEquipped(run, slot);
    if (!inst) continue;
    const s = getItemEffectiveStats(inst);
    maxHp += s.maxHp ?? 0;
    swordDamage += s.damage ?? 0;
    defense += s.defense ?? 0;
    moveSpeed += s.moveSpeed ?? 0;
    if (slot === 'shield' && cls.usesShield) {
      shield = { blockPct: s.blockPct ?? 0, arcDeg: s.arcDeg ?? 90 };
    }
    const attr = getItemAttribute(inst);
    if (attr) attributes.push(attr);
  }

  // 4. Bendiciones
  maxHp += run.blessings.maxHp;
  swordDamage += run.blessings.damage;

  // 5. Topes
  defense = Math.min(p.maxDefense, Math.max(0, defense));
  moveSpeed = Math.max(150, moveSpeed);
  if (shield) {
    shield.blockPct = Math.min(100, Math.max(0, shield.blockPct));
    shield.arcDeg = Math.min(180, Math.max(30, shield.arcDeg));
  }

  return {
    level: run.level,
    maxHp: Math.round(maxHp),
    swordDamage: Math.round(swordDamage),
    defense,
    moveSpeed: Math.round(moveSpeed),
    maxMana,
    shield,
    attributes
  };
}

/** Daño final que recibe el jugador tras defensa y (si aplica) bloqueo del escudo. */
export function computeDamageTaken(rawDamage: number, defense: number, blockedPct: number = 0): number {
  // v0.8.8: usa el pipeline único con los mismos modificadores que el jugador
  return resolveHit(
    { amount: rawDamage, sourceTeam: 'hostil' },
    { team: 'jugador', modifiers: playerDamageModifiers(defense, blockedPct, false) }
  ).finalAmount;
}

/** Modificadores del jugador: escudo (si bloquea) y defensa con su mínimo. */
export function playerDamageModifiers(defense: number, blockedPct: number, perfect: boolean): DamageModifier[] {
  const mods: DamageModifier[] = [];
  if (blockedPct > 0 || perfect) mods.push({ kind: 'bloqueo', id: 'escudo', pct: blockedPct, perfect });
  mods.push({ kind: 'defensa', id: 'defensa', value: defense, min: BALANCE.player.minDamageTaken });
  return mods;
}

/** Mantiene la vida dentro de [0, maxHp] tras cambios de equipo o nivel. */
export function clampRunVitals(run: RunState): void {
  const s = computePlayerStats(run);
  run.hp = Math.min(s.maxHp, Math.max(0, run.hp));
  run.mana = Math.min(s.maxMana, Math.max(0, run.mana));
}
