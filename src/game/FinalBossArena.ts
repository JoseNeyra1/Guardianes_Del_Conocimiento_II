import Phaser from 'phaser';
import type { RomanSlot } from '../data/codexData';
import type { BossState } from '../rules/bossRules';
import { CULTURE_GLYPHS } from '../data/codexData';
import { QUADRANT_R, RELIC_SPOTS, SEAL_POS, arenaKey, conceptLabel, relicOrbPos } from '../sim/boss/finalArena';
import type { FinalArenaState } from '../sim/boss/types';
import { getRomanSlotWorldPos } from './roomGeometry';

/**
 * Vista de los 5 minijuegos del Amaru. Desde la v0.11.5 su lógica vive en `sim/boss/finalArena.ts`;
 * esto crea los objetos de cada minijuego y los pone donde dice la simulación.
 */
export class FinalBossArena {
  private scene: Phaser.Scene;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private totemSprites = new Map<RomanSlot, Phaser.GameObjects.Image>();
  private relicSprites: { sprite: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }[] = [];
  private stoneSprites = new Map<RomanSlot, { sprite: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }>();
  private polarityViews = new Map<number, { sprite: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }>();
  private gfx: Phaser.GameObjects.Graphics | null = null;
  private carriedVisual: Phaser.GameObjects.Image | null = null;
  private thrownVisual: Phaser.GameObjects.Image | null = null;
  private builtFor: string | null = null;
  private stoneStageBuilt: string | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  clear(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    this.totemSprites.clear();
    this.relicSprites = [];
    this.stoneSprites.clear();
    for (const p of this.polarityViews.values()) {
      p.sprite.destroy();
      p.label.destroy();
    }
    this.polarityViews.clear();
    this.gfx?.destroy();
    this.gfx = null;
    this.carriedVisual?.destroy();
    this.carriedVisual = null;
    this.thrownVisual?.destroy();
    this.thrownVisual = null;
    this.builtFor = null;
    this.stoneStageBuilt = null;
  }

  private text(x: number, y: number, s: string, color = '#ffffff', size = '13px'): Phaser.GameObjects.Text {
    const t = this.scene.add
      .text(x, y, s, {
        fontFamily: 'Segoe UI Symbol, Segoe UI, sans-serif',
        fontSize: size,
        fontStyle: 'bold',
        align: 'center',
        color,
        backgroundColor: '#0f172add',
        padding: { x: 5, y: 2 }
      })
      .setOrigin(0.5)
      .setDepth(11);
    this.objects.push(t);
    return t;
  }

  /** Crea (una sola vez por minijuego) los objetos del minijuego activo. */
  private ensureBuilt(state: BossState): void {
    const mg = state.activeMinigame;
    const key = arenaKey(state);
    if (!mg || !key) return;
    if (this.builtFor === key && !(mg.kind === 'FINAL_STONE' && this.stoneStageBuilt !== mg.stage)) return;
    this.clear();
    this.builtFor = key;
    this.gfx = this.scene.add.graphics().setDepth(3);

    if (mg.kind === 'FINAL_TOTEMS') {
      for (const t of mg.totems) {
        const p = getRomanSlotWorldPos(t.slot);
        const spr = this.scene.add.image(p.x, p.y, t.lit ? 'totem_on' : 'totem_off').setDepth(8);
        this.objects.push(spr);
        this.totemSprites.set(t.slot, spr);
        this.text(p.x, p.y + 44, conceptLabel(t.concept.id), t.concept.color);
      }
      const seal = this.scene.add.image(SEAL_POS.x, SEAL_POS.y, 'orb_magic').setScale(1.4).setTint(0xfde047).setDepth(8);
      this.scene.tweens.add({ targets: seal, scale: 1.6, yoyo: true, repeat: -1, duration: 500 });
      this.objects.push(seal);
      this.text(SEAL_POS.x, SEAL_POS.y + 34, '⚔️ Golpea el SELLO para validar', '#fef08a', '12px');
    } else if (mg.kind === 'FINAL_QUADRANTS') {
      for (const q of mg.quadrants) {
        const p = getRomanSlotWorldPos(q.slot);
        this.text(p.x, p.y, `${q.concept.symbol}\n${conceptLabel(q.concept.id).split(' ').slice(1).join(' ')}`, q.concept.color, '16px');
      }
    } else if (mg.kind === 'FINAL_ORBS_PILLARS') {
      for (const pl of mg.pillars) {
        const p = getRomanSlotWorldPos(pl.slot);
        const spr = this.scene.add.image(p.x, p.y, 'pillar_glyph').setDepth(7).setTint(pl.concept.colorHex);
        this.objects.push(spr);
        this.text(p.x, p.y + 48, conceptLabel(pl.concept.id), pl.concept.color);
      }
      mg.orbs.forEach((o, i) => {
        const spot = RELIC_SPOTS[i % RELIC_SPOTS.length];
        const spr = this.scene.add.image(spot.x, spot.y, 'orb_magic').setDepth(9).setTint(0xfde68a);
        const lbl = this.text(spot.x, spot.y - 30, `${o.relicIcon} ${o.relicName}`, '#fde68a', '12px');
        this.objects.push(spr);
        this.relicSprites.push({ sprite: spr, label: lbl });
      });
    } else if (mg.kind === 'FINAL_STONE') {
      this.stoneStageBuilt = mg.stage;
      if (mg.stage === 'STONES') {
        for (const s of mg.stones) {
          if (s.crumbled) continue;
          const p = getRomanSlotWorldPos(s.slot);
          const spr = this.scene.add.image(p.x, p.y, 'stone_sacred').setDepth(8).setTint(s.concept.colorHex);
          this.objects.push(spr);
          const lbl = this.text(p.x, p.y + 32, `${conceptLabel(s.concept.id)} [E]`, s.concept.color, '12px');
          this.stoneSprites.set(s.slot, { sprite: spr, label: lbl });
        }
      }
    }
  }

  /** La piedra equivocada se desmorona (se desvanece). */
  crumble(slot: RomanSlot): void {
    const vis = this.stoneSprites.get(slot);
    if (vis) this.scene.tweens.add({ targets: [vis.sprite, vis.label], alpha: 0, duration: 400 });
  }

  /** Dibuja el minijuego activo tal como lo dejó la simulación. */
  render(state: BossState, arena: FinalArenaState, px: number, py: number): void {
    const mg = state.activeMinigame;
    if (!mg || !arenaKey(state)) {
      if (this.builtFor) this.clear();
      return;
    }
    this.ensureBuilt(state);
    const g = this.gfx;
    g?.clear();

    if (mg.kind === 'FINAL_TOTEMS') {
      for (const t of mg.totems) this.totemSprites.get(t.slot)?.setTexture(t.lit ? 'totem_on' : 'totem_off');
    } else if (mg.kind === 'FINAL_QUADRANTS') {
      for (const q of mg.quadrants) {
        const p = getRomanSlotWorldPos(q.slot);
        const done = mg.expected.slice(0, mg.progress).includes(q.slot);
        g?.fillStyle(done ? 0x22c55e : 0x1e293b, done ? 0.55 : 0.85);
        g?.fillCircle(p.x, p.y, QUADRANT_R);
        g?.lineStyle(3, q.concept.colorHex, 0.95);
        g?.strokeCircle(p.x, p.y, QUADRANT_R);
      }
    } else if (mg.kind === 'FINAL_ORBS_PILLARS') {
      const bob = Math.sin(this.scene.time.now / 190) * 3;
      mg.orbs.forEach((o, i) => {
        const vis = this.relicSprites[i];
        if (!vis) return;
        vis.sprite.setVisible(!o.delivered);
        vis.label.setVisible(!o.delivered);
        const pos = relicOrbPos(state, i, px, py);
        const carried = mg.carriedOrbId === o.id;
        vis.sprite.setPosition(pos.x, pos.y + (carried ? 0 : bob - 3));
        vis.label.setPosition(pos.x, pos.y - (carried ? 26 : 30));
      });
    } else if (mg.kind === 'FINAL_POLARITY') {
      const seen = new Set<number>();
      for (const o of arena.polarity) {
        seen.add(o.id);
        let v = this.polarityViews.get(o.id);
        if (!v) {
          const concept = CULTURE_GLYPHS.find((c) => c.id === o.conceptId);
          const sprite = this.scene.add.image(o.x, o.y, 'orb_magic').setDepth(9).setTint(concept?.colorHex ?? 0xffffff);
          const label = this.scene.add
            .text(o.x, o.y, concept?.symbol ?? '?', {
              fontFamily: 'Segoe UI Symbol, sans-serif',
              fontSize: '15px',
              fontStyle: 'bold',
              color: '#ffffff',
              stroke: '#0f172a',
              strokeThickness: 4
            })
            .setOrigin(0.5)
            .setDepth(10);
          v = { sprite, label };
          this.polarityViews.set(o.id, v);
        }
        v.sprite.setPosition(o.x, o.y);
        v.label.setPosition(o.x, o.y);
      }
      for (const [id, v] of this.polarityViews) {
        if (seen.has(id)) continue;
        v.sprite.destroy();
        v.label.destroy();
        this.polarityViews.delete(id);
      }
    } else if (mg.kind === 'FINAL_STONE') {
      // La piedra en la mano (o volando) se oculta en su base
      for (const s of mg.stones) {
        const vis = this.stoneSprites.get(s.slot);
        if (!vis || s.crumbled) continue;
        const inHand = mg.carryingConceptId === s.concept.id;
        vis.sprite.setVisible(!inHand);
        vis.label.setVisible(!inHand);
      }
      const carrying = Boolean(mg.carryingConceptId) && !arena.thrown;
      if (carrying && !this.carriedVisual) {
        const c = CULTURE_GLYPHS.find((x) => x.id === mg.carryingConceptId);
        this.carriedVisual = this.scene.add.image(px, py - 36, 'stone_sacred').setDepth(14).setTint(c?.colorHex ?? 0xffffff);
      } else if (!carrying && this.carriedVisual) {
        this.carriedVisual.destroy();
        this.carriedVisual = null;
      }
      this.carriedVisual?.setPosition(px, py - 36);
      const t = arena.thrown;
      if (t && !this.thrownVisual) this.thrownVisual = this.scene.add.image(t.x, t.y, 'stone_sacred').setDepth(14).setScale(1.2);
      if (!t && this.thrownVisual) {
        this.thrownVisual.destroy();
        this.thrownVisual = null;
      }
      if (t && this.thrownVisual) {
        this.thrownVisual.setPosition(t.x, t.y);
        this.thrownVisual.rotation = t.traveled * 0.032;
      }
    }
  }
}
