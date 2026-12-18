import Phaser from 'phaser';
import { RUBBLE_HITS, traceOptics, type OpticsMinigameState } from '../rules/miniBossRules';
import {
  BEAM_HALF,
  LASER_PILLAR_R,
  MAGMA_INSET,
  OPTICS_R,
  WALL_HITS,
  beamLength,
  cellPos,
  magmaShown
} from '../sim/boss/inca';
import { ARENA } from '../sim/boss/spheres';
import type { SimBoss } from '../sim/boss/types';
import { GLYPH_TEXT } from './SpheresView';

/**
 * v0.27.3: dibujo del Inca de Obsidiana: muros de piedra, haces de luz, borde de magma, la Óptica
 * con Escombros y los pilares del Láser. El sprite y los anillos los dibuja `BossSystem`.
 */
const SUN = 0xfbbf24;
const STONE = 0x78716c;

export class IncaView {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private drawnVersion = -1;

  constructor(private readonly scene: Phaser.Scene) {
    this.floor = scene.add.graphics().setDepth(3);
    this.top = scene.add.graphics().setDepth(11);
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

  render(b: SimBoss, sx: number, sy: number, now: number): void {
    this.floor.clear();
    this.top.clear();
    if (this.drawnVersion !== b.mgVersion) this.rebuild(b);
    if (magmaShown(b)) this.drawMagma(b, now);
    this.drawWalls(b, now);
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    if (mg?.kind === 'OPTICA') this.drawOptics(mg, now);
    else if (mg?.kind === 'LASER') {
      for (const p of mg.pillars) {
        const done = p.broken;
        this.floor.fillStyle(done ? 0x22c55e : p.glyph.colorHex, done ? 0.35 : 0.18).fillCircle(p.x, p.y + 6, LASER_PILLAR_R + 8);
        this.floor.lineStyle(3, done ? 0x22c55e : p.glyph.colorHex, 0.9).strokeCircle(p.x, p.y + 6, LASER_PILLAR_R + 8);
      }
    }
    this.drawBeams(b, sx, sy, now);
  }

  private drawBeams(b: SimBoss, sx: number, sy: number, now: number): void {
    const g = this.top;
    for (const a of b.beams) {
      const len = beamLength(sx, sy, a);
      const ex = sx + Math.cos(a) * len;
      const ey = sy + Math.sin(a) * len;
      if (b.beamWarnMs > 0) {
        g.lineStyle(3, 0xef4444, 0.45 + 0.35 * Math.sin(now * 0.04)).lineBetween(sx, sy, ex, ey);
        continue;
      }
      g.lineStyle(BEAM_HALF * 2 + 10, SUN, 0.22).lineBetween(sx, sy, ex, ey);
      g.lineStyle(BEAM_HALF * 2, 0xfde047, 0.75).lineBetween(sx, sy, ex, ey);
      g.lineStyle(6, 0xffffff, 0.95).lineBetween(sx, sy, ex, ey);
      g.fillStyle(0xfef9c3, 0.9).fillCircle(ex, ey, 10 + Math.sin(now * 0.05) * 3);
    }
  }

  private drawWalls(b: SimBoss, now: number): void {
    const g = this.floor;
    for (const w of b.walls) {
      if (w.warnMs > 0) {
        g.fillStyle(STONE, 0.18 + 0.12 * Math.sin(now * 0.03)).fillRect(w.x, w.y, w.w, w.h);
        g.lineStyle(2, 0xd6d3d1, 0.6).strokeRect(w.x, w.y, w.w, w.h);
        continue;
      }
      g.fillStyle(0x44403c, 1).fillRect(w.x, w.y + 4, w.w, w.h);
      g.fillStyle(STONE, 1).fillRect(w.x, w.y, w.w, w.h);
      // Sillares encajados al estilo inca
      g.lineStyle(2, 0x44403c, 1);
      const along = w.w > w.h;
      const len = along ? w.w : w.h;
      for (let k = 1; k < 4; k++) {
        const d = (len * k) / 4 + (k % 2 ? 6 : -6);
        if (along) g.lineBetween(w.x + d, w.y, w.x + d - 4, w.y + w.h);
        else g.lineBetween(w.x, w.y + d, w.x + w.w, w.y + d - 4);
      }
      g.strokeRect(w.x, w.y, w.w, w.h);
      // Grietas según los golpes que le faltan
      g.lineStyle(2, 0x1c1917, 0.9);
      for (let k = 0; k < WALL_HITS - w.hp; k++) {
        const cx = w.x + w.w * (0.25 + 0.25 * k);
        const cy = w.y + w.h * (0.3 + 0.2 * k);
        g.lineBetween(cx - 6, cy - 5, cx, cy).lineBetween(cx, cy, cx + 5, cy + 6);
      }
    }
  }

  private drawMagma(b: SimBoss, now: number): void {
    const g = this.floor;
    const on = b.borderMs <= 0;
    const w = ARENA.right - ARENA.left;
    const h = ARENA.bottom - ARENA.top;
    const i = MAGMA_INSET;
    g.fillStyle(on ? 0xea580c : 0xef4444, on ? 0.5 + 0.1 * Math.sin(now * 0.008) : 0.1 + 0.08 * Math.sin(now * 0.03));
    g.fillRect(ARENA.left, ARENA.top, w, i).fillRect(ARENA.left, ARENA.bottom - i, w, i);
    g.fillRect(ARENA.left, ARENA.top + i, i, h - i * 2).fillRect(ARENA.right - i, ARENA.top + i, i, h - i * 2);
    g.lineStyle(3, 0xfdba74, on ? 0.9 : 0.4).strokeRect(ARENA.left + i, ARENA.top + i, w - i * 2, h - i * 2);
    if (!on) return;
    g.fillStyle(0xfde047, 0.7);
    for (let k = 0; k < 18; k++) {
      const t = (k * 97 + now * 0.04) % (2 * (w + h));
      const x = t < w ? ARENA.left + t : t < w + h ? ARENA.right - i / 2 : t < 2 * w + h ? ARENA.right - (t - w - h) : ARENA.left + i / 2;
      const y = t < w ? ARENA.top + i / 2 : t < w + h ? ARENA.top + (t - w) : t < 2 * w + h ? ARENA.bottom - i / 2 : ARENA.bottom - (t - 2 * w - h);
      g.fillCircle(x, y, 3);
    }
  }

  private drawOptics(mg: OpticsMinigameState, now: number): void {
    const g = this.floor;
    const trace = traceOptics(mg);
    const pts = trace.cells.map(cellPos);
    // Emisor (un sol en el suelo)
    const e = cellPos(mg.emitter);
    g.fillStyle(SUN, 0.35).fillCircle(e.x, e.y, OPTICS_R + 6);
    g.fillStyle(0xfde047, 1).fillCircle(e.x, e.y, 12);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + now * 0.001;
      g.lineStyle(3, SUN, 0.9).lineBetween(e.x + Math.cos(a) * 15, e.y + Math.sin(a) * 15, e.x + Math.cos(a) * 22, e.y + Math.sin(a) * 22);
    }
    // Espejos
    for (const m of mg.mirrors) {
      const p = cellPos(m);
      g.fillStyle(0x0f172a, 0.75).fillCircle(p.x, p.y, OPTICS_R);
      g.lineStyle(2, 0x94a3b8, 1).strokeCircle(p.x, p.y, OPTICS_R);
      const d = OPTICS_R - 5;
      g.lineStyle(6, 0xe0f2fe, 1);
      if (m.slash) g.lineBetween(p.x - d, p.y + d, p.x + d, p.y - d);
      else g.lineBetween(p.x - d, p.y - d, p.x + d, p.y + d);
    }
    // Escombros
    for (const r of mg.rubble) {
      if (r.hp <= 0) continue;
      const p = cellPos(r);
      g.fillStyle(0x57534e, 1).fillCircle(p.x - 8, p.y + 4, 14).fillCircle(p.x + 9, p.y + 2, 13).fillCircle(p.x, p.y - 8, 13);
      g.fillStyle(0xa8a29e, 1).fillCircle(p.x - 3, p.y - 10, 5);
      for (let k = 0; k < RUBBLE_HITS; k++) g.fillStyle(k < r.hp ? 0xfde047 : 0x334155, 1).fillCircle(p.x - 10 + k * 10, p.y + OPTICS_R + 8, 3);
    }
    // Prismas: rombos de cristal
    mg.prisms.forEach((q) => {
      const p = cellPos(q);
      const s = OPTICS_R;
      g.fillStyle(q.glyph.colorHex, 0.55).fillPoints([new Phaser.Math.Vector2(p.x, p.y - s), new Phaser.Math.Vector2(p.x + s * 0.7, p.y), new Phaser.Math.Vector2(p.x, p.y + s), new Phaser.Math.Vector2(p.x - s * 0.7, p.y)], true);
      g.lineStyle(2, 0xffffff, 0.9).strokePoints([new Phaser.Math.Vector2(p.x, p.y - s), new Phaser.Math.Vector2(p.x + s * 0.7, p.y), new Phaser.Math.Vector2(p.x, p.y + s), new Phaser.Math.Vector2(p.x - s * 0.7, p.y)], true);
    });
    // La luz
    const t = this.top;
    t.lineStyle(10, SUN, 0.25).strokePoints(pts, false);
    t.lineStyle(4, 0xfef9c3, 0.95).strokePoints(pts, false);
  }

  private label(x: number, y: number, text: string, color: string): void {
    this.objects.push(this.scene.add.text(x, y, text, { ...GLYPH_TEXT, color }).setOrigin(0.5).setDepth(13));
  }

  private rebuild(b: SimBoss): void {
    this.clearObjects();
    this.drawnVersion = b.mgVersion;
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    if (mg?.kind === 'OPTICA') {
      for (const q of mg.prisms) {
        const p = cellPos(q);
        this.label(p.x, p.y - OPTICS_R - 14, `${q.glyph.symbol} ${q.glyph.shortName}`, q.glyph.color);
      }
    } else if (mg?.kind === 'LASER') {
      for (const p of mg.pillars) {
        this.objects.push(this.scene.add.image(p.x, p.y, 'boss_pillar').setDepth(9).setAlpha(p.broken ? 0.35 : 1));
        this.label(p.x, p.y - LASER_PILLAR_R - 30, `${p.broken ? '✔ ' : ''}${p.glyph.symbol} ${p.glyph.shortName}`, p.broken ? '#86efac' : p.glyph.color);
      }
    }
  }
}
