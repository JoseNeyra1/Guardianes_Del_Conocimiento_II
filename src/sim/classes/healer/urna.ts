import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { STATUS } from '../../../data/statusCatalog';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy } from '../../enemySim';
import { outOfPlay } from '../../player/playerSim';
import { allocId } from '../../world';
import { clamp, dist, emitFx } from '../types';
import { HL, type HealerBolt, type HealerZone, type SimUrn, type Stance } from './common';
import type { HealerKitSim } from './kit';
import { failCast, isUnlocked } from './shared';
import { healPlayer, stanceColor } from './staff';

const U = HL.urna;
const T3 = HL.urna.tier3;

/** Cifras de la urna según el tier (el Tier III usa las del II y suma la sobrecarga). */
export function urnaTier(tier: number): (typeof U.tiers)[number] {
  return U.tiers[Math.min(tier, 2) - 1];
}

/**
 * Curandero · [Q] URNA DE OFRENDA (v0.23.1). Se pone en el cursor (hasta `maxDist` px) y toma la
 * postura actual. Gracia ☀: cada medio segundo cura y da maná a los jugadores del radio (también
 * al curandero). Condena ☾: los enemigos del radio van más lentos (los jefes no). Dura 5 s; una
 * urna nueva reemplaza a la anterior.
 * v0.23.3 Tier III, la sobrecarga: ver `urnAt` y `chargeUrn`.
 */
export function castUrna(kit: HealerKitSim): void {
  if (!isUnlocked(kit, 'urna')) return;
  const k = kit.sim;
  if ((k.cooldowns.urna ?? 0) > 0) return;
  const run = kit.ctx.run();
  const st = computeSkillStats(run, 'urna');
  if (!trySpendMana(run, st.manaCost)) return failCast(kit, 'mana', 'urna');
  const p = kit.player.body;
  const a = kit.aim;
  const d = clamp(kit.aimDist ?? U.maxDist, 0, U.maxDist);
  const b = kit.ctx.world.room.bounds;
  const x = clamp(p.x + Math.cos(a) * d, b.minX + 20, b.maxX - 20);
  const y = clamp(p.y + Math.sin(a) * d, b.minY + 20, b.maxY - 20);
  const t = urnaTier(st.tier);
  k.urns = [{ id: allocId(kit.ctx.world), x, y, stance: k.stance, radius: t.radius, ms: U.durationMs, pulseMs: 0, tier: st.tier, overcharge: null }];
  k.cooldowns.urna = SKILL_BY_ID.urna.cooldownMs;
  emitFx(kit.ctx, { k: 'skillCast', id: 'urna', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'ring', x, y, radius: t.radius, color: stanceColor(k.stance), alpha: 0.6, scale: 1, ms: 350 });
}

export function stepUrns(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
  stepZones(kit, dt);
  if (k.urns.length === 0) return;
  const world = kit.ctx.world;
  for (const u of k.urns) {
    u.ms -= dt;
    const t = urnaTier(u.tier);
    if (u.stance === 'condena') {
      const status = u.tier >= 2 ? STATUS.lentoUrnaFuerte : STATUS.lentoUrna;
      for (const e of world.enemies) {
        if (e.dead || dist(e.body.x, e.body.y, u.x, u.y) > u.radius + e.body.r) continue;
        e.status.add(status, status.durationMs);
      }
      continue;
    }
    u.pulseMs += dt;
    while (u.pulseMs >= U.pulseMs) {
      u.pulseMs -= U.pulseMs;
      const heal = Math.round((t.healPerSec * U.pulseMs) / 1000);
      const mana = (t.manaPerSec * U.pulseMs) / 1000;
      for (const q of world.players) {
        if (outOfPlay(q) || dist(q.body.x, q.body.y, u.x, u.y) > u.radius + q.body.r) continue;
        healPlayer(kit, q, heal);
        kit.env.giveMana?.(q.id, mana);
      }
    }
  }
  if (k.urns.some((u) => u.ms <= 0)) k.urns = k.urns.filter((u) => u.ms > 0);
}

/** v0.23.3: la urna en Tier III que toca el proyectil (null si no hay o no es Tier III). */
export function urnAt(kit: HealerKitSim, b: HealerBolt): SimUrn | null {
  for (const u of kit.sim.urns) {
    if (u.tier >= 3 && Math.hypot(b.x - u.x, b.y - u.y) <= T3.hitRadius) return u;
  }
  return null;
}

/**
 * v0.23.3 Tier III, LA SOBRECARGA. Un proyectil propio toca la urna: el 1.º la carga con su postura
 * y el 2.º la hace explotar en todo su radio según los dos disparos (la urna se gasta):
 *  - ☀☀: cura 45 al instante y deja un aura de 8/s durante 3 s.
 *  - ☾☾: 60 de daño y rompe la armadura (vulnerable, +25 %, 4 s); deja un charco de azufre de 10/s 3 s.
 *  - ☀☾: cura 25 y hace 35 de daño con empuje.
 */
export function chargeUrn(kit: HealerKitSim, u: SimUrn, stance: Stance): void {
  if (!u.overcharge) {
    u.overcharge = stance;
    emitFx(kit.ctx, { k: 'ring', x: u.x, y: u.y, radius: 18, color: stanceColor(stance), alpha: 0.9, scale: 2, ms: 260 });
    emitFx(kit.ctx, { k: 'sfx', name: 'skillCharge' });
    return;
  }
  const first = u.overcharge;
  kit.sim.urns = kit.sim.urns.filter((x) => x !== u);
  const world = kit.ctx.world;
  const { x, y, radius } = u;
  emitFx(kit.ctx, { k: 'shake', ms: 160, intensity: 0.005 });
  if (first === 'gracia' && stance === 'gracia') {
    emitFx(kit.ctx, { k: 'floatText', x, y: y - 40, text: '☀☀ Ofrenda', color: '#fde047' });
    emitFx(kit.ctx, { k: 'ring', x, y, radius: 30, color: 0xfde047, alpha: 0.85, scale: radius / 30, ms: 380 });
    healIn(kit, x, y, radius, T3.sunHeal);
    addZone(kit, 'aura', x, y, radius, T3.auraMs, (T3.auraPerSec * T3.zoneTickMs) / 1000);
  } else if (first === 'condena' && stance === 'condena') {
    emitFx(kit.ctx, { k: 'floatText', x, y: y - 40, text: '☾☾ Azufre', color: '#c4b5fd' });
    emitFx(kit.ctx, { k: 'ring', x, y, radius: 30, color: 0xa78bfa, alpha: 0.85, scale: radius / 30, ms: 380 });
    for (const e of world.enemies) {
      if (e.dead || dist(e.body.x, e.body.y, x, y) > radius + e.body.r) continue;
      damageEnemy(world, e, T3.moonDamage, x, y, 0);
      e.status.add(STATUS.vulnerable, T3.armorBreakMs);
    }
    hitBoss(kit, x, y, radius, T3.moonDamage);
    addZone(kit, 'azufre', x, y, radius, T3.sulfurMs, (T3.sulfurPerSec * T3.zoneTickMs) / 1000);
  } else {
    emitFx(kit.ctx, { k: 'floatText', x, y: y - 40, text: '☀☾ Equilibrio', color: '#fde047' });
    emitFx(kit.ctx, { k: 'ring', x, y, radius: 30, color: 0xf5f5f4, alpha: 0.85, scale: radius / 30, ms: 380 });
    healIn(kit, x, y, radius, T3.mixHeal);
    for (const e of world.enemies) {
      if (e.dead || dist(e.body.x, e.body.y, x, y) > radius + e.body.r) continue;
      damageEnemy(world, e, T3.mixDamage, x, y, T3.knockback);
    }
    hitBoss(kit, x, y, radius, T3.mixDamage);
  }
}

function healIn(kit: HealerKitSim, x: number, y: number, r: number, amount: number): void {
  for (const q of kit.ctx.world.players) {
    if (outOfPlay(q) || dist(q.body.x, q.body.y, x, y) > r + q.body.r) continue;
    healPlayer(kit, q, amount);
  }
}

function hitBoss(kit: HealerKitSim, x: number, y: number, r: number, damage: number): void {
  const boss = kit.ctx.boss();
  if (boss?.alive() && boss.overlaps(x, y, r)) boss.damage(damage);
}

function addZone(kit: HealerKitSim, kind: HealerZone['kind'], x: number, y: number, radius: number, ms: number, amount: number): void {
  kit.sim.zones.push({ id: allocId(kit.ctx.world), kind, x, y, radius, ms, tickMs: 0, amount });
}

/** El aura y el charco de azufre: un golpe cada `zoneTickMs` mientras duran. */
function stepZones(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
  if (k.zones.length === 0) return;
  const world = kit.ctx.world;
  for (const z of k.zones) {
    z.ms -= dt;
    z.tickMs += dt;
    while (z.tickMs >= T3.zoneTickMs) {
      z.tickMs -= T3.zoneTickMs;
      if (z.kind === 'aura') {
        healIn(kit, z.x, z.y, z.radius, z.amount);
        continue;
      }
      for (const e of world.enemies) {
        if (e.dead || dist(e.body.x, e.body.y, z.x, z.y) > z.radius + e.body.r) continue;
        damageEnemy(world, e, z.amount, z.x, z.y, 0);
      }
      hitBoss(kit, z.x, z.y, z.radius, z.amount);
    }
  }
  if (k.zones.some((z) => z.ms <= 0)) k.zones = k.zones.filter((z) => z.ms > 0);
}
