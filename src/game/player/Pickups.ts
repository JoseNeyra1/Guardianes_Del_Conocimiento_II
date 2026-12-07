import { addGold } from '../../rules/economy';
import { addMana } from '../../rules/mana';
import { clearPickups, spawnPickup, type PickupKind, type SimFrame, type SimWorld } from '../../sim';
import { sfx } from '../soundFx';
import type { PlayerHost } from './types';

export type { PickupKind } from '../../sim';

/**
 * Oro y orbes de maná que sueltan los enemigos.
 * v0.11.2: viven en la simulación (\`sim/pickups.ts\`: dispersión, imán y recogida); aquí se
 * dibujan y, al recogerlos (evento), se suman a la run con su sonido.
 */
export class Pickups {
  private sprites = new Map<number, Phaser.GameObjects.Image>();
  private readonly seen = new Set<number>();

  constructor(
    private readonly host: PlayerHost,
    private readonly world: () => SimWorld,
    private readonly frame: SimFrame
  ) {}

  spawn(kind: PickupKind, amount: number, x: number, y: number): void {
    const p = spawnPickup(this.world(), kind, amount, x, y);
    const sprite = this.host.scene.add.image(x, y, kind === 'gold' ? 'pickup_gold' : 'pickup_mana').setDepth(6);
    this.sprites.set(p.id, sprite);
  }

  /** Lo recogió un jugador (evento \`pickupCollected\`). */
  collected(kind: PickupKind, amount: number): void {
    if (kind === 'gold') {
      addGold(this.host.run(), amount);
      sfx.coin();
    } else {
      addMana(this.host.run(), amount);
      sfx.pickup();
    }
  }

  /** Dibuja los recolectables (interpolados) y quita los que ya no están. */
  render(): void {
    const a = this.frame.alpha;
    const seen = this.seen;
    seen.clear();
    for (const p of this.world().pickups) {
      seen.add(p.id);
      this.sprites.get(p.id)?.setPosition(p.prevX + (p.x - p.prevX) * a, p.prevY + (p.y - p.prevY) * a);
    }
    if (seen.size === this.sprites.size) return;
    for (const [id, s] of this.sprites) {
      if (seen.has(id)) continue;
      s.destroy();
      this.sprites.delete(id);
    }
  }

  clear(): void {
    clearPickups(this.world());
    for (const s of this.sprites.values()) s.destroy();
    this.sprites.clear();
  }
}
