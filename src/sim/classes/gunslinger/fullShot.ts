import { spendAmmo } from '../../../rules/gunslinger';
import { hasMana, trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy } from '../../enemySim';
import { dist } from '../types';
import { castDone, failMana, fx, later, muzzle, preCheck } from './shared';
import { spawnBullet } from './revolver';
import { GS, type SimPlayerBullet } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · Q FULL SHOT (v0.24.1, imbuidor). Tocar Q carga la bala con maná (1 explosión) y
 * mantenerla `durationMs` la carga dos veces (2 explosiones). No dispara: el próximo tiro del
 * revólver sale como Full shot (`fireLoadedFullShot`), se incrusta en lo que toca y explota a los
 * 0,2 s con empuje reducido. Gasta 1 bala; Q espera 1 s después del tiro.
 * v0.24.2: si da en una moneda, la parte y las mitades salen como Full shot (se incrustan y
 * explotan con el multiplicador de la moneda). Toda explosión hace explotar las monedas que alcanza.
 * v0.24.3 Tier III (sobrecarga): con la carga completa quedan 3 balas cargadas (×2); un Fanning
 * las gasta todas y sus balas dejan marcas que explotan (`useChargesOnFanning`).
 */

export function startFullShot(k: GunslingerSim): void {
  if (!preCheck(k, 'fullshot')) return;
  // Ya hay una bala cargada: se usa disparando
  if (k.fullLoaded > 0) return;
  const st = computeSkillStats(k.ctx.run(), 'fullshot');
  if (!hasMana(k.ctx.run(), st.manaCost)) return failMana(k, 'fullshot');
  k.fullCharging = true;
  k.fullChargeMs = 0;
  k.fullLevelShown = 1;
}

/** Al soltar Q: la bala queda cargada (1 explosión con un toque, 2 si se mantuvo hasta el final). */
export function releaseFullShot(k: GunslingerSim): void {
  k.fullCharging = false;
  const st = computeSkillStats(k.ctx.run(), 'fullshot');
  const level: 1 | 2 = k.fullChargeMs >= st.durationMs ? 2 : 1;
  if (!trySpendMana(k.ctx.run(), st.manaCost)) return failMana(k, 'fullshot');
  k.fullLoaded = level;
  k.fullCharges = level === 2 && st.hasTier3 ? GS.fullShot.tier3Charges : 1;
  const p = k.ctx.player.body;
  fx(k, { k: 'sfx', name: 'skillCharge' });
  fx(k, { k: 'sparks', x: p.x, y: p.y, color: level === 2 ? 0xfde047 : 0xfb923c, n: 6 });
  fx(k, { k: 'floatText', x: p.x, y: p.y - 40, text: level === 2 ? (k.fullCharges > 1 ? `Full ×2 · ${k.fullCharges} balas` : 'Full ×2') : 'Full', color: '#fb923c' });
}

/** v0.24.1: el próximo disparo con la bala cargada (lo llama el revólver; ya gastó la bala). */
export function fireLoadedFullShot(k: GunslingerSim, angle: number): void {
  const st = computeSkillStats(k.ctx.run(), 'fullshot');
  const level = k.fullLoaded;
  k.fullCharges = Math.max(0, k.fullCharges - 1);
  if (k.fullCharges === 0) k.fullLoaded = 0;
  const p = k.ctx.player;
  p.state.facingAngle = angle;
  fx(k, { k: 'playerSlash', angle });
  fx(k, { k: 'sfx', name: 'gunShot' });
  fx(k, { k: 'sfx', name: 'skillCast' });
  const m = muzzle(k, angle);
  fx(k, { k: 'muzzle', x: m.x, y: m.y, color: 0xfb923c });
  fx(k, { k: 'shake', ms: 90, intensity: 0.004 });
  spawnBullet(k, p.body.x, p.body.y, angle, 'full', st.damage, st.range, { fullLevel: level });
  // Q espera 1 s después de la última bala cargada
  if (k.fullLoaded === 0) castDone(k, 'fullshot', level);
}

/**
 * v0.24.3 Tier III: el Fanning gasta todas las balas cargadas que quedan. Devuelve el daño de la
 * marca que dejarán sus balas (0 si no había cargas del Tier III).
 */
export function useChargesOnFanning(k: GunslingerSim): number {
  // Solo las balas de la sobrecarga (carga completa con Tier III); una carga simple sigue esperando al revólver
  if (k.fullLoaded !== 2) return 0;
  const st = computeSkillStats(k.ctx.run(), 'fullshot');
  if (!st.hasTier3) return 0;
  k.fullLoaded = 0;
  k.fullCharges = 0;
  castDone(k, 'fullshot', 1);
  return st.damage;
}

/** v0.24.3: la marca de una bala del Fanning cargada: se incrusta en el enemigo y explota 1 vez. */
export function markEnemy(k: GunslingerSim, b: SimPlayerBullet, enemyId: number | null): void {
  if (!b.markDamage) return;
  fx(k, { k: 'sparks', x: b.x, y: b.y, color: 0xfb923c, n: 4 });
  later(k, GS.fullShot.embedMs, { a: 'stuck', enemyId, x: b.x, y: b.y, damage: b.markDamage, level: 1, hitBoss: enemyId === null });
}

export function explode(k: GunslingerSim, x: number, y: number, damage: number, hitBoss: boolean): void {
  const kb = GS.fullShot.knockback;
  const r = GS.fullShot.radius;
  fx(k, { k: 'ring', x, y, radius: r * 0.35, color: 0xfb923c, alpha: 0.55, scale: 2.9, ms: 260 });
  fx(k, { k: 'sparks', x, y, color: 0xf97316, n: 10 });
  fx(k, { k: 'sfx', name: 'explosion' });
  fx(k, { k: 'shake', ms: 120, intensity: 0.006 });
  const { world } = k.ctx;
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (dist(x, y, e.body.x, e.body.y) <= r + e.body.r) damageEnemy(world, e, damage, x, y, kb);
  }
  const boss = k.ctx.boss();
  if (hitBoss && boss && boss.alive() && boss.overlaps(x, y, r)) boss.damage(damage);

  // v0.16.1 (A3): las monedas que alcanza la explosión también explotan, con el mismo daño (en cadena)
  const caught = k.coins.filter((c) => dist(x, y, c.x, c.y) <= r + GS.coin.hitRadius);
  if (caught.length === 0) return;
  k.coins = k.coins.filter((c) => !caught.includes(c));
  for (const c of caught) explode(k, c.x, c.y, damage, true);
}

/**
 * La bala cargada llegó a algo. v0.24.1: se incrusta (en el enemigo `enemyId`, si dio en uno) y
 * explota a los `embedMs`: 1 o 2 veces. `bossAlreadyHit` = la bala ya dañó al jefe.
 */
export function detonate(k: GunslingerSim, b: SimPlayerBullet, bossAlreadyHit: boolean, enemyId: number | null = null): void {
  fx(k, { k: 'sparks', x: b.x, y: b.y, color: 0xfb923c, n: 4 });
  later(k, GS.fullShot.embedMs, { a: 'stuck', enemyId, x: b.x, y: b.y, damage: b.damage, level: b.fullLevel, hitBoss: !bossAlreadyHit });
}

