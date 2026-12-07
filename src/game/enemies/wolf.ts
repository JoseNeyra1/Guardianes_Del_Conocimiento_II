import type { EnemyDef } from './types';

/** Lobo: parpadea en rojo al telegrafiar y queda gris al recuperarse (ventana de castigo). */
export const wolfEnemy: EnemyDef = {
  kind: 'wolf',
  textures: ['enemy_wolf', 'enemy_wolf_walk'],
  burstColor: 0xa8a29e,
  look(e, animFrame, now, out) {
    switch (e.pose) {
      case 'telegraph':
        out.texture = this.textures[0];
        out.tint = Math.floor(now / 70) % 2 === 0 ? 0xef4444 : 0xffffff;
        break;
      case 'recover':
        out.texture = this.textures[0];
        out.tint = 0x9ca3af;
        break;
      default:
        out.texture = this.textures[animFrame];
        out.tint = null;
    }
  }
};
