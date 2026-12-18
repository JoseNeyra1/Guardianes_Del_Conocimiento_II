import Phaser from 'phaser';
import { SPHERES_WIND } from '../sim/boss/fields';
import { ARENA, SPHERE_R } from '../sim/boss/spheres';
import type { SimBoss } from '../sim/boss/types';

/** Etiqueta de un glifo en los minijuegos de los minijefes. */
export const GLYPH_TEXT = { fontFamily: 'Glifos, Segoe UI Symbol, sans-serif', fontSize: '14px', fontStyle: 'bold', backgroundColor: '#0f172add', padding: { x: 5, y: 2 } };

/** v0.27.2 (antes en `TejedoraView`): las esferas que caen y la corriente que empuja hacia abajo. */
export class SpheresView {
  private readonly floor: Phaser.GameObjects.Graphics;
  private spheres: { i: number; img: Phaser.GameObjects.Image; lbl: Phaser.GameObjects.Text }[] = [];
  private drawnVersion = -1;

  constructor(private readonly scene: Phaser.Scene) {
    this.floor = scene.add.graphics().setDepth(3);
  }

  destroy(): void {
    this.clearObjects();
    this.floor.destroy();
  }

  private clearObjects(): void {
    for (const s of this.spheres) {
      s.img.destroy();
      s.lbl.destroy();
    }
    this.spheres = [];
  }

  render(b: SimBoss, now: number): void {
    this.floor.clear();
    if (this.drawnVersion !== b.mgVersion) this.rebuild(b);
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    if (mg?.kind !== 'ESFERAS') return;
    this.drawWind(now);
    for (const s of this.spheres) {
      const q = mg.spheres[s.i];
      s.img.setPosition(q.x, s.img.y + (q.y - s.img.y) * 0.4);
      s.lbl.setPosition(q.x, s.img.y - SPHERE_R - 12);
      this.floor.fillStyle(0x000000, 0.28).fillEllipse(q.x, ARENA.bottom - 16, 34, 10);
    }
  }

  /** Rayas que bajan: hacia dónde empuja la corriente. */
  private drawWind(now: number): void {
    const h = ARENA.bottom - ARENA.top - 30;
    this.floor.lineStyle(2, 0xe0f2fe, 0.28);
    for (let k = 0; k < 26; k++) {
      const x = ARENA.left + 18 + ((k * 137) % (ARENA.right - ARENA.left - 36));
      const y = ARENA.top + ((k * 83 + now * SPHERES_WIND * 0.003) % h);
      this.floor.lineBetween(x, y, x, y + 24);
    }
  }

  private rebuild(b: SimBoss): void {
    this.clearObjects();
    this.drawnVersion = b.mgVersion;
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    if (mg?.kind !== 'ESFERAS') return;
    mg.spheres.forEach((s, i) => {
      if (s.state !== 'cae') return;
      const img = this.scene.add.image(s.x, s.y, 'orb_magic').setDepth(12).setTint(s.glyph.colorHex);
      const lbl = this.scene.add.text(s.x, s.y, `${s.glyph.symbol} ${s.glyph.shortName}`, { ...GLYPH_TEXT, color: s.glyph.color }).setOrigin(0.5).setDepth(13);
      this.spheres.push({ i, img, lbl });
    });
  }
}
