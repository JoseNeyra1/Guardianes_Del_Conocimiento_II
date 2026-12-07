import Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { PlayerState } from './PlayerState';
import type { PlayerHost } from './types';

/** Escudo (clic derecho mantenido): arco que bloquea daño; los primeros ms dan bloqueo perfecto. */
export class PlayerShield {
  private readonly gfx: Phaser.GameObjects.Graphics;

  constructor(
    private readonly host: PlayerHost,
    private readonly state: PlayerState,
    /** v0.11.3: reloj de la simulación (la ventana del bloqueo perfecto se mide con él). */
    private readonly now: () => number
  ) {
    this.gfx = host.scene.add.graphics().setDepth(12);
  }

  get held(): boolean {
    return this.state.shieldHeld;
  }

  raise(): void {
    if (!this.host.stats().shield || this.state.shieldHeld) return;
    if (this.host.skills().isLockingMovement()) return;
    this.state.shieldHeld = true;
    this.state.shieldRaisedAt = this.now();
  }

  lower(): void {
    this.state.shieldHeld = false;
    this.gfx.clear();
  }

  private isPerfect(): boolean {
    return this.now() - this.state.shieldRaisedAt <= BALANCE.shield.perfectWindowMs;
  }

  draw(): void {
    this.gfx.clear();
    const shield = this.host.stats().shield;
    if (!this.state.shieldHeld || !shield) return;
    const { x, y } = this.host.sprite;
    const a = this.host.aimAngle();
    const half = Phaser.Math.DegToRad(shield.arcDeg / 2);
    const perfect = this.isPerfect();
    this.gfx.lineStyle(perfect ? 7 : 5, perfect ? 0xfde047 : 0x93c5fd, 0.9);
    this.gfx.beginPath();
    this.gfx.arc(x, y, 34, a - half, a + half, false);
    this.gfx.strokePath();
    this.gfx.fillStyle(0x60a5fa, 0.12);
    this.gfx.slice(x, y, 34, a - half, a + half, false);
    this.gfx.fillPath();
  }

  /** % de daño bloqueado según el origen del golpe (0 si está fuera del arco). */
  blockFor(srcX?: number, srcY?: number): { pct: number; perfect: boolean } {
    const shield = this.host.stats().shield;
    if (!this.state.shieldHeld || !shield || srcX === undefined || srcY === undefined) {
      return { pct: 0, perfect: false };
    }
    const { x, y } = this.host.sprite;
    const toSrc = Phaser.Math.Angle.Between(x, y, srcX, srcY);
    const diff = Math.abs(Phaser.Math.Angle.Wrap(toSrc - this.host.aimAngle()));
    if (diff > Phaser.Math.DegToRad(shield.arcDeg / 2)) return { pct: 0, perfect: false };
    const perfect = this.isPerfect();
    return { pct: perfect ? 100 : shield.blockPct, perfect };
  }
}
