import Phaser from 'phaser';
import {
  CLAWS_R,
  GUARD_HALF,
  ORBIT_ORB_R,
  SHELL_ORBS,
  SHELL_ORB_R,
  TIDE_WARN_MS,
  TUMI_HALF,
  TUMI_R,
  orbitPos,
  shellOrbPos,
  shellOrbsOn
} from '../sim/boss/apaec';
import { TIDE_HALF_T, TIDE_HALF_W } from '../sim/boss/fields';
import type { SimBoss } from '../sim/boss/types';
import { GLYPH_TEXT } from './SpheresView';

/**
 * v0.27.2: dibujo de Ai Apaec: su postura (cangrejo o guerrero), la guardia de las tenazas, los
 * ataques telegrafiados, las olas de marea, los orbes de la fase 3 y la Órbita Escudo.
 */
const SEA = 0x38bdf8;
const FOAM = 0xe0f2fe;

export class ApaecView {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private orbs: { img: Phaser.GameObjects.Image; lbl: Phaser.GameObjects.Text }[] = [];
  private drawnVersion = -1;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sprite: Phaser.GameObjects.Image
  ) {
    this.floor = scene.add.graphics().setDepth(3);
    this.top = scene.add.graphics().setDepth(12);
  }

  destroy(): void {
    this.clearOrbs();
    this.floor.destroy();
    this.top.destroy();
  }

  private clearOrbs(): void {
    for (const o of this.orbs) {
      o.img.destroy();
      o.lbl.destroy();
    }
    this.orbs = [];
  }

  render(b: SimBoss, now: number): void {
    const g = this.floor;
    const s = this.sprite;
    g.clear();
    this.top.clear();
    const tex = b.stance === 'cangrejo' ? 'boss_apaec_cangrejo' : 'boss_apaec_guerrero';
    if (s.texture.key !== tex) s.setTexture(tex);
    s.setFlipX(Math.cos(b.facing) < 0);

    const combat = b.state.phase === 'COMBAT';
    if (combat && b.stance === 'cangrejo') {
      // Lo que cubren las tenazas
      this.top.lineStyle(5, 0xcbd5e1, 0.75).beginPath();
      this.top.arc(s.x, s.y, 48, b.facing - GUARD_HALF, b.facing + GUARD_HALF, false);
      this.top.strokePath();
    }
    const pulse = 0.2 + 0.12 * Math.sin(now * 0.025);
    if (combat && b.pattern === 'TIDE') {
      const dx = Math.cos(b.facing);
      const dy = Math.sin(b.facing);
      const len = 320 * Math.min(1, 1 - b.patternTimerMs / TIDE_WARN_MS + 0.35);
      const p = (along: number, side: number) => new Phaser.Math.Vector2(s.x + dx * along - dy * side, s.y + dy * along + dx * side);
      g.fillStyle(SEA, pulse).fillPoints([p(30, -TIDE_HALF_W), p(30 + len, -TIDE_HALF_W), p(30 + len, TIDE_HALF_W), p(30, TIDE_HALF_W)], true);
    } else if (combat && b.pattern === 'CLAWS') {
      this.slice(s.x, s.y, CLAWS_R, b.facing, Math.PI / 2, pulse + 0.08);
    } else if (combat && b.pattern === 'TUMI' && b.subStep > 0) {
      this.slice(s.x, s.y, TUMI_R, b.facing, TUMI_HALF, pulse + 0.08);
    }
    if (b.state.phase === 'SHIELDED_MINIGAME' && b.pattern === 'DASH' && !b.dashActive) {
      g.lineStyle(7, 0xef4444, 0.6).lineBetween(s.x, s.y, s.x + b.dashDirX * 360, s.y + b.dashDirY * 360);
    }
    // Lo que gira con el jefe se centra en su dibujo (suavizado), no en la última foto del servidor
    const ox = s.x - b.body.x;
    const oy = s.y - b.body.y;
    for (const t of b.tides) this.drawTide(t, now);
    if (shellOrbsOn(b)) {
      for (let i = 0; i < SHELL_ORBS; i++) {
        const q = shellOrbPos(b, i);
        const o = { x: q.x + ox, y: q.y + oy };
        this.top.fillStyle(0x0369a1, 0.5).fillCircle(o.x, o.y, SHELL_ORB_R + 4);
        this.top.fillStyle(SEA, 1).fillCircle(o.x, o.y, SHELL_ORB_R);
        this.top.fillStyle(0xffffff, 0.85).fillCircle(o.x - 4, o.y - 4, 4);
      }
    }
    this.drawOrbit(b, now, ox, oy);
  }

  private slice(x: number, y: number, r: number, angle: number, half: number, alpha: number): void {
    this.floor.fillStyle(0xef4444, alpha);
    this.floor.slice(x, y, r, angle - half, angle + half, false).fillPath();
    this.floor.lineStyle(2, 0xfca5a5, 0.9);
    this.floor.slice(x, y, r, angle - half, angle + half, false).strokePath();
  }

  private drawTide(t: { x: number; y: number; dx: number; dy: number }, now: number): void {
    const g = this.top;
    const at = (along: number, side: number) => new Phaser.Math.Vector2(t.x + t.dx * along - t.dy * side, t.y + t.dy * along + t.dx * side);
    const front: Phaser.Math.Vector2[] = [];
    const back: Phaser.Math.Vector2[] = [];
    for (let k = -8; k <= 8; k++) {
      const side = (k / 8) * TIDE_HALF_W;
      const curve = TIDE_HALF_T - Math.abs(k) * 1.6 + Math.sin(k * 1.7 + now * 0.012) * 3;
      front.push(at(curve, side));
      back.unshift(at(curve - TIDE_HALF_T * 2, side));
    }
    g.fillStyle(SEA, 0.55).fillPoints([...front, ...back], true);
    g.lineStyle(4, FOAM, 0.95).strokePoints(front, false);
  }

  /** Los 4 orbes: se mueven cada cuadro; se crean de nuevo solo cuando cambia el minijuego. */
  private drawOrbit(b: SimBoss, now: number, ox: number, oy: number): void {
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    if (mg?.kind !== 'ORBITA') {
      if (this.orbs.length) this.clearOrbs();
      this.drawnVersion = -1;
      return;
    }
    if (this.drawnVersion !== b.mgVersion) {
      this.clearOrbs();
      this.drawnVersion = b.mgVersion;
      mg.orbs.forEach((q, i) => {
        const o = orbitPos(b, mg, i);
        this.orbs.push({
          img: this.scene.add.image(o.x, o.y, 'orb_magic').setDepth(12).setTint(q.colorHex),
          lbl: this.scene.add.text(o.x, o.y, `${q.symbol} ${q.shortName}`, { ...GLYPH_TEXT, color: q.color }).setOrigin(0.5).setDepth(13)
        });
      });
    }
    // Las fotos llegan 30 veces por segundo: se suaviza entre una y otra
    this.orbs.forEach(({ img, lbl }, i) => {
      const o = orbitPos(b, mg, i);
      img.setPosition(img.x + (o.x + ox - img.x) * 0.45, img.y + (o.y + oy - img.y) * 0.45);
      lbl.setPosition(img.x, img.y - ORBIT_ORB_R - 12);
    });
    // Flechas del sentido del giro
    this.top.lineStyle(3, FOAM, 0.55);
    for (let k = 0; k < 4; k++) {
      const a = mg.angle + (k * Math.PI) / 2 + Math.PI / 4;
      const R = 70;
      const x = this.sprite.x + Math.cos(a) * R;
      const y = this.sprite.y + Math.sin(a) * R;
      const t = a + (Math.PI / 2) * mg.spin;
      for (const off of [2.5, -2.5]) this.top.lineBetween(x, y, x + Math.cos(t + off) * 10, y + Math.sin(t + off) * 10);
    }
    if (mg.reverses && mg.reverseCdMs > 0) this.top.lineStyle(4, 0xfacc15, 0.5 + 0.4 * Math.sin(now * 0.05)).strokeCircle(this.sprite.x, this.sprite.y, 60);
  }
}
