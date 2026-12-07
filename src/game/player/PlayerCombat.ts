import { playerGhost } from '../playerSprite';
import { sfx } from '../soundFx';
import type { PlayerHost } from './types';

/**
 * Efectos del dash. v0.12.5: el combo de espada vive en el kit de la simulación (`sim/player/playerKit.ts`)
 * y su arco lo dibuja la vista de efectos de clase (`swordArc`).
 * v0.11.2: los temporizadores del combo y del dash, y a qué enemigos alcanza el tajo, son de la
 * simulación; el dash lo empieza la simulación con el comando y aquí solo se dibuja la estela.
 */
export class PlayerCombat {
  constructor(private readonly host: PlayerHost) {}

  /** El dash empezó en la simulación (evento `playerDashed`): sonido, chispas y estela. */
  dashEffects(): void {
    const { host } = this;
    const scene = host.scene;
    const player = host.sprite;
    sfx.dash();
    host.sparks(player.x, player.y + 10, 0x38bdf8, 5);

    for (let i = 1; i <= 2; i++) {
      scene.time.delayedCall(i * 40, () => {
        const ghost = playerGhost(scene, player).setAlpha(0.55).setTintFill(0x38bdf8).setDepth(9);
        scene.tweens.add({
          targets: ghost,
          alpha: 0,
          duration: 180,
          onComplete: () => ghost.destroy()
        });
      });
    }
  }
}
