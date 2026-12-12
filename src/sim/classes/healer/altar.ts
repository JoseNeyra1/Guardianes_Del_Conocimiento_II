import { cutBossThreads } from '../../boss/bossSim';
import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { STATUS } from '../../../data/statusCatalog';
import { isManaFull, maxManaOf } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy, stunEnemy } from '../../enemySim';
import { outOfPlay } from '../../player/playerSim';
import { allocId } from '../../world';
import { dist, emitFx } from '../types';
import { HL, type Stance } from './common';
import type { HealerKitSim } from './kit';
import { failCast, isUnlocked } from './shared';
import { healPlayer } from './staff';

const J = HL.altar;

export type AltarVerdict = 'milagro' | 'supay' | 'sincretismo';

/** Qué juicio dan las 3 cargas: 3 soles, 3 lunas o mezcla (null si aún no hay 3). */
export function altarVerdict(charges: readonly Stance[]): AltarVerdict | null {
  if (charges.length < HL.charges) return null;
  const suns = charges.filter((c) => c === 'gracia').length;
  if (suns === charges.length) return 'milagro';
  if (suns === 0) return 'supay';
  return 'sincretismo';
}

/** Cifras del juicio según el tier (sin Tier III: el III usa las del II). */
export function altarTier(tier: number): (typeof J.tiers)[number] {
  return J.tiers[Math.min(tier, 2) - 1];
}

/**
 * Curandero · [X] JUICIO DEL ALTAR (v0.23.2, definitiva). Exige el maná lleno y lo vacía. Lee las
 * 3 últimas cargas del visor (sin 3 no se puede usar) y las BORRA: hay que volver a armarlo.
 * Área alrededor del curandero (radio 180; 220 en Tier II):
 *  - ☀☀☀ Milagro del Inti: cura 60 a los jugadores del área y les da 2 s de invulnerabilidad.
 *  - ☾☾☾ Ira del Supay: deja el área 3 s, con 20 de daño cada 0,5 s a los enemigos (y al jefe), e
 *    inmoviliza 1,5 s a los que están dentro al lanzarla.
 *  - Mezcla (2 + 1) Sincretismo: cura 30 a los jugadores y hace 50 de daño con empuje a los enemigos.
 */
export function castAltar(kit: HealerKitSim): void {
  if (!isUnlocked(kit, 'altar')) return;
  const k = kit.sim;
  if ((k.cooldowns.altar ?? 0) > 0) return;
  const verdict = altarVerdict(k.charges);
  if (!verdict) {
    emitFx(kit.ctx, { k: 'sfx', name: 'noMana' });
    emitFx(kit.ctx, { k: 'toast', msg: `⚖️ ${SKILL_BY_ID.altar.name} necesita 3 cargas (☀/☾): dispara un poco más.` });
    return;
  }
  const run = kit.ctx.run();
  if (!isManaFull(run)) return failCast(kit, 'mana', 'altar');
  run.mana = Math.max(0, run.mana - maxManaOf(run));
  const st = computeSkillStats(run, 'altar');
  const t = altarTier(st.tier);
  k.charges = [];
  k.cooldowns.altar = SKILL_BY_ID.altar.cooldownMs;
  const { x, y } = kit.player.body;
  emitFx(kit.ctx, { k: 'skillCast', id: 'altar', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'shake', ms: 220, intensity: 0.006 });
  const names: Record<AltarVerdict, string> = { milagro: '☀ Milagro del Inti', supay: '☾ Ira del Supay', sincretismo: '☀☾ Sincretismo' };
  emitFx(kit.ctx, { k: 'floatText', x, y: y - 56, text: names[verdict], color: verdict === 'supay' ? '#c4b5fd' : '#fde047' });
  emitFx(kit.ctx, {
    k: 'ring',
    x,
    y,
    radius: 30,
    color: verdict === 'supay' ? 0xa78bfa : 0xfde047,
    alpha: 0.8,
    scale: t.radius / 30,
    ms: 420
  });
  if (verdict === 'milagro') {
    emitFx(kit.ctx, { k: 'flash', ms: 180, r: 253, g: 224, b: 71 });
    healArea(kit, x, y, t.radius, t.miracleHeal, J.miracleInvulnMs);
  } else if (verdict === 'supay') {
    for (const e of kit.ctx.world.enemies) {
      if (!e.dead && dist(e.body.x, e.body.y, x, y) <= t.radius + e.body.r) stunEnemy(e, J.supayRootMs);
    }
    k.supay = [{ id: allocId(kit.ctx.world), x, y, radius: t.radius, ms: J.supayMs, tickMs: 0, damage: t.supayTick }];
  } else {
    healArea(kit, x, y, t.radius, t.mixHeal, 0);
    damageArea(kit, x, y, t.radius, t.mixDamage, J.knockback);
  }
}

function healArea(kit: HealerKitSim, x: number, y: number, r: number, heal: number, invulnMs: number): void {
  for (const q of kit.ctx.world.players) {
    if (outOfPlay(q) || dist(q.body.x, q.body.y, x, y) > r + q.body.r) continue;
    healPlayer(kit, q, heal);
    if (invulnMs > 0) q.state.status.add(STATUS.invulnerable, invulnMs);
  }
}

function damageArea(kit: HealerKitSim, x: number, y: number, r: number, damage: number, knockback: number): void {
  const world = kit.ctx.world;
  for (const e of world.enemies) {
    if (e.dead || dist(e.body.x, e.body.y, x, y) > r + e.body.r) continue;
    damageEnemy(world, e, damage, x, y, knockback);
    emitFx(kit.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xa78bfa, n: 5 });
  }
  cutBossThreads(world, x, y, r);
  const boss = kit.ctx.boss();
  if (boss?.alive() && boss.overlaps(x, y, r)) boss.damage(damage);
}

/** La Ira del Supay: un golpe cada 0,5 s a los enemigos del área mientras dura. */
export function stepAltar(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
  if (k.supay.length === 0) return;
  for (const s of k.supay) {
    s.ms -= dt;
    s.tickMs += dt;
    while (s.tickMs >= J.supayTickMs) {
      s.tickMs -= J.supayTickMs;
      damageArea(kit, s.x, s.y, s.radius, s.damage, 0);
    }
  }
  if (k.supay.some((s) => s.ms <= 0)) k.supay = k.supay.filter((s) => s.ms > 0);
}
