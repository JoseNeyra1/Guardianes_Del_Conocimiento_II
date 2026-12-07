import Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { SimEvent } from '../../sim/events';
import { gameEvents } from '../gameEvents';
import { sfx } from '../soundFx';
import type { PlayerHost } from './types';

/**
 * Poción [1] y bomba [2].
 * v0.12.1: la partida decide (acciones `potion` y `bomb`, y las bombas con su mecha en
 * `sim/bombs.ts`); aquí se dibujan las bombas, la explosión y los avisos.
 */
export class PlayerConsumables {
  private sprites = new Map<number, Phaser.GameObjects.Image>();
  private readonly seen = new Set<number>();

  constructor(private readonly host: PlayerHost) {}

  /** v0.12.5: la partida usó (o no) la poción o la bomba (evento `consumableUsed`). */
  onUsed(ev: Extract<SimEvent, { type: 'consumableUsed' }>): void {
    const { host } = this;
    if (ev.kind === 'potion') {
      if (!ev.ok) {
        if (ev.reason === 'HP_FULL') host.toast('🧪 Ya tienes la vida completa.');
        else host.toast('🧪 No te quedan pociones (cómpralas en la Tienda del campamento).');
        return;
      }
      host.sparks(host.sprite.x, host.sprite.y, 0x4ade80, 10);
      gameEvents.emit('consumable-used', { by: host.playerId, kind: 'potion' });
      host.toast(`🧪 +${BALANCE.economy.potionHeal} de vida.`);
      return;
    }
    if (!ev.ok) {
      if (ev.reason === 'NONE_LEFT') host.toast('💣 No te quedan bombas (cómpralas en la Tienda del campamento).');
      return;
    }
    gameEvents.emit('consumable-used', { by: host.playerId, kind: 'bomb' });
  }

  /** Dibuja las bombas de la simulación (aparecen al verlas y se van al explotar). */
  update(): void {
    const scene = this.host.scene;
    const seen = this.seen;
    seen.clear();
    for (const b of this.host.simWorld().bombs) {
      seen.add(b.id);
      if (this.sprites.has(b.id)) continue;
      const sprite = scene.add.image(b.x, b.y, 'item_bomb').setDepth(7);
      scene.tweens.add({ targets: sprite, scale: 1.25, yoyo: true, repeat: -1, duration: 180 });
      this.sprites.set(b.id, sprite);
    }
    if (seen.size === this.sprites.size) return;
    for (const [id, s] of this.sprites) {
      if (seen.has(id)) continue;
      this.host.scene.tweens.killTweensOf(s);
      s.destroy();
      this.sprites.delete(id);
    }
  }

  /** Al cambiar de sala las bombas sin explotar desaparecen (la partida ya las quitó). */
  clear(): void {
    for (const s of this.sprites.values()) {
      this.host.scene.tweens.killTweensOf(s);
      s.destroy();
    }
    this.sprites.clear();
  }

  /** Efectos de la explosión (el daño, las balas y los muros los resolvió la simulación). */
  explosionFx(x: number, y: number, r: number): void {
    const { host } = this;
    const scene = host.scene;
    sfx.explosion();
    scene.cameras.main.shake(260, 0.016);
    const ring = scene.add.circle(x, y, r * 0.4, 0xf97316, 0.65).setDepth(13);
    scene.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 320, onComplete: () => ring.destroy() });
    host.sparks(x, y, 0xfb923c, 14);
  }
}
