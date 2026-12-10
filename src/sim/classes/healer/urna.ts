import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { STATUS } from '../../../data/statusCatalog';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { outOfPlay } from '../../player/playerSim';
import { allocId } from '../../world';
import { clamp, dist, emitFx } from '../types';
import { HL } from './common';
import type { HealerKitSim } from './kit';
import { failCast, isUnlocked } from './shared';
import { healPlayer, stanceColor } from './staff';

const U = HL.urna;

/** Cifras de la urna según el tier (el Tier III usa las del II y suma la sobrecarga en la 0.23.3). */
export function urnaTier(tier: number): (typeof U.tiers)[number] {
  return U.tiers[Math.min(tier, 2) - 1];
}

/**
 * Curandero · [Q] URNA DE OFRENDA (v0.23.1). Se pone en el cursor (hasta `maxDist` px) y toma la
 * postura actual. Gracia ☀: cada medio segundo cura y da maná a los jugadores del radio (también
 * al curandero). Condena ☾: los enemigos del radio van más lentos (los jefes no). Dura 5 s; una
 * urna nueva reemplaza a la anterior.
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
  k.urns = [{ id: allocId(kit.ctx.world), x, y, stance: k.stance, radius: t.radius, ms: U.durationMs, pulseMs: 0, tier: st.tier }];
  k.cooldowns.urna = SKILL_BY_ID.urna.cooldownMs;
  emitFx(kit.ctx, { k: 'skillCast', id: 'urna', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'ring', x, y, radius: t.radius, color: stanceColor(k.stance), alpha: 0.6, scale: 1, ms: 350 });
}

export function stepUrns(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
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
