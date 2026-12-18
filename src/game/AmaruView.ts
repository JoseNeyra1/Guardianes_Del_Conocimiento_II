import Phaser from 'phaser';
import { ROCK_FALL_MS } from '../rules/amaruRules';
import {
  ALTAR_R,
  CORE_R,
  HOLE_R,
  PAQARINAS,
  PART_R,
  ROCK_R,
  STONE_R,
  isTargetPart
} from '../sim/boss/amaru';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../sim/room/layout';
import type { SimBoss } from '../sim/boss/types';
import { GLYPH_TEXT } from './SpheresView';

/**
 * v0.27.4: dibujo del Amaru de Piedra: segmentos y cola (la cabeza es el sprite de `BossSystem`),
 * las 6 Paqarinas, el barro, la embestida telegrafiada y los objetos de sus 3 minijuegos.
 */
const WATER = 0x38bdf8;
const LIME = 0xa3e635;

interface Label {
  text: Phaser.GameObjects.Text | Phaser.GameObjects.Image;
  at: () => { x: number; y: number; show: boolean };
}

export class AmaruView {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private readonly parts: Phaser.GameObjects.Image[] = [];
  private labels: Label[] = [];
  private builtFor = '';

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly head: Phaser.GameObjects.Image
  ) {
    this.floor = scene.add.graphics().setDepth(3);
    this.top = scene.add.graphics().setDepth(11);
    for (let i = 1; i < PART_R.length; i++) this.parts.push(scene.add.image(0, 0, i === 4 ? 'amaru_tail' : 'amaru_seg').setDepth(9));
  }

  destroy(): void {
    this.clearLabels();
    for (const p of this.parts) p.destroy();
    this.floor.destroy();
    this.top.destroy();
  }

  private clearLabels(): void {
    for (const l of this.labels) l.text.destroy();
    this.labels = [];
  }

  private label(text: string, color: string, at: Label['at']): void {
    this.labels.push({ text: this.scene.add.text(0, 0, text, { ...GLYPH_TEXT, color }).setOrigin(0.5).setDepth(13), at });
  }

  render(b: SimBoss, now: number): void {
    const f = this.floor;
    const t = this.top;
    f.clear();
    t.clear();
    // v0.27.5: ya es el Kuntur (lo dibuja KunturView)
    if (b.form === 2) {
      if (this.builtFor !== 'kuntur') {
        this.clearLabels();
        for (const p of this.parts) p.setVisible(false);
        this.builtFor = 'kuntur';
      }
      return;
    }
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    const key = mg ? `${mg.kind}#${b.mgVersion}` : '';
    if (key !== this.builtFor) this.rebuild(b);

    this.drawHoles(b, now);
    for (const m of b.mud) {
      const a = Math.min(1, m.ms / 800);
      f.fillStyle(0x78350f, 0.55 * a).fillEllipse(m.x, m.y, m.r * 2.1, m.r * 1.6);
      f.fillStyle(0x92400e, 0.4 * a).fillEllipse(m.x - 6, m.y - 4, m.r * 1.1, m.r * 0.7);
    }
    if (b.mark) {
      // Embestida telegrafiada desde la Paqarina
      t.lineStyle(10, 0xef4444, 0.25 + 0.2 * Math.sin(now * 0.03)).lineBetween(b.mark.x, b.mark.y, b.mark.x + b.dashDirX * 700, b.mark.y + b.dashDirY * 700);
    }
    this.drawBody(b, now);
    if (mg?.kind === 'DERRUMBE') {
      for (const r of mg.rocks) {
        if (r.spent) continue;
        if (r.state === 'cae') {
          const k = 1 - Math.max(0, r.fallMs) / ROCK_FALL_MS;
          f.fillStyle(0x000000, 0.25 + 0.3 * k).fillEllipse(r.x, r.y + 4, (ROCK_R + 10) * 2 * (0.4 + 0.6 * k), (ROCK_R + 4) * (0.4 + 0.6 * k));
          f.lineStyle(2, 0xef4444, 0.7).strokeCircle(r.x, r.y, ROCK_R + 18);
          continue;
        }
        const g = r.state === 'suelo' ? f : t;
        const y = r.state === 'cargada' ? r.y - 34 : r.y;
        g.fillStyle(0x57534e, 1).fillCircle(r.x, y, ROCK_R);
        g.fillStyle(0xa8a29e, 1).fillCircle(r.x - 4, y - 5, 6);
        g.lineStyle(3, r.glyph.colorHex, 0.95).strokeCircle(r.x, y, ROCK_R);
      }
    } else if (mg?.kind === 'EMBOSCADA') {
      for (const p of mg.pillars) {
        f.fillStyle(p.broken ? 0xfacc15 : p.glyph.colorHex, p.broken ? 0.55 : 0.2).fillCircle(p.x, p.y, HOLE_R + 8);
        f.lineStyle(3, p.broken ? 0xfde047 : p.glyph.colorHex, 0.95).strokeCircle(p.x, p.y, HOLE_R + 8);
      }
    } else if (mg?.kind === 'REENSAMBLAJE') {
      f.fillStyle(WATER, 0.25 + 0.1 * Math.sin(now * 0.006)).fillCircle(ROOM_CENTER_X, ROOM_CENTER_Y, CORE_R + 10);
      f.lineStyle(3, WATER, 0.9).strokeCircle(ROOM_CENTER_X, ROOM_CENTER_Y, CORE_R);
      for (const a of mg.altars) {
        f.fillStyle(0x1c1917, 0.9).fillRect(a.x - ALTAR_R, a.y - ALTAR_R, ALTAR_R * 2, ALTAR_R * 2);
        f.lineStyle(3, a.glyph.colorHex, 0.95).strokeRect(a.x - ALTAR_R, a.y - ALTAR_R, ALTAR_R * 2, ALTAR_R * 2);
      }
      for (const s of mg.stones) {
        if (!s.anchored) {
          f.lineStyle(3, WATER, 0.55).lineBetween(s.x, s.y, ROOM_CENTER_X, ROOM_CENTER_Y);
        }
        f.fillStyle(0x44403c, 1).fillCircle(s.x, s.y + 3, STONE_R);
        f.fillStyle(s.anchored ? 0xfacc15 : 0x78716c, 1).fillCircle(s.x, s.y, STONE_R);
        f.fillStyle(0xd6d3d1, 0.8).fillCircle(s.x - 8, s.y - 8, 7);
      }
    }
    for (const l of this.labels) {
      const p = l.at();
      l.text.setPosition(p.x, p.y).setVisible(p.show);
    }
  }

  private drawHoles(b: SimBoss, now: number): void {
    const f = this.floor;
    PAQARINAS.forEach((h, i) => {
      const along = h.nx === 0;
      const w = along ? 70 : 22;
      const ht = along ? 22 : 70;
      const x = h.x - w / 2 + h.nx * 10;
      const y = h.y - ht / 2 + h.ny * 10;
      const active = (b.hidden || b.mark) && b.holeIdx === i;
      f.fillStyle(0x0c0a09, 1).fillRect(x, y, w, ht);
      f.lineStyle(3, active ? 0xef4444 : 0x57534e, active ? 0.6 + 0.4 * Math.sin(now * 0.02) : 0.9).strokeRect(x, y, w, ht);
    });
  }

  private drawBody(b: SimBoss, now: number): void {
    const show = !b.hidden && b.snake.length === PART_R.length;
    this.head.setAlpha(show ? 1 : 0);
    const moving = Math.hypot(b.body.vx, b.body.vy) > 5;
    const heading = moving ? Math.atan2(b.body.vy, b.body.vx) : b.snake.length > 1 ? Math.atan2(b.snake[0].y - b.snake[1].y, b.snake[0].x - b.snake[1].x) : Math.PI / 2;
    this.head.setRotation(heading - Math.PI / 2);
    // La cabeza se dibuja interpolada: el resto del cuerpo se corre igual para no despegarse
    const ox = this.head.x - b.body.x;
    const oy = this.head.y - b.body.y;
    this.parts.forEach((img, k) => {
      const i = k + 1;
      const p = b.snake[i];
      if (!show || !p) {
        img.setVisible(false);
        return;
      }
      const prev = b.snake[i - 1];
      img.setVisible(true).setPosition(p.x + ox, p.y + oy).setRotation(Math.atan2(prev.y - p.y, prev.x - p.x) - Math.PI / 2);
      const dead = i <= 3 && !isTargetPart(b, i);
      img.setAlpha(dead ? 0.35 : 1);
      if (dead) img.setTint(0x44403c);
      else img.clearTint();
      if (isTargetPart(b, i) && b.state.phase !== 'SHIELDED_MINIGAME') {
        this.top.lineStyle(3, LIME, 0.55 + 0.35 * Math.sin(now * 0.012 + i)).strokeCircle(p.x + ox, p.y + oy, PART_R[i] + 5);
      }
    });
    if (show && isTargetPart(b, 0) && b.state.phase !== 'SHIELDED_MINIGAME') {
      this.top.lineStyle(3, LIME, 0.55 + 0.35 * Math.sin(now * 0.012)).strokeCircle(this.head.x, this.head.y, PART_R[0] + 6);
    }
  }

  private rebuild(b: SimBoss): void {
    this.clearLabels();
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    this.builtFor = mg ? `${mg.kind}#${b.mgVersion}` : '';
    if (mg?.kind === 'DERRUMBE') {
      for (const r of mg.rocks) {
        this.label(`${r.glyph.symbol} ${r.glyph.shortName}`, r.glyph.color, () => ({
          x: r.x,
          y: (r.state === 'cargada' ? r.y - 34 : r.y) - ROCK_R - 14,
          show: !r.spent && r.state !== 'cae'
        }));
      }
    } else if (mg?.kind === 'EMBOSCADA') {
      for (const p of mg.pillars) {
        const h = PAQARINAS[p.hole];
        const head = this.scene.add.image(p.x, p.y, 'boss_amaru').setScale(0.6).setDepth(8).setRotation(Math.atan2(h.ny, h.nx) - Math.PI / 2);
        if (p.broken) head.setTint(0xfacc15).setAlpha(0.5);
        this.labels.push({ text: head, at: () => ({ x: p.x, y: p.y, show: true }) });
        const dy = h.ny > 0 ? 46 : -46;
        this.label(`${p.broken ? '✔ ' : ''}${p.glyph.symbol} ${p.glyph.shortName}`, p.broken ? '#fde047' : p.glyph.color, () => ({ x: p.x + h.nx * 50, y: p.y + (h.nx === 0 ? dy : -40), show: true }));
      }
    } else if (mg?.kind === 'REENSAMBLAJE') {
      for (const a of mg.altars) this.label(`${a.glyph.symbol} ${a.glyph.shortName}`, a.glyph.color, () => ({ x: a.x, y: a.y - ALTAR_R - 14, show: true }));
      for (const s of mg.stones) this.label(s.relic, s.anchored ? '#fde047' : '#e7e5e4', () => ({ x: s.x, y: s.y + STONE_R + 14, show: true }));
    }
  }
}
