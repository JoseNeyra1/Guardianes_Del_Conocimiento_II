import type { EnemyDef } from './types';

/** Criaturilla a distancia: rosa mientras apunta. */
export const rangedEnemy: EnemyDef = {
  kind: 'ranged',
  textures: ['enemy_ranged', 'enemy_ranged_walk'],
  burstColor: 0xc084fc,
  look(e, animFrame, _now, out) {
    out.texture = this.textures[animFrame];
    out.tint = e.pose === 'aim' ? 0xf0abfc : null;
  }
};
