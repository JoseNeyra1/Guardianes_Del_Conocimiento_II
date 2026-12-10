import { canFire, spendAmmo } from '../../../rules/gunslinger';
import { gainManaOnSwordHit } from '../../../rules/mana';
import { damageEnemy } from '../../enemySim';
import type { SimEnemy } from '../../enemies/types';
import { allocId } from '../../world';
import { dist } from '../types';
import { fx, isBlocked, muzzle, targetPos } from './shared';
import { detonate, fireLoadedFullShot } from './fullShot';
import { splitCoin } from './coinShot';
import { BULLET_STEP, GS, type BulletKind, type BulletTarget, type SimPlayerBullet } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · Clic / J: REVÓLVER de 6 balas (al vaciarse recarga solo) y el vuelo de todas las
 * balas del jugador (normales, cargadas, de abanico y mitades de moneda).
 */

export function primary(k: GunslingerSim, angle: number): void {
  const boss = k.ctx.boss();
  const p = k.ctx.player;
  // Sello 5/5 del Amaru: con la piedra en la mano, el clic la lanza
  if (boss && boss.carryingStone()) {
    boss.throwStone(p.body.x, p.body.y, angle);
    return;
  }
  if (k.fullCharging || k.deadEyeChanneling) return;
  if (!canFire(k.gun)) return;
  spendAmmo(k.gun, 1);
  // v0.24.1: con el Full shot cargado, este tiro sale como Full shot
  if (k.fullLoaded > 0) {
    fireLoadedFullShot(k, angle);
    return;
  }
  p.state.facingAngle = angle;
  fx(k, { k: 'playerSlash', angle });
  fx(k, { k: 'sfx', name: 'gunShot' });
  const m = muzzle(k, angle);
  fx(k, { k: 'muzzle', x: m.x, y: m.y, color: 0xfde68a });
  spawnBullet(k, p.body.x, p.body.y, angle, 'normal', k.ctx.swordDamage(), GS.bulletRange);
}

/**
 * Las balas del jugador salen de su centro (así aciertan a quemarropa) y se dibujan desde el
 * cañón: en el primer frame ya lo pasaron.
 */
export function spawnBullet(k: GunslingerSim,
  x: number,
  y: number,
  angle: number,
  kind: BulletKind,
  damage: number,
  range: number,
  opts: { fullLevel?: 0 | 1 | 2; target?: BulletTarget; speed?: number; bounces?: number; pierce?: number; seek?: boolean; halfOf?: 'normal' | 'fan' | 'full' } = {}
): void {
  k.bullets.push({
    id: allocId(k.ctx.world),
    x,
    y,
    dirX: Math.cos(angle),
    dirY: Math.sin(angle),
    speed: opts.speed ?? (kind === 'full' ? GS.bulletSpeed * 0.8 : GS.bulletSpeed),
    traveled: 0,
    range,
    damage,
    kind,
    fullLevel: opts.fullLevel ?? 0,
    target: opts.target ?? null,
    bounces: opts.bounces ?? 0,
    pierceLeft: opts.pierce ?? 0,
    pierced: [],
    seek: opts.seek ?? false,
    ...(opts.halfOf && opts.halfOf !== 'normal' ? { halfOf: opts.halfOf } : {})
  });
}

export function stepBullets(k: GunslingerSim, dt: number): void {
  if (k.bullets.length === 0) return;
  const { world } = k.ctx;
  const boss = k.ctx.boss();
  const bounds = world.room.bounds;
  const survivors: SimPlayerBullet[] = [];

  for (const b of k.bullets) {
    let alive = true;
    let remaining = (b.speed * dt) / 1000;
    // Las mitades de moneda giran hacia su objetivo (un enemigo, el jefe u otra moneda)
    if (b.kind === 'half' && b.target !== null) {
      const pos = targetPos(k, b.target);
      if (pos) {
        const a = Math.atan2(pos.y - b.y, pos.x - b.x);
        b.dirX = Math.cos(a);
        b.dirY = Math.sin(a);
      } else b.target = null;
    }
    // v0.16.1 (A6): la mitad que salta a otra moneda solo choca con esa moneda
    const toCoin = b.kind === 'half' && b.target !== null && typeof b.target === 'object' ? b.target.coin : null;
    while (alive && remaining > 0) {
      const step = Math.min(BULLET_STEP, remaining);
      remaining -= step;
      const prevX = b.x;
      const prevY = b.y;
      b.x += b.dirX * step;
      b.y += b.dirY * step;
      b.traveled += step;

      // Fin del alcance o choque con roca/muro (las mitades de moneda rebotan por encima de las rocas)
      const outside = b.x < bounds.minX || b.x > bounds.maxX || b.y < bounds.minY || b.y > bounds.maxY;
      const blocked = b.kind === 'half' && b.target !== null ? false : isBlocked(k, b.x, b.y);
      // v0.16.0: las balas del Fanning rebotan mientras les queden rebotes (sin pasar su alcance)
      if ((outside || blocked) && b.bounces > 0 && b.traveled < b.range) {
        bounceOffTerrain(k, b, prevX, prevY);
        if (b.seek) seekAfterBounce(k, b);
        continue;
      }
      if (b.traveled >= b.range || outside || blocked) {
        if (explodes(b)) detonate(k, b, false);
        else if (outside || b.traveled < b.range) fx(k, { k: 'sparks', x: b.x, y: b.y, color: 0x9ca3af, n: 3 });
        alive = false;
        break;
      }

      // v0.16.1 (A6): salto de moneda en moneda. Al llegar la parte con ×chainMult; en el camino
      // atraviesa enemigos y mecanismos (las monedas van antes que los enemigos)
      if (toCoin !== null) {
        const next = k.coins.find((c) => c.id === toCoin);
        if (next && dist(b.x, b.y, next.x, next.y) <= GS.coin.hitRadius) {
          splitCoin(k, next, b, true);
          alive = false;
          break;
        }
        continue;
      }

      // Monedas en el aire (las mitades solo saltan a la moneda que buscan)
      if (b.kind !== 'half') {
        const coin = k.coins.find((c) => dist(b.x, b.y, c.x, c.y) <= GS.coin.hitRadius);
        if (coin) {
          // v0.24.2: toda bala parte la moneda (una sola vez) y las mitades heredan su tipo; el Full
          // shot ya no la hace explotar en el acto: sus mitades se incrustan y explotan
          splitCoin(k, coin, b);
          // v0.16.0: la bala del Fanning solo parte la moneda: rebota en ella y sigue (no gasta rebote)
          if (b.kind === 'fan') {
            reflectOffPoint(b, coin.x, coin.y);
            continue;
          }
          alive = false;
          break;
        }
      }

      // Enemigos
      let hitEnemy: SimEnemy | null = null;
      for (const e of world.enemies) {
        if (e.dead || b.pierced.includes(e.id)) continue;
        const r = e.body.r + GS.bulletRadius;
        if (Math.abs(e.body.x - b.x) > r || Math.abs(e.body.y - b.y) > r) continue;
        if (dist(b.x, b.y, e.body.x, e.body.y) <= r) {
          hitEnemy = e;
          break;
        }
      }
      if (hitEnemy) {
        // v0.20.0 Tier III: el Full shot perforante explota en el enemigo y sigue volando
        if (b.kind === 'full' && b.pierceLeft > 0) {
          b.pierceLeft -= 1;
          b.pierced.push(hitEnemy.id);
          detonate(k, b, false);
          continue;
        }
        if (explodes(b)) detonate(k, b, false, hitEnemy.id);
        else {
          fx(k, { k: 'sparks', x: b.x, y: b.y, color: b.kind === 'half' ? 0xfacc15 : 0xfef08a, n: 4 });
          damageEnemy(world, hitEnemy, b.damage, b.x - b.dirX * 30, b.y - b.dirY * 30, 150);
          if (b.kind === 'normal' || (b.kind === 'half' && (b.halfOf ?? 'normal') === 'normal')) gainManaOnSwordHit(k.ctx.run());
        }
        alive = false;
        break;
      }

      // Jefe, orbes, tótems y sellos
      if (boss) {
        const res = boss.projectile(b.x, b.y, GS.bulletRadius, b.damage);
        if (res.hit) {
          if (res.damaged && (b.kind === 'normal' || b.kind === 'half')) gainManaOnSwordHit(k.ctx.run());
          fx(k, { k: 'sparks', x: b.x, y: b.y, color: 0xfef08a, n: 4 });
          if (explodes(b)) detonate(k, b, true);
          alive = false;
          break;
        }
      }

      // Mecanismos de las salas de acertijo
      if (k.ctx.puzzleHit(b.x, b.y, 4)) {
        fx(k, { k: 'sparks', x: b.x, y: b.y, color: 0xfef08a, n: 4 });
        alive = false;
        break;
      }
    }
    if (alive) survivors.push(b);
  }
  k.bullets = survivors;
}

/** v0.24.2: el Full shot y las mitades que heredaron el Full shot se incrustan y explotan. */
function explodes(b: SimPlayerBullet): boolean {
  return b.kind === 'full' || (b.kind === 'half' && b.halfOf === 'full');
}

/**
 * v0.16.0: rebote en un muro, una roca o el borde de la sala. Invierte el eje con el que chocó
 * (los dos si entró de esquina) y vuelve al punto de antes, que estaba libre.
 */
function bounceOffTerrain(k: GunslingerSim, b: SimPlayerBullet, prevX: number, prevY: number): void {
  const bounds = k.ctx.world.room.bounds;
  const solid = (x: number, y: number): boolean =>
    x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY || isBlocked(k, x, y);
  let flipX = solid(b.x, prevY);
  let flipY = solid(prevX, b.y);
  if (!flipX && !flipY) flipX = flipY = true;
  if (flipX) b.dirX = -b.dirX;
  if (flipY) b.dirY = -b.dirY;
  b.x = prevX;
  b.y = prevY;
  b.bounces -= 1;
  fx(k, { k: 'sparks', x: b.x, y: b.y, color: 0xfde68a, n: 3 });
}

/**
 * v0.20.0 Fanning Tier III (rebote cazador): tras rebotar, la bala gira hacia el enemigo más cercano
 * que esté dentro de un cono alrededor de su nueva dirección.
 */
function seekAfterBounce(k: GunslingerSim, b: SimPlayerBullet): void {
  const minCos = Math.cos((GS.fanning.tier3SeekHalfAngleDeg * Math.PI) / 180);
  let best: SimEnemy | null = null;
  let bestD = GS.fanning.tier3SeekRange;
  for (const e of k.ctx.world.enemies) {
    if (e.dead) continue;
    const dx = e.body.x - b.x;
    const dy = e.body.y - b.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6 || d > bestD) continue;
    if ((dx * b.dirX + dy * b.dirY) / d < minCos) continue;
    best = e;
    bestD = d;
  }
  if (!best) return;
  b.dirX = (best.body.x - b.x) / bestD;
  b.dirY = (best.body.y - b.y) / bestD;
  fx(k, { k: 'sparks', x: b.x, y: b.y, color: 0x67e8f9, n: 3 });
}

/** v0.16.0: rebote en una moneda: refleja la dirección con la normal que sale del centro de la moneda. */
function reflectOffPoint(b: SimPlayerBullet, cx: number, cy: number): void {
  const len = Math.hypot(b.x - cx, b.y - cy);
  if (len < 1e-6) {
    b.dirX = -b.dirX;
    b.dirY = -b.dirY;
    return;
  }
  const nx = (b.x - cx) / len;
  const ny = (b.y - cy) / len;
  const dot = b.dirX * nx + b.dirY * ny;
  // Ya se aleja de la moneda: sigue igual
  if (dot >= 0) return;
  b.dirX -= 2 * dot * nx;
  b.dirY -= 2 * dot * ny;
}
