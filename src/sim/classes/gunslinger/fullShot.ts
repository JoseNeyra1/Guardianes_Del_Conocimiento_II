import { coinMultiplier, fullShotLevel, isReloading, spendAmmo } from '../../../rules/gunslinger';
import { hasMana, trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy } from '../../enemySim';
import { dist } from '../types';
import { castDone, failMana, fx, later, muzzle, needAmmo, preCheck } from './shared';
import { spawnBullet } from './revolver';
import { countCoinHits } from './coinShot';
import { GS, type SimCoin, type SimPlayerBullet } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · Q FULL SHOT (mantener): bala cargada que explota 1 o 2 veces.
 * v0.16.1 (pistolero v3): si da en una moneda, la moneda explota con su multiplicador, y toda
 * explosión del Full shot hace explotar las monedas que alcanza (v0.16.2: cada una suma a la racha).
 */

export function startFullShot(k: GunslingerSim): void {
  if (!preCheck(k, 'fullshot') || !needAmmo(k, 1)) return;
  const st = computeSkillStats(k.ctx.run(), 'fullshot');
  if (!hasMana(k.ctx.run(), st.manaCost)) return failMana(k, 'fullshot');
  k.fullCharging = true;
  k.fullChargeMs = 0;
  k.fullLevelShown = 0;
}

export function releaseFullShot(k: GunslingerSim): void {
  k.fullCharging = false;
  const st = computeSkillStats(k.ctx.run(), 'fullshot');
  const level = fullShotLevel(k.fullChargeMs, st.durationMs);
  // Soltar antes de la carga 1 no dispara ni gasta nada
  if (level === 0) return;
  if (isReloading(k.gun) || k.gun.ammo < 1) return;
  if (!trySpendMana(k.ctx.run(), st.manaCost)) return failMana(k, 'fullshot');
  const angle = k.ctx.aim();
  const p = k.ctx.player;
  spendAmmo(k.gun, 1);
  p.state.facingAngle = angle;
  fx(k, { k: 'playerSlash', angle });
  fx(k, { k: 'sfx', name: 'gunShot' });
  fx(k, { k: 'sfx', name: 'skillCast' });
  const m = muzzle(k, angle);
  fx(k, { k: 'muzzle', x: m.x, y: m.y, color: 0xfb923c });
  fx(k, { k: 'shake', ms: 90, intensity: 0.004 });
  // v0.20.0 Tier III: perforante (explota en cada enemigo que atraviesa)
  spawnBullet(k, p.body.x, p.body.y, angle, 'full', st.damage, st.range, { fullLevel: level, pierce: st.hasTier3 ? GS.fullShot.tier3Pierce : 0 });
  castDone(k, 'fullshot', level);
}

export function explode(k: GunslingerSim, x: number, y: number, damage: number, hitBoss: boolean): void {
  const r = GS.fullShot.radius;
  fx(k, { k: 'ring', x, y, radius: r * 0.35, color: 0xfb923c, alpha: 0.55, scale: 2.9, ms: 260 });
  fx(k, { k: 'sparks', x, y, color: 0xf97316, n: 10 });
  fx(k, { k: 'sfx', name: 'explosion' });
  fx(k, { k: 'shake', ms: 120, intensity: 0.006 });
  const { world } = k.ctx;
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (dist(x, y, e.body.x, e.body.y) <= r + e.body.r) damageEnemy(world, e, damage, x, y, 300);
  }
  const boss = k.ctx.boss();
  if (hitBoss && boss && boss.alive() && boss.overlaps(x, y, r)) boss.damage(damage);

  // v0.16.1 (A3): las monedas que alcanza la explosión también explotan, con el mismo daño (en cadena)
  const caught = k.coins.filter((c) => dist(x, y, c.x, c.y) <= r + GS.coin.hitRadius);
  if (caught.length === 0) return;
  k.coins = k.coins.filter((c) => !caught.includes(c));
  countCoinHits(k, caught.length);
  for (const c of caught) explode(k, c.x, c.y, damage, true);
}

/** La bala cargada llegó a algo: 1 o 2 explosiones. `bossAlreadyHit` = la bala ya dañó al jefe. */
export function detonate(k: GunslingerSim, b: SimPlayerBullet, bossAlreadyHit: boolean): void {
  explode(k, b.x, b.y, b.damage, !bossAlreadyHit);
  if (b.fullLevel >= 2) later(k, GS.fullShot.secondBlastDelayMs, { a: 'blast', x: b.x, y: b.y, damage: b.damage });
}

/**
 * v0.16.1 (A3): la bala cargada dio en una moneda. La moneda explota con el daño del Full shot por
 * su multiplicador (la carga 2 repite la explosión) y hace explotar las monedas que alcance.
 */
export function detonateCoin(k: GunslingerSim, c: SimCoin, b: SimPlayerBullet): void {
  const mult = coinMultiplier(c.ageMs, c.lifeMs);
  const damage = Math.round(b.damage * mult);
  k.coins = k.coins.filter((x) => x !== c);
  countCoinHits(k);
  fx(k, { k: 'floatText', x: c.x, y: c.y - 12, text: `×${mult.toFixed(2)}`, color: '#fb923c' });
  explode(k, c.x, c.y, damage, true);
  if (b.fullLevel >= 2) later(k, GS.fullShot.secondBlastDelayMs, { a: 'blast', x: c.x, y: c.y, damage });
}
