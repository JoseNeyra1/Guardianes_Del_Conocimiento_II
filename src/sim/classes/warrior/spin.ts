import { BALANCE } from '../../../data/balanceConfig';
import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { bossAlive, cutBossThreads, damageBoss } from '../../boss/bossSim';
import { damageEnemy } from '../../enemySim';
import { setPlayerVelocity } from '../../player/playerSim';
import { emitFx } from '../types';
import type { WarriorKitSim } from './kit';
import type { WarriorSim } from './index';
import { failCast, furyMult, noteWarriorHit, preCheck } from './shared';

const S = BALANCE.warrior.spin;

/**
 * Guerrero · [R] GIRO: sigue el recorrido del mazazo en línea (se prepara quieto, gira y vuelve a
 * la postura sin moverse). Pega a todo lo que está en el radio, solo daño (sin empuje). El borde
 * del giro, donde pasa la cabeza del mazo, pega ×1,5. Se cura el 5 % del daño que hace.
 * v0.20.2 Tier III (torbellino): tras prepararse quieto da 3 golpes seguidos (uno cada 0,35 s),
 * moviéndose a la mitad de velocidad; cada golpe sale donde está y cura su 5 %.
 */

/** ¿El giro está en curso (preparación o giro)? El guerrero queda quieto. */
export function isSpinning(k: WarriorSim): boolean {
  return k.spinWindupMs > 0 || k.spinStrikeMs > 0;
}

/** Daño según la distancia al guerrero: el borde del giro (la cabeza del mazo) pega más. */
export function spinEffect(base: number, radius: number, dist: number): { damage: number; sweet: boolean } {
  const sweet = dist >= radius - S.sweetWidth;
  return { damage: Math.round(base * (sweet ? S.sweetDamageMult : 1)), sweet };
}

export function castGiro(kit: WarriorKitSim): void {
  if (!preCheck(kit, 'giro')) return;
  if (kit.ctx.boss()?.carryingStone()) return;
  const run = kit.ctx.run();
  const st = computeSkillStats(run, 'giro');
  if (!trySpendMana(run, st.manaCost)) return failCast(kit, 'mana', 'giro');
  const k = kit.sim;
  k.spinWindupMs = S.windupMs;
  k.spinRadius = st.range;
  k.spinDamage = st.damage;
  // v0.20.2 Tier III (torbellino): golpes seguidos y se mueve a la mitad mientras gira
  k.spinTier3 = st.hasTier3;
  k.spinHitsLeft = st.hasTier3 ? S.tier3Hits - 1 : 0;
  k.cooldowns.giro = SKILL_BY_ID.giro.cooldownMs;
  setPlayerVelocity(kit.player, 0, 0);
  emitFx(kit.ctx, { k: 'skillCast', id: 'giro', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'sfx', name: 'skillCharge' });
}

function strike(kit: WarriorKitSim): void {
  const { env, ctx, player: p } = kit;
  const k = kit.sim;
  const world = env.world();
  const { x, y } = p.body;
  const radius = k.spinRadius;
  const base = Math.round(k.spinDamage * furyMult(kit));
  emitFx(ctx, { k: 'maceSpin', x, y, radius, sweetFrom: radius - S.sweetWidth });
  emitFx(ctx, { k: 'sfx', name: 'explosion' });
  emitFx(ctx, { k: 'shake', ms: 100, intensity: 0.004 });

  let dealt = 0;
  for (const e of world.enemies) {
    if (e.dead) continue;
    const dist = Math.hypot(e.body.x - x, e.body.y - y);
    if (dist > radius + e.body.r) continue;
    const fx = spinEffect(base, radius, dist);
    const before = e.hp;
    noteWarriorHit(kit, e.id);
    damageEnemy(world, e, fx.damage, x, y, 0);
    dealt += before - Math.max(0, e.hp);
    emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: fx.sweet ? 0xfacc15 : 0xa8a29e, n: fx.sweet ? 10 : 6 });
  }
  cutBossThreads(world, x, y, radius);
  const b = ctx.boss() ? bossAlive(world) : null;
  if (b) {
    const dist = Math.hypot(b.body.x - x, b.body.y - y);
    if (dist <= radius + b.body.r) {
      const before = b.state.hp;
      damageBoss(world, spinEffect(base, radius, dist).damage);
      dealt += Math.max(0, before - b.state.hp);
    }
  }
  // Acertijos: el giro golpea los mecanismos a su alrededor
  if (env.roomKind() === 'PUZZLE') env.puzzleSwordHit(x, y, radius);

  const heal = Math.round(dealt * S.healOfDamage);
  if (heal > 0 && !p.downed) {
    const run = ctx.run();
    const gain = Math.min(env.stats().maxHp - run.hp, heal);
    if (gain > 0) {
      run.hp += gain;
      emitFx(ctx, { k: 'floatText', x, y: y - 30, text: `+${gain}`, color: '#4ade80' });
    }
  }
}

export function stepSpin(kit: WarriorKitSim, dt: number): void {
  const k = kit.sim;
  if (k.spinWindupMs > 0) {
    k.spinWindupMs -= dt;
    if (k.spinWindupMs <= 0) {
      k.spinWindupMs = 0;
      k.spinStrikeMs = S.strikeMs;
      strike(kit);
    }
  } else if (k.spinStrikeMs > 0) {
    k.spinStrikeMs = Math.max(0, k.spinStrikeMs - dt);
    if (k.spinStrikeMs > 0) return;
    if (k.spinHitsLeft > 0) {
      // Torbellino: el siguiente golpe sale donde está ahora
      k.spinHitsLeft--;
      k.spinStrikeMs = S.strikeMs;
      strike(kit);
    } else {
      k.spinTier3 = false;
    }
  }
}
