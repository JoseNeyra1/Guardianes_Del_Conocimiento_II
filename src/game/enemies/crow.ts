import type { EnemyDef } from './types';

/** Cuervo: aletea rápido y lila al apuntar; posado en el suelo al descansar. */
export const crowEnemy: EnemyDef = {
  kind: 'crow',
  textures: ['enemy_crow', 'enemy_crow_walk'],
  burstColor: 0x8b5cf6,
  look(e, animFrame, now, out) {
    if (e.pose === 'aim') {
      out.texture = this.textures[Math.floor(now / 60) % 2];
      out.tint = 0xc4b5fd;
    } else if (e.pose === 'rest') {
      out.texture = 'enemy_crow_rest';
      out.tint = null;
    } else {
      out.texture = this.textures[animFrame];
      out.tint = null;
    }
  }
};
