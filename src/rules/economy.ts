import { BALANCE, type EquipSlot, type Rarity } from '../data/balanceConfig';
import { MASTER_ITEM_BY_SLOT } from '../data/itemCatalog';
import type { ChestTier } from './puzzleRules';
import { pickChestPage } from './codexBook';
import { addItemToInventory, rollStandardItem } from './equipment';
import type { SeededRng } from './prng';
import { nextUid, type ForgeResource, type ItemInstance, type RunState } from './runState';

export type ConsumableKind = 'potion' | 'bomb';
export type ChestKind = 'treasure' | 'secret' | 'combat';

/** Calidad del recurso de forja = calidad del cofre de acertijo (0 errores Épica, 1 Rara, 2+ Común). */
export function qualityFromChestTier(tier: ChestTier): Rarity {
  return tier === 'EPICO' ? 'EPICO' : tier === 'RARO' ? 'RARO' : 'COMUN';
}

/** La pieza maestra forjada toma la rareza de la calidad del recurso (Épica = Tier III). */
export function rarityFromResourceQuality(q: Rarity): Rarity {
  return q;
}

export function addGold(run: RunState, amount: number): void {
  run.gold = Math.max(0, run.gold + Math.round(amount));
}

export function spendGold(run: RunState, amount: number): boolean {
  if (amount < 0 || run.gold < amount) return false;
  run.gold -= amount;
  return true;
}

export interface PurchaseResult {
  ok: boolean;
  reason?: 'NO_GOLD' | 'FULL' | 'UNKNOWN';
}

export function buyConsumable(run: RunState, kind: ConsumableKind): PurchaseResult {
  const price = BALANCE.economy.prices[kind];
  if (price === undefined) return { ok: false, reason: 'UNKNOWN' };
  const max = kind === 'potion' ? BALANCE.economy.maxPotions : BALANCE.economy.maxBombs;
  if (run.consumables[kind] >= max) return { ok: false, reason: 'FULL' };
  if (!spendGold(run, price)) return { ok: false, reason: 'NO_GOLD' };
  run.consumables[kind] += 1;
  return { ok: true };
}

export function useConsumable(run: RunState, kind: ConsumableKind): boolean {
  if (run.consumables[kind] <= 0) return false;
  run.consumables[kind] -= 1;
  return true;
}

export function addForgeResource(run: RunState, quality: Rarity, floor: number): ForgeResource {
  const res: ForgeResource = { uid: nextUid(run, 'res'), quality, floor };
  run.resources.push(res);
  return res;
}

export function forgeCost(quality: Rarity): number {
  return BALANCE.economy.forgeGoldCost[rarityFromResourceQuality(quality)];
}

export interface ForgeResult {
  ok: boolean;
  reason?: 'NO_RESOURCE' | 'NO_GOLD';
  item?: ItemInstance;
}

/** Forja: 1 recurso + oro → pieza maestra del tipo elegido con rareza según la calidad del recurso. */
export function forgeMasterPiece(run: RunState, slot: EquipSlot, resourceUid: string): ForgeResult {
  const res = run.resources.find((r) => r.uid === resourceUid);
  if (!res) return { ok: false, reason: 'NO_RESOURCE' };
  const cost = forgeCost(res.quality);
  if (!spendGold(run, cost)) return { ok: false, reason: 'NO_GOLD' };
  run.resources = run.resources.filter((r) => r.uid !== resourceUid);
  const item = addItemToInventory(run, MASTER_ITEM_BY_SLOT[slot].id, rarityFromResourceQuality(res.quality));
  return { ok: true, item };
}

export interface ChestLoot {
  gold: number;
  item: { defId: string; rarity: Rarity } | null;
  pageId: string | null;
}

/** Contenido de un cofre normal: oro + (pieza del pool estándar) + hoja del Códice. */
export function rollChestLoot(
  run: RunState,
  kind: ChestKind,
  rng: SeededRng,
  keyPageId: string | null,
  floor: number
): ChestLoot {
  const [gMin, gMax] = BALANCE.economy.chestGold[kind];
  let gold = rng.int(gMin, gMax);
  const giveItem = kind !== 'combat' || rng.next() < BALANCE.economy.combatChestEquipChance;
  const item = giveItem ? rollStandardItem(rng, kind === 'secret' ? floor + 1 : floor) : null;
  const pageId = pickChestPage(run, keyPageId, rng);
  if (!pageId) gold += 15; // libro completo: compensación en oro
  return { gold, item, pageId };
}

/** Aplica un botín al estado de la run (sin efectos visuales). */
export function applyChestLoot(run: RunState, loot: ChestLoot): ItemInstance | null {
  addGold(run, loot.gold);
  run.counters.chestsOpened += 1;
  let inst: ItemInstance | null = null;
  if (loot.item) inst = addItemToInventory(run, loot.item.defId, loot.item.rarity);
  if (loot.pageId && !run.pagesOwned.includes(loot.pageId)) run.pagesOwned.push(loot.pageId);
  return inst;
}
