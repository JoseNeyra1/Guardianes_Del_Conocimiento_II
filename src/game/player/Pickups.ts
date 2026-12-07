import Phaser from 'phaser';
import { addGold } from '../../rules/economy';
import { addMana } from '../../rules/mana';
import { sfx } from '../soundFx';
import type { PlayerHost } from './types';

export type PickupKind = 'gold' | 'mana';

interface Pickup {
  sprite: Phaser.GameObjects.Image;
  kind: PickupKind;
  amount: number;
}

/** Oro y orbes de maná que sueltan los enemigos; vuelan hacia el jugador cuando está cerca. */
export class Pickups {
  private list: Pickup[] = [];

  constructor(private readonly host: PlayerHost) {}

  spawn(kind: PickupKind, amount: number, x: number, y: number): void {
    const scene = this.host.scene;
    const sprite = scene.add.image(x, y, kind === 'gold' ? 'pickup_gold' : 'pickup_mana').setDepth(6);
    scene.tweens.add({
      targets: sprite,
      x: x + Phaser.Math.Between(-24, 24),
      y: y + Phaser.Math.Between(-24, 24),
      duration: 260,
      ease: 'Cubic.Out'
    });
    this.list.push({ sprite, kind, amount });
  }

  update(delta: number): void {
    const player = this.host.sprite;
    for (const p of [...this.list]) {
      const d = Phaser.Math.Distance.Between(player.x, player.y, p.sprite.x, p.sprite.y);
      if (d < 130) {
        const a = Phaser.Math.Angle.Between(p.sprite.x, p.sprite.y, player.x, player.y);
        const speed = (420 * delta) / 1000;
        p.sprite.x += Math.cos(a) * speed;
        p.sprite.y += Math.sin(a) * speed;
      }
      if (d < 24) {
        if (p.kind === 'gold') {
          addGold(this.host.run(), p.amount);
          sfx.coin();
        } else {
          addMana(this.host.run(), p.amount);
          sfx.pickup();
        }
        p.sprite.destroy();
        this.list = this.list.filter((x) => x !== p);
      }
    }
  }

  clear(): void {
    for (const p of this.list) p.sprite.destroy();
    this.list = [];
  }
}
