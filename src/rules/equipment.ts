import { BALANCE, rarityToTier, type EquipSlot, type Rarity } from '../data/balanceConfig';
import {
  ITEM_BY_ID,
  ORNN_ELIGIBLE_ITEM_STATS,
  STANDARD_ITEM_POOL,
  type ItemDef,
  type ItemStats,
  type Tier3AttributeId
} from '../data/itemCatalog';
import type { SeededRng } from './prng';
import { findItem, nextUid, type ItemInstance, type RunState } from './runState';

/** Estadísticas donde "menos es mejor": la mejora resta en vez de sumar. */
const LOWER_IS_BETTER = new Set(['manaCost']);

/**
 * REGLA DE MEJORA TIPO ORNN (Plan v0.6, sección 11).
 * La mejora suma un PRESUPUESTO de poder (no un % fijo) repartido entre las estadísticas
 * elegibles según el peso que cada una ya tiene en el objeto:
 *   vp_s    = |valor_tier1[s]| × vp_por_punto[s]
 *   parte_s = vp_s / Σ vp
 *   delta_s = presupuesto × parte_s / vp_por_punto[s]
 * Si cambian las stats base del objeto, la mejora se recalcula sola.
 */
export function applyOrnnUpgrade<T extends Record<string, number | undefined>>(
  stats: T,
  eligible: string[],
  budget: number,
  valuePerPoint: Record<string, number> = BALANCE.ornn.valuePerPoint
): T {
  const out: Record<string, number | undefined> = { ...stats };
  const weights: { key: string; vp: number }[] = [];
  for (const key of eligible) {
    const v = stats[key];
    const vpp = valuePerPoint[key];
    if (v === undefined || v === 0 || !vpp) continue;
    weights.push({ key, vp: Math.abs(v) * vpp });
  }
  const total = weights.reduce((acc, w) => acc + w.vp, 0);
  if (total <= 0) return out as T;

  for (const w of weights) {
    const share = w.vp / total;
    const delta = (budget * share) / valuePerPoint[w.key];
    const base = stats[w.key] as number;
    const next = LOWER_IS_BETTER.has(w.key) ? base - delta : base + delta;
    out[w.key] = Math.max(0, Math.round(next));
  }
  return out as T;
}

export function getItemDef(inst: ItemInstance): ItemDef {
  return ITEM_BY_ID[inst.defId];
}

export function itemTier(inst: ItemInstance): 1 | 2 | 3 {
  return rarityToTier(inst.rarity);
}

/** Tier I = stats base; Tier II = mejora Ornn; Tier III = hereda Tier II + atributo. */
export function getItemEffectiveStats(inst: ItemInstance): ItemStats {
  const def = getItemDef(inst);
  if (!def) return {};
  if (inst.rarity === 'COMUN') return { ...def.stats };
  return applyOrnnUpgrade(
    def.stats as Record<string, number | undefined>,
    ORNN_ELIGIBLE_ITEM_STATS,
    BALANCE.ornn.budget[def.slot]
  ) as ItemStats;
}

export function getItemAttribute(inst: ItemInstance): Tier3AttributeId | null {
  const def = getItemDef(inst);
  if (!def || inst.rarity !== 'EPICO' || !def.tier3Attribute) return null;
  return def.tier3Attribute;
}

/** Elige una pieza estándar (nunca maestra) y su rareza (Común o Rara) para un cofre. */
export function rollStandardItem(rng: SeededRng, floor: number): { defId: string; rarity: Rarity } {
  const def = rng.pick(STANDARD_ITEM_POOL);
  const rareChance = BALANCE.economy.rareChance[Math.min(4, Math.max(1, floor))] ?? 0.3;
  return { defId: def.id, rarity: rng.next() < rareChance ? 'RARO' : 'COMUN' };
}

export function addItemToInventory(run: RunState, defId: string, rarity: Rarity): ItemInstance {
  const inst: ItemInstance = { uid: nextUid(run, 'item'), defId, rarity };
  run.inventory.push(inst);
  return inst;
}

export function equipItem(run: RunState, uid: string): boolean {
  const inst = findItem(run, uid);
  if (!inst) return false;
  const def = getItemDef(inst);
  if (!def) return false;
  run.equipped[def.slot] = inst.uid;
  return true;
}

export function unequipSlot(run: RunState, slot: EquipSlot): void {
  // La espada nunca se desequipa: sin espada no hay combate.
  if (slot === 'sword') return;
  run.equipped[slot] = null;
}

export function getEquipped(run: RunState, slot: EquipSlot): ItemInstance | null {
  return findItem(run, run.equipped[slot]);
}

/** Devuelve el uid de la pieza descartada o null si no se pudo (no se descarta lo equipado). */
export function discardItem(run: RunState, uid: string): boolean {
  if (Object.values(run.equipped).includes(uid)) return false;
  const before = run.inventory.length;
  run.inventory = run.inventory.filter((i) => i.uid !== uid);
  return run.inventory.length < before;
}
