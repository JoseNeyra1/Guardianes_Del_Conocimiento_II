import { BALANCE } from '../../data/balanceConfig';
import { keepDistance, setVelocity } from './movement';
import type { EnemyBehavior } from './types';

/** Criaturilla a distancia: mantiene distancia, apunta (pose `aim`) y dispara 1 bala. */
export const rangedBehavior: EnemyBehavior = {
  kind: 'ranged',
  bodyRadius: 15,

  update(e, f) {
    e.attackCooldownMs -= f.dtMs;
    if (e.windupMs > 0) {
      e.windupMs -= f.dtMs;
      setVelocity(e, 0, 0);
      e.pose = 'aim';
      if (e.windupMs <= 0) {
        e.pose = 'walk';
        const a = Math.atan2(f.playerY - e.body.y, f.playerX - e.body.x);
        f.fire(e, a, { damage: BALANCE.enemies.ranged.bulletDamage });
        e.attackCooldownMs = 1650;
      }
    } else {
      keepDistance(e, f.bounds, f.dist, f.angleToPlayer, 165, 265, 105);
      if (e.attackCooldownMs <= 0 && f.dist < 460) {
        e.windupMs = 340;
      }
    }
  }
};
