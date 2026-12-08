import type Phaser from 'phaser';
import { CLASS_BY_ID } from '../../data/classCatalog';
import type { ClassKit } from '../../game/classes';
import { PlayerGearLayers, updatePlayerAnim } from '../../game/playerSprite';
import { getEquipped } from '../../rules/equipment';
import type { RunState } from '../../rules/runState';
import { STATUS_TAG } from '../../rules/status';
import type { SimPlayer } from '../../sim';

/**
 * v0.14.8: CÓMO SE VE EL JUGADOR LOCAL (antes dentro de `PlayScene.update`): gris si cayó,
 * parpadeo mientras es invulnerable, la animación hacia donde apunta y la espada y el escudo
 * que lleva puestos.
 */
export class PlayerLook {
  private readonly gear: PlayerGearLayers;
  /** v0.13.2: ¿está caído? (para cambiar su dibujo una sola vez) */
  private wasDowned = false;
  private wasImmune = false;

  constructor(
    scene: Phaser.Scene,
    private readonly sprite: Phaser.Physics.Arcade.Sprite
  ) {
    // Espada y escudo LPC: siguen la mano y el brazo del caballero en cada frame
    this.gear = new PlayerGearLayers(scene, sprite);
  }

  update(time: number, p: SimPlayer, moving: boolean, aim: number, run: RunState, kit: ClassKit): void {
    const sprite = this.sprite;
    // v0.13.2: caído (cooperativo) eres un fantasma gris que mira hasta la sala siguiente
    if (p.downed !== this.wasDowned) {
      this.wasDowned = p.downed;
      if (p.downed) sprite.setTint(0x64748b).setAlpha(0.35);
      else sprite.clearTint().setAlpha(1);
    }
    // Parpadeo mientras es invulnerable (tras un golpe o un bloqueo perfecto)
    const immune = !p.downed && p.state.status.has(STATUS_TAG.immune);
    if (immune) {
      sprite.setAlpha(Math.sin(time * 0.035) > 0 ? 1 : 0.45);
    } else if (this.wasImmune) {
      sprite.setAlpha(1);
      sprite.clearTint();
    }
    this.wasImmune = immune;

    // Orienta al caballero hacia el cursor (o hacia donde camina) y sincroniza espada y escudo
    updatePlayerAnim(sprite, aim, moving);
    const sword = getEquipped(run, 'sword');
    const shield = CLASS_BY_ID[run.classId].usesShield ? getEquipped(run, 'shield') : null;
    this.gear.update({
      sword: sword && kit.showsEquippedSword() ? sword.rarity : null,
      shield: shield ? shield.rarity : null
    });
  }
}
