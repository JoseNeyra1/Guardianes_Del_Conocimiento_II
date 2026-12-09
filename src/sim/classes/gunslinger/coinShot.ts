import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { addCoinStreak, coinMultiplier, isCoinGlowing } from '../../../rules/gunslinger';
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
 * enemigos. v0.16.1 (pistolero v3): si hay otra moneda en el aire, una mitad salta a ella primero.
 * v0.16.2: cada moneda acertada sube la racha del Dead Eye y una que cae sin que le den la reinicia.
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
  const aim = k.ctx.aim();
  // v0.20.0 Tier III (doble moneda): dos monedas abiertas en V con un solo lanzamiento
  const half = (GS.coin.tier3SpreadDeg * Math.PI) / 360;
  const angles = st.hasTier3 ? [aim - half, aim + half] : [aim];
  for (const angle of angles) {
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
  }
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
  const fallen = k.coins.filter((c) => c.ageMs >= c.lifeMs);
  if (fallen.length === 0) return;
  k.coins = k.coins.filter((c) => c.ageMs < c.lifeMs);
  // v0.16.2 (A4): la moneda cayó sin que le dieran: es una falla y la racha vuelve a 0
  if (k.coinStreak > 0) {
    const c = fallen[0];
    fx(k, { k: 'floatText', x: c.groundX, y: c.groundY - 12, text: 'racha ✕', color: '#9ca3af' });
  }
  k.coinStreak = 0;
}

/** v0.16.2 (A4): `n` monedas acertadas (partidas o explotadas) suben la racha del Dead Eye. */
export function countCoinHits(k: GunslingerSim, n = 1): void {
  k.coinStreak = addCoinStreak(k.coinStreak, n);
}

/**
 * Una bala le dio a la moneda: se parte en dos y cada mitad busca un enemigo cercano.
 * v0.16.1 (A6): prioridad 1, las monedas antes que los enemigos. Si hay otra moneda en el aire a
 * `seekRadius`, la primera mitad salta a ella y la otra va al enemigo más cercano. `hop`: a esta
 * moneda la partió una mitad que saltó desde otra; su daño sube ×`chainMult` en vez de usar el
 * multiplicador por tiempo, que ya se contó en la primera moneda.
 */
export function splitCoin(k: GunslingerSim, c: SimCoin, baseDamage: number, hop = false): void {
  const mult = hop ? GS.coin.chainMult : coinMultiplier(c.ageMs, c.lifeMs);
  const damage = Math.round(baseDamage * mult);
  k.coins = k.coins.filter((x) => x !== c);
  countCoinHits(k);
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
  const enemies = candidates.map((x) => x.target);
  const next = nearestCoin(k, c.x, c.y);
  const targets: BulletTarget[] = next
    ? [{ coin: next.id }, enemies[0] ?? null]
    : enemies.length === 0
      ? [null, null]
      : enemies.length === 1
        ? [enemies[0], enemies[0]]
        : [enemies[0], enemies[1]];

  const glow = isCoinGlowing(c.ageMs);
  fx(k, { k: 'sfx', name: 'ricochet' });
  fx(k, { k: 'sparks', x: c.x, y: c.y, color: glow ? 0xffffff : 0xfacc15, n: glow ? 10 : 6 });
  fx(k, {
    k: 'floatText',
    x: c.x,
    y: c.y - 12,
    text: `×${mult.toFixed(2)}`,
    color: hop ? '#fb923c' : glow ? '#ffffff' : '#fde047'
  });
  const spread = k.ctx.world.rng.combat.next() * Math.PI;
  targets.forEach((target, i) => {
    const pos = targetPos(k, target);
    const angle = pos ? Math.atan2(pos.y - c.y, pos.x - c.x) : spread + i * Math.PI;
    spawnBullet(k, c.x, c.y, angle, 'half', damage, pos ? GS.coin.seekRadius * 2 : 160, {
      target,
      speed: GS.bulletSpeed * 1.4
    });
  });
}

/** v0.16.1: la moneda en el aire más cercana a (x, y), a `seekRadius` como mucho. */
function nearestCoin(k: GunslingerSim, x: number, y: number): SimCoin | null {
  let best: SimCoin | null = null;
  let bestD = GS.coin.seekRadius;
  for (const o of k.coins) {
    const d = dist(x, y, o.x, o.y);
    if (d <= bestD) {
      best = o;
      bestD = d;
    }
  }
  return best;
}
