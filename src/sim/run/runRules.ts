import { BALANCE } from '../../data/balanceConfig';
import type { EnemyKind } from '../../data/roomTemplates';
import type { HitIntent, HitResult } from '../../rules/damage';
import { addGold } from '../../rules/economy';
import { addMana } from '../../rules/mana';
import { grantXp, xpForEnemyKind, type XpGrantResult } from '../../rules/progression';
import type { RunState } from '../../rules/runState';
import type { PlayerStats } from '../../rules/stats';
import { spawnPickup, type PickupKind } from '../pickups';
import { hitPlayer, type PlayerHitOpts } from '../player/hit';
import type { PlayerState } from '../player/state';
import type { SimWorld } from '../world';

/**
 * v0.11.6: lo que un golpe, una baja o un recolectable le hacen a la RUN (vida, maná, oro, XP,
 * contadores). Antes vivía repartido en `PlayerDamage`, `Pickups` y `PlayScene`; ahora lo usan
 * igual el navegador y la partida en Node (`sim/match.ts`).
 */

export interface PlayerHitOutcome {
  result: HitResult;
  /** Vida que perdió (0 si lo esquivó, lo bloqueó del todo o era inmune). */
  taken: number;
  /** Cayó: se suma la muerte y renace con la vida llena. */
  downed: boolean;
}

/** Golpe al jugador: resuelve inmunidad, escudo y defensa y lo resta de la vida de la run. */
export function applyPlayerHit(
  run: RunState,
  state: PlayerState,
  intent: HitIntent,
  opts: PlayerHitOpts,
  stats: Pick<PlayerStats, 'maxHp' | 'attributes'>
): PlayerHitOutcome {
  const result = hitPlayer(state, intent, opts);
  const out: PlayerHitOutcome = { result, taken: 0, downed: false };
  if (result.applied === 'ignorado') return out;
  if (result.blockedPct > 0 && result.perfect) return out;
  const taken = result.finalAmount;
  if (taken <= 0) return out;
  out.taken = taken;
  run.hp = Math.max(0, run.hp - taken);
  // Armadura maestra Épica: recuperas maná al recibir golpes
  if (stats.attributes.includes('MANA_AL_GOLPE')) addMana(run, 10);
  if (run.hp <= 0) {
    run.counters.deaths += 1;
    run.hp = stats.maxHp;
    out.downed = true;
  }
  return out;
}

export interface KillReward {
  xp: number;
  /** Lo que subió cada héroe (en el orden de `runs`). */
  grants: XpGrantResult[];
}

/**
 * Un enemigo cayó: cuenta la baja, da su XP y tira botín del flujo de azar "botín".
 * v0.13.0: la baja y el botín cuentan una vez (son del grupo); la XP completa va a cada héroe.
 */
export function rewardEnemyKill(world: SimWorld, runs: readonly RunState[], kind: EnemyKind, x: number, y: number): KillReward {
  if (runs.length > 0) runs[0].counters.kills += 1;
  const xp = xpForEnemyKind(kind);
  const grants = runs.map((run) => grantXp(run, xp));
  const drops = world.rng.drops;
  if (drops.next() < BALANCE.economy.enemyGoldChance) {
    const [gMin, gMax] = BALANCE.economy.enemyGold;
    spawnPickup(world, 'gold', drops.int(gMin, gMax), x - 8, y);
  }
  if (drops.next() < BALANCE.mana.orbDropChance) {
    spawnPickup(world, 'mana', BALANCE.mana.orbAmount, x + 8, y);
  }
  return { xp, grants };
}

/** Un jugador recogió oro o maná. */
export function collectPickup(run: RunState, kind: PickupKind, amount: number): void {
  if (kind === 'gold') addGold(run, amount);
  else addMana(run, amount);
}
