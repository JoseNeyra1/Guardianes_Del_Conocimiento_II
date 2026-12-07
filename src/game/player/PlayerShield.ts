import Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { PlayerState } from './PlayerState';
import type { PlayerHost } from './types';

/**
 * Escudo (clic derecho mantenido): arco que bloquea daño; los primeros ms dan bloqueo perfecto.
 * v0.12.5: levantarlo, bajarlo y cuánto bloquea lo decide el kit de la simulación
 * (`sim/player/playerKit.ts`); aquí solo se dibuja el arco.
 */
export class PlayerShield {
  private readonly gfx: Phaser.GameObjects.Graphics;

  constructor(
    private readonly host: PlayerHost,
    private readonly state: PlayerState,
    /** Reloj de la simulación (la ventana del bloqueo perfecto se mide con él). */
    private readonly now: () => number
  ) {
    this.gfx = host.scene.add.graphics().setDepth(12);
  }

  get held(): boolean {
    return this.state.shieldHeld;
  }

  clear(): void {
    this.gfx.clear();
  }

  draw(): void {
    this.gfx.clear();
    const shield = this.host.stats().shield;
    if (!this.state.shieldHeld || !shield) return;
    const { x, y } = this.host.sprite;
    const a = this.host.aimAngle();
    const half = Phaser.Math.DegToRad(shield.arcDeg / 2);
    const perfect = this.now() - this.state.shieldRaisedAt <= BALANCE.shield.perfectWindowMs;
    this.gfx.lineStyle(perfect ? 7 : 5, perfect ? 0xfde047 : 0x93c5fd, 0.9);
    this.gfx.beginPath();
    this.gfx.arc(x, y, 34, a - half, a + half, false);
    this.gfx.strokePath();
    this.gfx.fillStyle(0x60a5fa, 0.12);
    this.gfx.slice(x, y, 34, a - half, a + half, false);
    this.gfx.fillPath();
  }
}
