import { BALANCE } from '../../../data/balanceConfig';
import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { STATUS } from '../../../data/statusCatalog';
import { bossAlive, makeBossVulnerable, tauntBoss } from '../../boss/bossSim';
import { tauntEnemy } from '../../enemySim';
import { emitFx } from '../types';
import type { WarriorKitSim } from './kit';
import { failCast, preCheck } from './shared';

const F = BALANCE.warrior.fury;

/**
 * Guerrero · [Q] PROVOCAR: un grito que activa la FURIA (5 s: +10 % de daño y curación por cada
 * enemigo golpeado en la furia que muere). Los enemigos del radio, de distancia y jefes incluidos
 * (también el final), quedan provocados los mismos 5 s: persiguen y atacan al guerrero.
 */
export function castProvocar(kit: WarriorKitSim): void {
  if (!preCheck(kit, 'provocar')) return;
  const run = kit.ctx.run();
  const st = computeSkillStats(run, 'provocar');
  if (!trySpendMana(run, st.manaCost)) return failCast(kit, 'mana', 'provocar');
  const k = kit.sim;
  const world = kit.env.world();
  const p = kit.player;
  const { x, y } = p.body;
  k.furyMs = st.durationMs;
  k.furyHit.clear();
  // v0.20.1 Tier III (grito que quiebra): los provocados quedan vulnerables mientras dura la furia
  const breaks = st.hasTier3 && F.tier3Vulnerable;
  let taunted = 0;
  for (const e of world.enemies) {
    if (e.dead || Math.hypot(e.body.x - x, e.body.y - y) > st.range + e.body.r) continue;
    tauntEnemy(e, p.id, st.durationMs);
    if (breaks) e.status.add(STATUS.vulnerable, st.durationMs);
    taunted++;
  }
  const b = kit.ctx.boss() ? bossAlive(world) : null;
  if (b && Math.hypot(b.body.x - x, b.body.y - y) <= st.range + b.body.r && tauntBoss(world, p.id, st.durationMs)) {
    if (breaks) makeBossVulnerable(world, st.durationMs);
    taunted++;
  }
  k.cooldowns.provocar = SKILL_BY_ID.provocar.cooldownMs;
  emitFx(kit.ctx, { k: 'skillCast', id: 'provocar', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'ring', x, y, radius: 24, color: 0xef4444, alpha: 0.7, scale: st.range / 24, ms: 380 });
  emitFx(kit.ctx, { k: 'shake', ms: 140, intensity: 0.005 });
  emitFx(kit.ctx, { k: 'sfx', name: 'skillCast' });
  emitFx(kit.ctx, { k: 'floatText', x, y: y - 40, text: `${breaks ? '¡QUIEBRA!' : '¡FURIA!'}${taunted > 0 ? ` (${taunted})` : ''}`, color: '#f87171' });
}

/** La furia se gasta; los enemigos golpeados en ella que ya no están (murieron) curan. */
export function stepFury(kit: WarriorKitSim, dt: number): void {
  const k = kit.sim;
  if (k.furyMs <= 0) return;
  if (k.furyHit.size > 0 && !kit.player.downed) {
    const world = kit.env.world();
    for (const id of k.furyHit) {
      if (world.enemies.some((e) => e.id === id)) continue;
      k.furyHit.delete(id);
      const run = kit.ctx.run();
      const maxHp = kit.env.stats().maxHp;
      const heal = Math.min(maxHp - run.hp, Math.round(maxHp * F.healPerKill));
      if (heal <= 0) continue;
      run.hp += heal;
      emitFx(kit.ctx, { k: 'floatText', x: kit.player.body.x, y: kit.player.body.y - 30, text: `+${heal}`, color: '#4ade80' });
    }
  }
  k.furyMs = Math.max(0, k.furyMs - dt);
  if (k.furyMs === 0) k.furyHit.clear();
}
