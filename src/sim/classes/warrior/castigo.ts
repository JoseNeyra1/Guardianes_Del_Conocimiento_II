import { BALANCE } from '../../../data/balanceConfig';
import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { computeSkillStats } from '../../../rules/skills';
import { bossAlive, damageBoss, stunBoss } from '../../boss/bossSim';
import { damageEnemy, stunEnemy } from '../../enemySim';
import { spendStoredDamage } from '../../player/storedDamage';
import { emitFx } from '../types';
import type { WarriorKitSim } from './kit';
import { furyMult, noteWarriorHit, preCheck } from './shared';

const K = BALANCE.warrior.castigo;

/**
 * Guerrero · [F] CASTIGO: devuelve TODO el daño acumulado (`storedDamage`, lo que le quitaron
 * enemigos y jefes) en un trapecio hacia el cursor, sin punto dulce. Pega más cuanta menos vida
 * le queda (×1 / ×1,5 / ×2) y en furia; los vulnerables reciben su ×1,25 como cualquier golpe.
 * Sin nada acumulado no sale. No cuesta maná.
 */

/** Multiplicador según la parte de la vida que le queda. */
export function castigoHpMult(hp: number, maxHp: number): number {
  const ratio = maxHp > 0 ? hp / maxHp : 1;
  for (const t of K.hpTiers) if (ratio > t.above) return t.mult;
  return K.hpTiers[K.hpTiers.length - 1].mult;
}

/** ¿(tx, ty) con radio `r` cae en el trapecio que sale de (x, y) hacia `angle`? */
export function inCastigo(x: number, y: number, angle: number, length: number, tx: number, ty: number, r: number): boolean {
  const dx = tx - x;
  const dy = ty - y;
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  if (along < -r || along > length + r) return false;
  const across = Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle));
  const t = Math.max(0, Math.min(1, along / length));
  return across <= (K.nearWidth + (K.farWidth - K.nearWidth) * t) / 2 + r;
}

export function castCastigo(kit: WarriorKitSim): void {
  if (!preCheck(kit, 'castigo')) return;
  if (kit.ctx.boss()?.carryingStone()) return;
  const p = kit.player;
  const stored = p.state.storedDamage;
  if (stored < 1) {
    emitFx(kit.ctx, { k: 'sfx', name: 'noMana' });
    emitFx(kit.ctx, { k: 'toast', msg: '💢 Castigo: todavía no acumulaste daño de los enemigos.' });
    return;
  }
  const { env, ctx } = kit;
  const run = ctx.run();
  const st = computeSkillStats(run, 'castigo');
  const world = env.world();
  const { x, y } = p.body;
  const a = kit.aim;
  const mult = castigoHpMult(run.hp, env.stats().maxHp);
  const damage = Math.round(spendStoredDamage(p.state) * mult * furyMult(kit));
  kit.sim.cooldowns.castigo = SKILL_BY_ID.castigo.cooldownMs;

  // v0.20.1 Tier III (rencor): además aturde a los que toca (el jefe final no se aturde)
  const stunMs = st.hasTier3 ? K.tier3StunMs : 0;
  for (const e of world.enemies) {
    if (e.dead || !inCastigo(x, y, a, st.range, e.body.x, e.body.y, e.body.r)) continue;
    noteWarriorHit(kit, e.id);
    damageEnemy(world, e, damage, x, y, 0);
    if (stunMs > 0 && !e.dead) stunEnemy(e, stunMs);
    emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xef4444, n: 10 });
  }
  const b = ctx.boss() ? bossAlive(world) : null;
  if (b && inCastigo(x, y, a, st.range, b.body.x, b.body.y, b.body.r)) {
    damageBoss(world, damage);
    if (stunMs > 0) stunBoss(world, stunMs);
  }

  emitFx(ctx, { k: 'skillCast', id: 'castigo', tier: st.tier, level: run.level });
  emitFx(ctx, { k: 'playerSlash', angle: a });
  emitFx(ctx, { k: 'castigoWave', x, y, angle: a, length: st.range, nearWidth: K.nearWidth, farWidth: K.farWidth });
  emitFx(ctx, { k: 'sfx', name: 'explosion' });
  emitFx(ctx, { k: 'shake', ms: 130, intensity: 0.004 + Math.min(0.006, damage / 20000) });
  emitFx(ctx, { k: 'floatText', x, y: y - 40, text: `💢 ${damage}${mult > 1 ? ` ×${mult}` : ''}${stunMs > 0 ? ' · aturde' : ''}`, color: '#f87171' });
}
