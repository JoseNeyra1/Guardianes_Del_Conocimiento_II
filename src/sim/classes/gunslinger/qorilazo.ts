import { isLassoTip, lassoPushSpeed } from '../../../rules/gunslinger';
import { destroyEnemyBulletsInCircle, pullEnemyTowards } from '../../enemySim';
import { fx, later } from './shared';
import { GS } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · Clic derecho: QORILAZO. Empuja según la vida del enemigo (los jefes no se mueven),
 * la punta además aturde y deshace las balas que toca. No hace daño.
 */

export function secondaryDown(k: GunslingerSim): void {
  if (k.lassoCooldownMs > 0 || k.deadEyeChanneling || k.fullCharging) return;
  const { world } = k.ctx;
  const p = k.ctx.player.body;
  const angle = k.ctx.aim();
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const len = GS.lasso.length;
  k.lassoCooldownMs = GS.lasso.cooldownMs;
  k.lassoMs = GS.lasso.activeMs;
  k.lassoAngle = angle;
  k.ctx.player.state.facingAngle = angle;
  fx(k, { k: 'playerSlash', angle });
  fx(k, { k: 'sfx', name: 'lasso' });

  // Enemigos tocados por la cuerda: empuje según su vida; la punta además aturde
  for (const e of world.enemies) {
    if (e.dead) continue;
    const rx = e.body.x - p.x;
    const ry = e.body.y - p.y;
    const along = rx * dirX + ry * dirY;
    const r = e.body.r;
    if (along < -r || along > len + r) continue;
    const perp = Math.abs(rx * dirY - ry * dirX);
    if (perp > GS.lasso.width / 2 + r) continue;
    const speed = lassoPushSpeed(e.maxHp);
    if (speed > 0) pullEnemyTowards(e, p.x, p.y, -speed);
    fx(k, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfbbf24, n: 4 });
    if (isLassoTip(along, len)) later(k, 170, { a: 'stun', enemyId: e.id, ms: GS.lasso.tipStunMs });
  }

  // Deshace las balas que toca a lo largo de la cuerda
  const boss = k.ctx.boss();
  let cut = 0;
  for (let d = 18; d <= len; d += 22) {
    const x = p.x + dirX * d;
    const y = p.y + dirY * d;
    cut += destroyEnemyBulletsInCircle(world, x, y, 18);
    if (boss) cut += boss.destroyBulletsInCircle(x, y, 18);
  }
  if (cut > 0) {
    fx(k, { k: 'sfx', name: 'ricochet' });
    fx(k, { k: 'sparks', x: p.x + dirX * len * 0.6, y: p.y + dirY * len * 0.6, color: 0xfef3c7, n: 5 });
  }
}
