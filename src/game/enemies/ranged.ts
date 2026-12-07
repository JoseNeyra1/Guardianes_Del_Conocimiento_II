import { BALANCE } from '../../data/balanceConfig';
import { keepDistance } from './movement';
import type { EnemyDef } from './types';

/** Criaturilla a distancia: mantiene distancia, apunta (tinte rosa) y dispara 1 bala. */
export const rangedEnemy: EnemyDef = {
  kind: 'ranged',
  textures: ['enemy_ranged', 'enemy_ranged_walk'],
  burstColor: 0xc084fc,
  bodyRadius: 15,

  update(e, f) {
    const { body } = f;
    e.sprite.setTexture(this.textures[f.animFrame]);
    e.attackCooldownMs -= f.deltaMs;
    if (e.windupMs > 0) {
      e.windupMs -= f.deltaMs;
      body.setVelocity(0, 0);
      e.sprite.setTint(0xf0abfc);
      if (e.windupMs <= 0) {
        e.sprite.clearTint();
        const a = Math.atan2(f.playerY - e.sprite.y, f.playerX - e.sprite.x);
        f.fireProjectile(e.sprite.x, e.sprite.y, a, { damage: BALANCE.enemies.ranged.bulletDamage });
        e.attackCooldownMs = 1650;
      }
    } else {
      keepDistance(e, body, f.dist, f.angleToPlayer, 165, 265, 105);
      if (e.attackCooldownMs <= 0 && f.dist < 460) {
        e.windupMs = 340;
      }
    }
  }
};
