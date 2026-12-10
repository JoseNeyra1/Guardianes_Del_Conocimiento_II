import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { coinMultiplier, isCoinGlowing } from '../../../rules/gunslinger';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { allocId } from '../../world';
import { dist } from '../types';
import { bossAlive, castDone, failMana, fx, isBlocked, preCheck, targetPos } from './shared';
import { spawnBullet } from './revolver';
import { GS, type BulletTarget, type SimCoin, type SimPlayerBullet } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · F COIN SHOT: lanza un real; si una bala lo golpea, se parte y las mitades buscan
 * enemigos. v0.24.2: la MONEDA es un blanco (se le dispara, no es proyectil) y se activa una sola
 * vez; la MITAD es un proyectil (no se le puede disparar) que hereda el tipo de bala que partió la
 * moneda: normal, Fanning (rebota) o Full shot (se incrusta y explota). Ya no hay racha de monedas.
 * v0.24.3 Tier III (cadena): las 2 mitades buscan primero otras monedas y después enemigos, y el
 * multiplicador se acumula en cada salto.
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
  {
    const angle = aim;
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
  if (k.coins.some((c) => c.ageMs >= c.lifeMs)) k.coins = k.coins.filter((c) => c.ageMs < c.lifeMs);
}

/**
 * Una bala le dio a la moneda: se parte en dos y cada mitad busca un enemigo cercano.
 * v0.16.1 (A6): prioridad 1, las monedas antes que los enemigos. Si hay otra moneda en el aire a
 * `seekRadius`, la primera mitad salta a ella y la otra va al enemigo más cercano. `hop`: a esta
 * moneda la partió una mitad que saltó desde otra; su daño sube ×`chainMult` en vez de usar el
 * multiplicador por tiempo, que ya se contó en la primera moneda.
 * v0.24.2: `by` es la bala que la partió; las mitades heredan su tipo (y la carga del Full shot).
 */
export function splitCoin(k: GunslingerSim, c: SimCoin, by: SimPlayerBullet, hop = false): void {
  // v0.24.3: en la cadena el multiplicador se acumula (el de esta moneda × chainMult sobre el daño
  // de la mitad, que ya traía el de las monedas anteriores)
  const mult = coinMultiplier(c.ageMs, c.lifeMs) * (hop ? GS.coin.chainMult : 1);
  const damage = Math.round(by.damage * mult);
  const inherit: 'normal' | 'fan' | 'full' = by.kind === 'half' ? (by.halfOf ?? 'normal') : by.kind === 'fan' ? 'fan' : by.kind === 'full' ? 'full' : 'normal';
  k.coins = k.coins.filter((x) => x !== c);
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
  // v0.24.3 Tier III (cadena): prioridad 1, otras monedas (que ninguna mitad busque ya); prioridad 2, enemigos
  const chain = computeSkillStats(k.ctx.run(), 'coinshot').hasTier3;
  const coinTargets: BulletTarget[] = chain ? nearestCoins(k, c.x, c.y, 2).map((o) => ({ coin: o.id })) : [];
  const targets: BulletTarget[] = [...coinTargets];
  if (targets.length < 2) {
    const rest = enemies.length === 0 ? [null, null] : enemies.length === 1 ? [enemies[0], enemies[0]] : [enemies[0], enemies[1]];
    targets.push(...rest.slice(0, 2 - targets.length));
  }

  const glow = isCoinGlowing(c.ageMs);
  fx(k, { k: 'sfx', name: 'ricochet' });
  fx(k, { k: 'sparks', x: c.x, y: c.y, color: glow ? 0xffffff : 0xfacc15, n: glow ? 10 : 6 });
  fx(k, {
    k: 'floatText',
    x: c.x,
    y: c.y - 12,
    text: `×${mult.toFixed(2)}`,
    color: inherit === 'full' || hop ? '#fb923c' : glow ? '#ffffff' : '#fde047'
  });
  const spread = k.ctx.world.rng.combat.next() * Math.PI;
  targets.forEach((target, i) => {
    const pos = targetPos(k, target);
    const angle = pos ? Math.atan2(pos.y - c.y, pos.x - c.x) : spread + i * Math.PI;
    spawnBullet(k, c.x, c.y, angle, 'half', damage, pos ? GS.coin.seekRadius * 2 : 160, {
      target,
      speed: GS.bulletSpeed * 1.4,
      halfOf: inherit,
      fullLevel: inherit === 'full' ? by.fullLevel : 0,
      bounces: inherit === 'fan' ? GS.fanning.maxBounces : 0,
      // v0.24.3: la perforación y las marcas del Fanning Tier III también pasan a las mitades
      pierce: inherit === 'fan' ? by.pierceLeft : 0,
      markDamage: by.markDamage
    });
  });
}

/**
 * v0.24.3: hasta `n` monedas en el aire, de la más cercana a la más lejana (a `seekRadius` como
 * mucho), sin las que ya busca otra mitad.
 */
function nearestCoins(k: GunslingerSim, x: number, y: number, n: number): SimCoin[] {
  const taken = new Set<number>();
  for (const b of k.bullets) if (b.kind === 'half' && b.target !== null && typeof b.target === 'object') taken.add(b.target.coin);
  return k.coins
    .filter((o) => !taken.has(o.id))
    .map((o) => ({ o, d: dist(x, y, o.x, o.y) }))
    .filter((x) => x.d <= GS.coin.seekRadius)
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .map((x) => x.o);
}
