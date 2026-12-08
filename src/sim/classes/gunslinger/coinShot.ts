import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { coinMultiplier, isCoinGlowing } from '../../../rules/gunslinger';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { allocId } from '../../world';
import { dist } from '../types';
import { bossAlive, castDone, failMana, fx, isBlocked, preCheck, targetPos } from './shared';
import { spawnBullet } from './revolver';
import { GS, type BulletTarget, type SimCoin } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · F COIN SHOT: lanza un real; si una bala lo golpea, se parte y las mitades buscan
 * enemigos.
 */

export function throwCoin(k: GunslingerSim): void {
  if (!k.ctx.run().skillsUnlocked.includes('coinshot')) {
    preCheck(k, 'coinshot');
    return;
  }
  const slot = k.coinCooldowns.findIndex((c) => c <= 0);
  if (slot < 0) return;
  const st = computeSkillStats(k.ctx.run(), 'coinshot');
  if (!trySpendMana(k.ctx.run(), st.manaCost)) return failMana(k, 'coinshot');
  k.coinCooldowns[slot] = SKILL_BY_ID.coinshot.cooldownMs;
  const p = k.ctx.player.body;
  const angle = k.ctx.aim();
  k.coins.push({
    id: allocId(k.ctx.world),
    startX: p.x,
    startY: p.y + 6,
    dirX: Math.cos(angle),
    dirY: Math.sin(angle),
    dist: st.range,
    ageMs: 0,
    lifeMs: st.durationMs,
    x: p.x,
    y: p.y,
    groundX: p.x,
    groundY: p.y + 6,
    stopped: false
  });
  fx(k, { k: 'sfx', name: 'coin' });
  castDone(k, 'coinshot');
}

export function stepCoins(k: GunslingerSim, dt: number): void {
  if (k.coins.length === 0) return;
  for (const c of k.coins) {
    c.ageMs += dt;
    const t = Math.min(1, c.ageMs / c.lifeMs);
    const ease = 1 - (1 - t) * (1 - t);
    // Choca con rocas y muros: sigue en el aire pero ya no avanza
    if (!c.stopped) {
      const gx = c.startX + c.dirX * c.dist * ease;
      const gy = c.startY + c.dirY * c.dist * ease;
      if (isBlocked(k, gx, gy)) c.stopped = true;
      else {
        c.groundX = gx;
        c.groundY = gy;
      }
    }
    c.x = c.groundX;
    c.y = c.groundY - Math.sin(Math.PI * t) * 46;
  }
  if (k.coins.some((c) => c.ageMs >= c.lifeMs)) k.coins = k.coins.filter((c) => c.ageMs < c.lifeMs);
}

/** Una bala le dio a la moneda: se parte en dos y cada mitad busca un enemigo cercano. */
export function splitCoin(k: GunslingerSim, c: SimCoin, baseDamage: number): void {
  const mult = coinMultiplier(c.ageMs, c.lifeMs);
  const damage = Math.round(baseDamage * mult);
  const candidates: { target: BulletTarget; d: number }[] = [];
  for (const e of k.ctx.world.enemies) {
    if (e.dead) continue;
    const d = dist(c.x, c.y, e.body.x, e.body.y);
    if (d <= GS.coin.seekRadius) candidates.push({ target: e.id, d });
  }
  const bossPos = bossAlive(k) ? k.ctx.boss()?.position() : null;
  if (bossPos) {
    const d = dist(c.x, c.y, bossPos.x, bossPos.y);
    if (d <= GS.coin.seekRadius * 1.4) candidates.push({ target: 'boss', d });
  }
  candidates.sort((a, b) => a.d - b.d);
  const targets: BulletTarget[] =
    candidates.length === 0
      ? [null, null]
      : candidates.length === 1
        ? [candidates[0].target, candidates[0].target]
        : [candidates[0].target, candidates[1].target];

  const glow = isCoinGlowing(c.ageMs);
  fx(k, { k: 'sfx', name: 'ricochet' });
  fx(k, { k: 'sparks', x: c.x, y: c.y, color: glow ? 0xffffff : 0xfacc15, n: glow ? 10 : 6 });
  fx(k, { k: 'floatText', x: c.x, y: c.y - 12, text: `×${mult.toFixed(2)}`, color: glow ? '#ffffff' : '#fde047' });
  const spread = k.ctx.world.rng.combat.next() * Math.PI;
  targets.forEach((target, i) => {
    const pos = targetPos(k, target);
    const angle = pos ? Math.atan2(pos.y - c.y, pos.x - c.x) : spread + i * Math.PI;
    spawnBullet(k, c.x, c.y, angle, 'half', damage, pos ? GS.coin.seekRadius * 2 : 160, {
      target,
      speed: GS.bulletSpeed * 1.4
    });
  });
  k.coins = k.coins.filter((x) => x !== c);
}
