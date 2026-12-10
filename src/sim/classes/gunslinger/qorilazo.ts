import { isLassoTip, lassoConeHit, lassoPushSpeed } from '../../../rules/gunslinger';
import { destroyEnemyBulletsInCircle, pullEnemyTowards } from '../../enemySim';
import { fx, later } from './shared';
import { GS } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · Clic derecho: QORILAZO. Empuja según la vida del enemigo (los jefes no se mueven),
 * la punta además aturde y deshace las balas que toca. No hace daño.
 * v0.24.0: es un tajo en cono hacia adelante (150 px, 50° a cada lado) en vez de una cuerda recta;
 * la punta (el último 30 % del alcance) sigue aturdiendo.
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

  // Enemigos dentro del cono: empuje según su vida; la punta además aturde
  for (const e of world.enemies) {
    if (e.dead) continue;
    const along = lassoConeHit(e.body.x - p.x, e.body.y - p.y, e.body.r, angle);
    if (along === null) continue;
    const speed = lassoPushSpeed(e.maxHp);
    if (speed > 0) pullEnemyTowards(e, p.x, p.y, -speed);
    fx(k, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfbbf24, n: 4 });
    if (isLassoTip(along, len)) later(k, 170, { a: 'stun', enemyId: e.id, ms: GS.lasso.tipStunMs });
  }

  // Deshace las balas que toca en todo el cono (círculos de 18 px repartidos por el abanico)
  const boss = k.ctx.boss();
  const half = (GS.lasso.halfAngleDeg * Math.PI) / 180;
  let cut = 0;
  for (let d = 18; d <= len; d += 22) {
    const n = Math.max(1, Math.ceil((2 * half * d) / 30));
    for (let i = 0; i <= n; i++) {
      const a = angle - half + (2 * half * i) / n;
      const x = p.x + Math.cos(a) * d;
      const y = p.y + Math.sin(a) * d;
      cut += destroyEnemyBulletsInCircle(world, x, y, 18);
      if (boss) cut += boss.destroyBulletsInCircle(x, y, 18);
    }
  }
  if (cut > 0) {
    fx(k, { k: 'sfx', name: 'ricochet' });
    fx(k, { k: 'sparks', x: p.x + dirX * len * 0.6, y: p.y + dirY * len * 0.6, color: 0xfef3c7, n: 5 });
  }
}
