import Phaser from 'phaser';
import { ARENA } from '../sim/boss/spheres';
import { BORDER_INSET, LANE_H, borderShown, laneY } from '../sim/boss/tejedora';
import type { SimBoss } from '../sim/boss/types';
import { GLYPH_TEXT } from './SpheresView';

/**
 * v0.27.1: dibujo de la Tejedora de Paracas: hilos, borde de la fase 4 y los
 * carriles con su cortina. El sprite y los anillos los dibuja `BossSystem`.
 */
const THREAD = 0xfbcfe8;
const CUT = 0xf43f5e;

export class TejedoraView {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private drawnVersion = -1;

  constructor(private readonly scene: Phaser.Scene) {
    this.floor = scene.add.graphics().setDepth(3);
    this.top = scene.add.graphics().setDepth(12);
  }

  destroy(): void {
    this.clearObjects();
    this.floor.destroy();
    this.top.destroy();
  }

  private clearObjects(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }

  render(b: SimBoss, now: number): void {
    this.floor.clear();
    this.top.clear();
    if (this.drawnVersion !== b.mgVersion) this.rebuild(b);
    this.drawThreads(b, now);
    if (borderShown(b)) this.drawBorder(b, now);
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    if (mg?.kind === 'MAREAS') {
      const g = this.floor;
      for (let i = 0; i < mg.waves[mg.wave].lanes.length; i++) {
        g.fillStyle(mg.waves[mg.wave].lanes[i].colorHex, 0.07).fillRect(ARENA.left, ARENA.top + i * LANE_H, ARENA.right - ARENA.left, LANE_H);
        if (i > 0) g.lineStyle(2, THREAD, 0.5).lineBetween(ARENA.left, ARENA.top + i * LANE_H, ARENA.right, ARENA.top + i * LANE_H);
      }
      this.drawCurtain(mg.stage === 'barre' ? mg.x : mg.dir === 1 ? ARENA.left : ARENA.right, mg.stage === 'barre' ? 1 : 0.35 + 0.25 * Math.sin(now * 0.015), now);
    }
  }

  private drawThreads(b: SimBoss, now: number): void {
    const g = this.floor;
    for (const t of b.webs) {
      const color = t.hurts ? CUT : THREAD;
      if (t.warnMs > 0) {
        g.lineStyle(2, color, 0.3 + 0.25 * Math.sin(now * 0.03)).lineBetween(t.x1, t.y1, t.x2, t.y2);
        continue;
      }
      const a = Math.min(1, t.lifeMs / 600);
      g.lineStyle(7, color, 0.22 * a).lineBetween(t.x1, t.y1, t.x2, t.y2);
      g.lineStyle(2, t.hurts ? 0xfecdd3 : 0xffffff, 0.95 * a).lineBetween(t.x1, t.y1, t.x2, t.y2);
      g.fillStyle(color, a).fillCircle(t.x1, t.y1, 4).fillCircle(t.x2, t.y2, 4);
    }
  }

  private drawBorder(b: SimBoss, now: number): void {
    const g = this.floor;
    const on = b.borderMs <= 0;
    const w = ARENA.right - ARENA.left;
    const h = ARENA.bottom - ARENA.top;
    const i = BORDER_INSET;
    g.fillStyle(CUT, on ? 0.26 : 0.1 + 0.08 * Math.sin(now * 0.03));
    g.fillRect(ARENA.left, ARENA.top, w, i).fillRect(ARENA.left, ARENA.bottom - i, w, i);
    g.fillRect(ARENA.left, ARENA.top + i, i, h - i * 2).fillRect(ARENA.right - i, ARENA.top + i, i, h - i * 2);
    g.lineStyle(2, 0xfecdd3, on ? 0.9 : 0.4).strokeRect(ARENA.left + i, ARENA.top + i, w - i * 2, h - i * 2);
    if (!on) return;
    g.lineStyle(1, 0xfecdd3, 0.6);
    for (let x = ARENA.left; x < ARENA.right - i; x += i) g.lineBetween(x, ARENA.top, x + i, ARENA.top + i).lineBetween(x, ARENA.bottom, x + i, ARENA.bottom - i);
    for (let y = ARENA.top; y < ARENA.bottom - i; y += i) g.lineBetween(ARENA.left, y, ARENA.left + i, y + i).lineBetween(ARENA.right, y, ARENA.right - i, y + i);
  }

  /** La cortina de hilos. Es igual en los 4 carriles: no delata cuál es el seguro. */
  private drawCurtain(x: number, alpha: number, now: number): void {
    const g = this.top;
    g.fillStyle(CUT, 0.16 * alpha).fillRect(x - 12, ARENA.top, 24, ARENA.bottom - ARENA.top);
    for (const off of [-8, 0, 8]) {
      g.lineStyle(2, off === 0 ? 0xffffff : THREAD, 0.9 * alpha).beginPath();
      g.moveTo(x + off, ARENA.top);
      for (let y = ARENA.top; y <= ARENA.bottom; y += 16) g.lineTo(x + off + Math.sin(y * 0.08 + now * 0.012 + off) * 4, y);
      g.strokePath();
    }
  }

  private label(x: number, y: number, text: string, color: string): Phaser.GameObjects.Text {
    const t = this.scene.add.text(x, y, text, { ...GLYPH_TEXT, color }).setOrigin(0.5).setDepth(13);
    this.objects.push(t);
    return t;
  }

  private rebuild(b: SimBoss): void {
    this.clearObjects();
    this.drawnVersion = b.mgVersion;
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    if (mg?.kind === 'MAREAS') {
      mg.waves[mg.wave].lanes.forEach((q, i) => {
        for (const x of [ARENA.left + 90, ARENA.cx, ARENA.right - 90]) this.label(x, laneY(i), `${q.symbol} ${q.shortName}`, q.color).setDepth(4).setAlpha(0.92);
      });
    }
  }
}
