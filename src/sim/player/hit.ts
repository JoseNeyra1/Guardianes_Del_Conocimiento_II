import { STATUS } from '../../data/statusCatalog';
import { applyHit, type Damageable } from '../../rules/applyHit';
import type { DamageModifier, HitIntent, HitResult } from '../../rules/damage';
import { playerDamageModifiers } from '../../rules/stats';
import { statusDamageModifiers } from '../../rules/status';
import { PLAYER_TIMING, type PlayerState } from './state';

/**
 * v0.11.2: DAÑO RECIBIDO por el jugador: el orden de siempre (inmune → escudo → defensa) y la
 * invulnerabilidad tras un golpe o un bloqueo perfecto. Restar la vida y los efectos lo hace el
 * cliente con el resultado (la vida vive en la run hasta la fase 7).
 */
export interface PlayerHitOpts {
  defense: number;
  /** Bloqueo del escudo para este golpe (según el arco y el momento en que se levantó). */
  block: { pct: number; perfect: boolean };
  /** Inmunidades de fuera de la simulación por ahora (depuración, habilidad en curso). */
  immuneIds: readonly string[];
}

const ctx = { state: null as unknown as PlayerState, opts: null as unknown as PlayerHitOpts };

const damageable: Damageable<typeof ctx> = {
  team: 'jugador',
  modifiers: ({ state, opts }, _intent, out: DamageModifier[]) => {
    // Estados con la etiqueta inmune.dano (tras un golpe o un bloqueo perfecto)
    statusDamageModifiers(state.status, out);
    for (const id of opts.immuneIds) out.push({ kind: 'inmune', id });
    if (state.dashActiveMs > 0) out.push({ kind: 'inmune', id: 'dash' });
    if (out.length > 0) return;
    out.push(...playerDamageModifiers(opts.defense, opts.block.pct, opts.block.perfect));
  },
  receive: ({ state }, result) => {
    if (result.perfect) state.status.add(STATUS.invulnerable, PLAYER_TIMING.perfectBlockInvulnMs);
    else if (result.finalAmount > 0) state.status.add(STATUS.invulnerable, PLAYER_TIMING.hurtInvulnMs);
  }
};

/** Resuelve un golpe al jugador y aplica la invulnerabilidad que corresponda. */
export function hitPlayer(state: PlayerState, intent: HitIntent, opts: PlayerHitOpts): HitResult {
  ctx.state = state;
  ctx.opts = opts;
  return applyHit(damageable, ctx, intent);
}
