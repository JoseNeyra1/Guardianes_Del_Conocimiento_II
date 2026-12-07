import { BALANCE } from '../../data/balanceConfig';
import { setVelocity } from './movement';
import type { EnemyBehavior } from './types';

/** Criaturilla cuerpo a cuerpo: persigue, se carga (pose `windup`) y embiste corto. */
export const meleeBehavior: EnemyBehavior = {
  kind: 'melee',
  bodyRadius: 15,

  update(e, f) {
    if (e.lungeActiveMs > 0) {
      e.lungeActiveMs -= f.dtMs;
      setVelocity(e, e.lungeDirX * 340, e.lungeDirY * 340);
      if (f.dist < 34) {
        f.strike(e, BALANCE.enemies.melee.contactDamage);
        e.lungeActiveMs = 0;
      }
    } else if (e.windupMs > 0) {
      e.windupMs -= f.dtMs;
      setVelocity(e, 0, 0);
      e.pose = 'windup';
      if (e.windupMs <= 0) {
        e.pose = 'walk';
        e.lungeDirX = Math.cos(f.angleToPlayer);
        e.lungeDirY = Math.sin(f.angleToPlayer);
        e.lungeActiveMs = 210;
        e.attackCooldownMs = 1150;
      }
    } else {
      e.attackCooldownMs -= f.dtMs;
      if (f.dist < 88 && e.attackCooldownMs <= 0) {
        e.windupMs = 280;
      } else {
        const chaseSpeed = 128;
        setVelocity(e, Math.cos(f.angleToPlayer) * chaseSpeed, Math.sin(f.angleToPlayer) * chaseSpeed);
      }
    }
  }
};
