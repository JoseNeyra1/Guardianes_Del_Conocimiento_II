import { clearPickups, collectPickup, type PickupKind, type SimFrame, type SimWorld } from '../../sim';
import { sfx } from '../soundFx';
import type { PlayerHost } from './types';

export type { PickupKind } from '../../sim';

/**
 * Oro y orbes de maná que sueltan los enemigos.
 * v0.11.2: viven en la simulación (\`sim/pickups.ts\`: dispersión, imán y recogida); aquí se
 * dibujan y, al recogerlos (evento), se suman a la run con su sonido.
 * v0.11.6: los crea la simulación (el botín de una baja); el dibujo aparece al verlos.
 */
export class Pickups {
  private sprites = new Map<number, Phaser.GameObjects.Image>();
  private readonly seen = new Set<number>();

  constructor(
    private readonly host: PlayerHost,
    private readonly world: () => SimWorld,
    private readonly frame: SimFrame
  ) {}

  /** Lo recogió un jugador (evento \`pickupCollected\`). */
  collected(kind: PickupKind, amount: number): void {
    collectPickup(this.host.run(), kind, amount);
    if (kind === 'gold') sfx.coin();
    else sfx.pickup();
  }

  /** Dibuja los recolectables (interpolados) y quita los que ya no están. */
  render(): void {
    const a = this.frame.alpha;
    const seen = this.seen;
    seen.clear();
    for (const p of this.world().pickups) {
      seen.add(p.id);
      let s = this.sprites.get(p.id);
      if (!s) {
        s = this.host.scene.add.image(p.x, p.y, p.kind === 'gold' ? 'pickup_gold' : 'pickup_mana').setDepth(6);
        this.sprites.set(p.id, s);
      }
      s.setPosition(p.prevX + (p.x - p.prevX) * a, p.prevY + (p.y - p.prevY) * a);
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
