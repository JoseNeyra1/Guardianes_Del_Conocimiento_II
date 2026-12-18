import Phaser from 'phaser';
import { INTI_ORB_R, NODE_CD_MS, NODE_R, RING_R, TORNADO_R, intiRing } from '../sim/boss/kuntur';
import { LANE_H } from '../sim/boss/tejedora';
import { ROOM_CENTER_X, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from '../sim/room/layout';
import type { SimBoss } from '../sim/boss/types';
import { GLYPH_TEXT } from './SpheresView';

/**
 * v0.27.5: dibujo del Kuntur Solar (la imagen es el sprite de `BossSystem`, con otra textura) y de
 * su caldera: magma, Nodos Térmicos, vientos, tornados, embestida telegrafiada y sus 2 minijuegos.
 */
const FIRE = 0xf97316;
const RED = 0xef4444;
const GOLD = 0xfacc15;
const LEFT = ROOM_INNER_X;
const RIGHT = ROOM_INNER_X + ROOM_INNER_W;
const TOP = ROOM_INNER_Y;

interface Label {
  text: Phaser.GameObjects.Text;
  at: () => { x: number; y: number; show: boolean };
}

export class KunturView {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private labels: Label[] = [];
  private builtFor = '';

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sprite: Phaser.GameObjects.Image
  ) {
    this.floor = scene.add.graphics().setDepth(2.5);
    this.top = scene.add.graphics().setDepth(11);
  }

  destroy(): void {
    this.clearLabels();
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
    if (b.form !== 2) return;
    if (this.sprite.texture.key !== 'boss_kuntur') this.sprite.setTexture('boss_kuntur');
    this.sprite.setRotation(0).setAlpha(1);
    // Aleteo y, al enfriarse, gris
    this.sprite.setScale(1 + 0.04 * Math.sin(now * 0.012), 1);
    if (b.pattern === 'COOLDOWN') this.sprite.setTint(0x78716c);
    else this.sprite.clearTint();

    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    const key = mg ? `${mg.kind}#${b.mgVersion}` : 'kuntur';
    if (key !== this.builtFor) this.rebuild(b);

    // Caldera: el suelo brilla de calor
    f.fillStyle(0x7c2d12, 0.16).fillRect(LEFT, TOP, ROOM_INNER_W, ROOM_INNER_H);
    for (const m of b.magma) {
      const k = 0.5 + 0.5 * Math.sin(now * 0.004 + m.x);
      f.fillStyle(0xb91c1c, 0.85).fillCircle(m.x, m.y, m.r);
      f.fillStyle(FIRE, 0.75).fillCircle(m.x, m.y, m.r * (0.72 + 0.08 * k));
      f.fillStyle(GOLD, 0.55).fillCircle(m.x - m.r * 0.2, m.y - m.r * 0.15, m.r * 0.3);
    }
    for (const n of b.nodes) {
      const ready = n.cdMs <= 0;
      f.fillStyle(ready ? 0x0e7490 : 0x334155, 0.8).fillCircle(n.x, n.y, NODE_R);
      f.lineStyle(3, ready ? 0x67e8f9 : 0x64748b, ready ? 0.7 + 0.3 * Math.sin(now * 0.008) : 0.8).strokeCircle(n.x, n.y, NODE_R);
      if (!ready) {
        // Lo que le falta para encenderse
        f.lineStyle(4, 0x67e8f9, 0.9).beginPath();
        f.arc(n.x, n.y, NODE_R - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - n.cdMs / NODE_CD_MS), false);
        f.strokePath();
      } else f.fillStyle(0xcffafe, 0.9).fillCircle(n.x, n.y, 6);
    }

    if (b.gust) {
      // Flechas del viento hacia el magma
      const a = b.gust.warnMs > 0 ? 0.35 : 0.8;
      for (let i = 0; i < 6; i++) {
        const x = LEFT + 100 + ((i * 140 + now * 0.25) % (ROOM_INNER_W - 120));
        const y = TOP + 60 + ((i * 97) % (ROOM_INNER_H - 120));
        t.lineStyle(3, 0xfdba74, a).lineBetween(x, y, x + b.gust.dx * 40, y + b.gust.dy * 40);
      }
    }
    for (const tor of b.tornados) {
      for (let k = 0; k < 3; k++) {
        const r = TORNADO_R * (1 - k * 0.28);
        t.lineStyle(3, k === 0 ? RED : FIRE, 0.85).strokeCircle(tor.x + Math.sin(now * 0.02 + k) * 4, tor.y - k * 8, r);
      }
    }
    if (b.mark) {
      // Embestida rasante telegrafiada
      t.lineStyle(14, RED, 0.22 + 0.18 * Math.sin(now * 0.03)).lineBetween(b.mark.x, b.mark.y, b.mark.x + b.dashDirX * 900, b.mark.y + b.dashDirY * 900);
    }

    if (mg?.kind === 'MAREAS_MAGMA') {
      for (let i = 1; i < 4; i++) f.lineStyle(2, 0xfdba74, 0.5).lineBetween(LEFT, TOP + LANE_H * i, RIGHT, TOP + LANE_H * i);
      // El vendaval
      for (let i = 0; i < 8; i++) {
        const x = LEFT + 60 + i * 105;
        const y = TOP + ((now * 0.18 + i * 53) % ROOM_INNER_H);
        t.lineStyle(2, 0xfde68a, 0.6).lineBetween(x, y, x, y + mg.wind * 26);
      }
      // La ola de fuego
      const front = mg.stage === 'barre' ? mg.x : mg.dir === 1 ? LEFT : RIGHT;
      const w = mg.stage === 'barre' ? 26 : 10;
      t.fillStyle(FIRE, mg.stage === 'barre' ? 0.85 : 0.35 + 0.2 * Math.sin(now * 0.02)).fillRect(front - w / 2, TOP, w, ROOM_INNER_H);
      t.fillStyle(GOLD, 0.6).fillRect(front - w / 6, TOP, w / 3, ROOM_INNER_H);
    } else if (mg?.kind === 'RENACIMIENTO_INTI') {
      const ring = intiRing(mg);
      // La supernova inunda la sala; el anillo dorado es el único aire
      f.fillStyle(RED, 0.22 + 0.06 * Math.sin(now * 0.01)).fillRect(LEFT, TOP, ROOM_INNER_W, ROOM_INNER_H);
      f.fillStyle(0xfef3c7, 0.35).fillCircle(ring.x, ring.y, RING_R);
      f.lineStyle(4, GOLD, 0.95).strokeCircle(ring.x, ring.y, RING_R);
      t.fillStyle(GOLD, 0.25 + 0.15 * Math.sin(now * 0.02)).fillCircle(b.body.x, b.body.y, 70);
      for (const o of mg.pillars) {
        f.fillStyle(o.broken ? 0x57534e : o.glyph.colorHex, o.broken ? 0.6 : 0.85).fillCircle(o.x, o.y, INTI_ORB_R);
        f.lineStyle(3, o.broken ? 0xa8a29e : GOLD, 0.95).strokeCircle(o.x, o.y, INTI_ORB_R);
      }
    }
    for (const l of this.labels) {
      const p = l.at();
      l.text.setPosition(p.x, p.y).setVisible(p.show);
    }
  }

  private rebuild(b: SimBoss): void {
    this.clearLabels();
    const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
    this.builtFor = mg ? `${mg.kind}#${b.mgVersion}` : 'kuntur';
    if (mg?.kind === 'MAREAS_MAGMA') {
      const w = mg.waves[mg.wave];
      w.lanes.forEach((g, i) => {
        const y = TOP + LANE_H * (i + 0.5);
        for (const x of [ROOM_CENTER_X - 160, ROOM_CENTER_X + 160]) this.label(`${g.symbol} ${g.shortName}`, g.color, () => ({ x, y, show: true }));
      });
    } else if (mg?.kind === 'RENACIMIENTO_INTI') {
      for (const o of mg.pillars) {
        this.label(`${o.broken ? '✔ ' : ''}${o.glyph.symbol} ${o.glyph.shortName}`, o.broken ? '#a8a29e' : o.glyph.color, () => ({ x: o.x, y: o.y - INTI_ORB_R - 14, show: true }));
      }
    }
  }
}
