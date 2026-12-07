import { BALANCE, type EquipSlot } from '../../data/balanceConfig';
import type { SkillId } from '../../data/skillCatalog';
import { buyConsumable, forgeMasterPiece, useConsumable, type ConsumableKind } from '../../rules/economy';
import { discardItem, equipItem, unequipSlot } from '../../rules/equipment';
import { chooseSkill } from '../../rules/progression';
import type { ItemInstance, RunState } from '../../rules/runState';
import { clampRunVitals, computePlayerStats } from '../../rules/stats';

/**
 * v0.12.1: ACCIONES DE MENÚ y de consumibles. Los paneles (tienda, forja, inventario,
 * elección de habilidad) y las teclas [1]/[2] ya no cambian la run: piden una acción y la
 * partida la valida con las mismas reglas de `src/rules/`. En la red (0.12.4) es lo que manda
 * el cliente al servidor.
 */
export type RunAction =
  | { type: 'chooseSkill'; skill: SkillId }
  | { type: 'equip'; uid: string }
  | { type: 'unequip'; slot: EquipSlot }
  | { type: 'discard'; uid: string }
  | { type: 'buy'; kind: ConsumableKind }
  | { type: 'forge'; slot: EquipSlot; resourceUid: string }
  | { type: 'potion' }
  | { type: 'bomb' };

export type ActionFail =
  /** La tienda y la forja solo están en el campamento. */
  | 'NOT_IN_CAMP'
  /** Las bombas no se usan en el campamento. */
  | 'IN_CAMP'
  | 'NO_GOLD'
  | 'FULL'
  | 'UNKNOWN'
  | 'NO_RESOURCE'
  /** La habilidad no está entre las que se pueden elegir (o no queda elección pendiente). */
  | 'NOT_OFFERED'
  | 'NO_ITEM'
  /** La espada no se quita, y lo equipado no se descarta. */
  | 'LOCKED'
  | 'HP_FULL'
  | 'NONE_LEFT'
  /** v0.13.0: ese objeto de la mochila común lo lleva puesto un compañero. */
  | 'ALLY_ITEM'
  /** v0.13.2: caído no se usan pociones ni bombas (revive al pasar de sala). */
  | 'DOWNED';

export type ActionResult = { ok: true; item?: ItemInstance; heal?: number } | { ok: false; reason: ActionFail };

const ok = (extra: { item?: ItemInstance; heal?: number } = {}): ActionResult => ({ ok: true, ...extra });
const fail = (reason: ActionFail): ActionResult => ({ ok: false, reason });

/** Dónde está el jugador: lo que la partida sabe para validar la acción. */
export interface ActionPlace {
  inCamp: boolean;
}

/**
 * Aplica a la run una acción que no necesita el mundo (todas menos soltar la bomba, que la
 * pone la partida en el suelo). Valida antes de cambiar nada.
 */
export function applyRunAction(run: RunState, action: RunAction, place: ActionPlace): ActionResult {
  switch (action.type) {
    case 'chooseSkill':
      return chooseSkill(run, action.skill) ? ok() : fail('NOT_OFFERED');
    case 'equip':
      if (!equipItem(run, action.uid)) return fail('NO_ITEM');
      clampRunVitals(run);
      return ok();
    case 'unequip':
      if (action.slot === 'sword') return fail('LOCKED');
      unequipSlot(run, action.slot);
      clampRunVitals(run);
      return ok();
    case 'discard':
      if (Object.values(run.equipped).includes(action.uid)) return fail('LOCKED');
      return discardItem(run, action.uid) ? ok() : fail('NO_ITEM');
    case 'buy': {
      if (!place.inCamp) return fail('NOT_IN_CAMP');
      const r = buyConsumable(run, action.kind);
      return r.ok ? ok() : fail(r.reason ?? 'UNKNOWN');
    }
    case 'forge': {
      if (!place.inCamp) return fail('NOT_IN_CAMP');
      const r = forgeMasterPiece(run, action.slot, action.resourceUid);
      return r.ok ? ok({ item: r.item }) : fail(r.reason ?? 'UNKNOWN');
    }
    case 'potion': {
      const maxHp = computePlayerStats(run).maxHp;
      if (run.hp >= maxHp) return fail('HP_FULL');
      if (!useConsumable(run, 'potion')) return fail('NONE_LEFT');
      const before = run.hp;
      run.hp = Math.min(maxHp, run.hp + BALANCE.economy.potionHeal);
      return ok({ heal: run.hp - before });
    }
    case 'bomb':
      if (place.inCamp) return fail('IN_CAMP');
      return useConsumable(run, 'bomb') ? ok() : fail('NONE_LEFT');
  }
}
