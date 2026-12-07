import type { EnemyDef } from './types';

/** Criaturilla cuerpo a cuerpo: rojiza mientras se carga. */
export const meleeEnemy: EnemyDef = {
  kind: 'melee',
  textures: ['enemy_melee', 'enemy_melee_walk'],
  burstColor: 0xf87171,
  look(e, animFrame, _now, out) {
    out.texture = this.textures[animFrame];
    out.tint = e.pose === 'windup' ? 0xfca5a5 : null;
  }
};
