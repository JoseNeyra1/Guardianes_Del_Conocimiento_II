import { BALANCE } from '../../data/balanceConfig';
import type { EnemyDef } from './types';

/** Criaturilla cuerpo a cuerpo: persigue, se carga (tinte rojo) y embiste corto. */
export const meleeEnemy: EnemyDef = {
  kind: 'melee',
  textures: ['enemy_melee', 'enemy_melee_walk'],
  burstColor: 0xf87171,
  bodyRadius: 15,

  update(e, f) {
    const { body } = f;
    e.sprite.setTexture(this.textures[f.animFrame]);
    if (e.lungeActiveMs > 0) {
      e.lungeActiveMs -= f.deltaMs;
      body.setVelocity(e.lungeDirX * 340, e.lungeDirY * 340);
      if (f.dist < 34) {
        f.onStrikePlayer(BALANCE.enemies.melee.contactDamage, e.sprite.x, e.sprite.y);
        e.lungeActiveMs = 0;
      }
    } else if (e.windupMs > 0) {
      e.windupMs -= f.deltaMs;
      body.setVelocity(0, 0);
      e.sprite.setTint(0xfca5a5);
      if (e.windupMs <= 0) {
        e.sprite.clearTint();
        e.lungeDirX = Math.cos(f.angleToPlayer);
        e.lungeDirY = Math.sin(f.angleToPlayer);
        e.lungeActiveMs = 210;
        e.attackCooldownMs = 1150;
      }
    } else {
      e.attackCooldownMs -= f.deltaMs;
      if (f.dist < 88 && e.attackCooldownMs <= 0) {
        e.windupMs = 280;
      } else {
        const chaseSpeed = 128;
        body.setVelocity(Math.cos(f.angleToPlayer) * chaseSpeed, Math.sin(f.angleToPlayer) * chaseSpeed);
      }
    }
  }
};
