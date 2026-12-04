import Phaser from 'phaser';
import { CULTURE_GLYPHS, ROMAN_SLOTS, type RomanSlot } from '../data/codexData';
import type { BossState } from '../rules/bossRules';
import {
  absorbFinalPolarityOrb,
  conceptMatches,
  deliverFinalRelicOrb,
  finalStoneHitsBoss,
  finalStoneMissed,
  grabFinalStone,
  leaveFinalQuadrants,
  pickFinalRelicOrb,
  stepOnFinalQuadrant,
  toggleFinalTotem,
  validateFinalTotems,
  CRITERION_TEXT,
  type FinalResolution
} from '../rules/finalBossRules';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, getRomanSlotWorldPos } from './roomGeometry';
import { sfx } from './soundFx';

/** Callbacks que el motor del jefe pasa a la arena final. */
export interface FinalArenaCallbacks {
  toast(msg: string): void;
  damagePlayer(amount: number): void;
  /** El minijuego terminó (éxito o fallo): el jefe limpia visuales y cambia de fase. */
  resolved(res: FinalResolution): void;
}

interface PolarityOrb {
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  conceptId: string;
  vx: number;
  vy: number;
  lifeMs: number;
}

const SEAL_POS = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 30 };
const RELIC_SPOTS = [
  { x: ROOM_CENTER_X - 120, y: ROOM_CENTER_Y + 150 },
  { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 150 },
  { x: ROOM_CENTER_X + 120, y: ROOM_CENTER_Y + 150 }
];

function conceptLabel(id: string): string {
  const c = CULTURE_GLYPHS.find((g) => g.id === id);
  return c ? `${c.symbol} ${c.name.replace('Cultura ', '').replace('Imperio ', '')}` : id;
}

/**
 * Visuales e interacción de los 5 minijuegos del Amaru (las reglas viven en finalBossRules.ts):
 *  1 Tótems (espada + sello central) · 2 Cuadrantes (pisar en orden) · 3 Reliquias → pilares (tocar)
 *  4 Polaridad (absorber orbes verdaderos) · 5 Sobrevivir + piedra (E agarrar, clic lanzar).
 */
export class FinalBossArena {
  private scene: Phaser.Scene;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private totemSprites = new Map<RomanSlot, Phaser.GameObjects.Image>();
  private relicSprites = new Map<string, { sprite: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }>();
  private stoneSprites = new Map<RomanSlot, { sprite: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }>();
  private polarityOrbs: PolarityOrb[] = [];
  private polaritySpawnMs = 0;
  private gfx: Phaser.GameObjects.Graphics | null = null;
  private carriedVisual: Phaser.GameObjects.Image | null = null;
  private thrownStone: { sprite: Phaser.GameObjects.Image; vx: number; vy: number; traveled: number } | null = null;
  private builtFor: string | null = null;
  private stoneStageBuilt: string | null = null;
  private swingGuard = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  clear(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    this.totemSprites.clear();
    this.relicSprites.clear();
    this.stoneSprites.clear();
    for (const p of this.polarityOrbs) {
      p.sprite.destroy();
      p.label.destroy();
    }
    this.polarityOrbs = [];
    this.gfx?.destroy();
    this.gfx = null;
    this.carriedVisual?.destroy();
    this.carriedVisual = null;
    this.thrownStone?.sprite.destroy();
    this.thrownStone = null;
    this.builtFor = null;
    this.stoneStageBuilt = null;
  }

  resetSwing(): void {
    this.swingGuard = false;
  }

  isCarryingStone(state: BossState | null): boolean {
    const mg = state?.activeMinigame;
    return Boolean(mg && mg.kind === 'FINAL_STONE' && mg.carryingConceptId && !this.thrownStone);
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

  /** Construye (una sola vez por minijuego) los objetos del minijuego activo. */
  ensureBuilt(state: BossState): void {
    const mg = state.activeMinigame;
    if (!mg || !mg.kind.startsWith('FINAL_')) return;
    const key = `${mg.kind}#${state.triggeredThresholds.filter(Boolean).length}`;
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
        this.scene.tweens.add({ targets: spr, y: spot.y - 6, yoyo: true, repeat: -1, duration: 600 });
        const lbl = this.text(spot.x, spot.y - 30, `${o.relicIcon} ${o.relicName}`, '#fde68a', '12px');
        this.objects.push(spr);
        this.relicSprites.set(o.id, { sprite: spr, label: lbl });
      });
    } else if (mg.kind === 'FINAL_POLARITY') {
      this.polaritySpawnMs = 400;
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

  // ----------------------------- golpes de espada -----------------------------
  /** Devuelve true si el tajo interactuó con algo del minijuego. */
  handleSwordHit(state: BossState, x: number, y: number, r: number, cb: FinalArenaCallbacks): boolean {
    const mg = state.activeMinigame;
    if (!mg || mg.kind !== 'FINAL_TOTEMS' || this.swingGuard) return false;
    for (const t of mg.totems) {
      const p = getRomanSlotWorldPos(t.slot);
      if (Phaser.Math.Distance.Between(x, y, p.x, p.y) <= r + 30) {
        this.swingGuard = true;
        const lit = toggleFinalTotem(state, t.slot);
        this.totemSprites.get(t.slot)?.setTexture(lit ? 'totem_on' : 'totem_off');
        sfx.puzzleStepOk();
        return true;
      }
    }
    if (Phaser.Math.Distance.Between(x, y, SEAL_POS.x, SEAL_POS.y) <= r + 26) {
      this.swingGuard = true;
      const res = validateFinalTotems(state);
      cb.toast(res.success ? '⚡ ¡Tótems correctos! El Amaru queda VULNERABLE.' : `❌ Tótems incorrectos: el Amaru se cura (+${res.healed}).`);
      cb.resolved(res);
      return true;
    }
    return false;
  }

  // ----------------------------- tecla E -----------------------------
  handleInteract(state: BossState, px: number, py: number, cb: FinalArenaCallbacks): boolean {
    const mg = state.activeMinigame;
    if (!mg || mg.kind !== 'FINAL_STONE' || mg.stage !== 'STONES' || mg.carryingConceptId) return false;
    for (const s of mg.stones) {
      if (s.crumbled) continue;
      const p = getRomanSlotWorldPos(s.slot);
      if (Phaser.Math.Distance.Between(px, py, p.x, p.y) > 70) continue;
      const r = grabFinalStone(state, s.slot);
      const vis = this.stoneSprites.get(s.slot);
      if (r.grabbed) {
        sfx.puzzleStepOk();
        vis?.sprite.setVisible(false);
        vis?.label.setVisible(false);
        this.carriedVisual = this.scene.add.image(px, py - 36, 'stone_sacred').setDepth(14).setTint(s.concept.colorHex);
        cb.toast('🗿 ¡Piedra Chavín en mano! Apunta y haz CLIC para lanzarla al Amaru.');
      } else {
        sfx.puzzleFail();
        if (vis) {
          this.scene.tweens.add({ targets: [vis.sprite, vis.label], alpha: 0, duration: 400 });
        }
        cb.damagePlayer(10);
        cb.toast(`💥 La piedra ${conceptLabel(s.concept.id)} se desmorona. Pista: ¿qué cultura esculpió el Lanzón?`);
      }
      return true;
    }
    return false;
  }

  /** Lanza la piedra cargada en la dirección indicada. */
  throwStone(state: BossState, fromX: number, fromY: number, angle: number): void {
    if (!this.isCarryingStone(state)) return;
    this.carriedVisual?.destroy();
    this.carriedVisual = null;
    const spr = this.scene.add.image(fromX, fromY, 'stone_sacred').setDepth(14).setScale(1.2);
    this.thrownStone = { sprite: spr, vx: Math.cos(angle) * 620, vy: Math.sin(angle) * 620, traveled: 0 };
    sfx.dash();
  }

  // ----------------------------- bucle -----------------------------
  update(
    state: BossState,
    deltaMs: number,
    px: number,
    py: number,
    bossX: number,
    bossY: number,
    cb: FinalArenaCallbacks
  ): void {
    const mg = state.activeMinigame;
    if (!mg || !mg.kind.startsWith('FINAL_')) {
      if (this.builtFor) this.clear();
      return;
    }
    this.ensureBuilt(state);
    const g = this.gfx;
    g?.clear();

    if (mg.kind === 'FINAL_QUADRANTS') {
      let inside: RomanSlot | null = null;
      for (const q of mg.quadrants) {
        const p = getRomanSlotWorldPos(q.slot);
        const done = mg.expected.slice(0, mg.progress).includes(q.slot);
        g?.fillStyle(done ? 0x22c55e : 0x1e293b, done ? 0.55 : 0.85);
        g?.fillCircle(p.x, p.y, 62);
        g?.lineStyle(3, q.concept.colorHex, 0.95);
        g?.strokeCircle(p.x, p.y, 62);
        if (Phaser.Math.Distance.Between(px, py, p.x, p.y) <= 62) inside = q.slot;
      }
      if (inside) {
        const r = stepOnFinalQuadrant(state, inside);
        if (!r.ignored) {
          if (r.success) {
            sfx.puzzleSolved();
            cb.toast('⚡ ¡Orden correcto! El Amaru queda VULNERABLE.');
            cb.resolved(r);
          } else if (r.failed) {
            sfx.puzzleFail();
            cb.toast(`❌ Demasiados errores: el Amaru se cura (+${r.healed}).`);
            cb.resolved(r);
          } else if (r.correctStep) {
            sfx.puzzleStepOk();
          } else if (r.reset) {
            sfx.puzzleFail();
            this.scene.cameras.main.shake(120, 0.006);
            cb.toast(`↩️ Orden incorrecto: la secuencia se reinicia (${mg.mistakes}/${mg.maxMistakes} errores).`);
          }
        }
      } else {
        leaveFinalQuadrants(state);
      }
    } else if (mg.kind === 'FINAL_ORBS_PILLARS') {
      // Orbe cargado sigue al jugador
      for (const o of mg.orbs) {
        const vis = this.relicSprites.get(o.id);
        if (!vis) continue;
        if (o.delivered) {
          vis.sprite.setVisible(false);
          vis.label.setVisible(false);
          continue;
        }
        if (mg.carriedOrbId === o.id) {
          this.scene.tweens.killTweensOf(vis.sprite);
          vis.sprite.setPosition(px, py - 34);
          vis.label.setPosition(px, py - 60);
        } else if (!mg.carriedOrbId && Phaser.Math.Distance.Between(px, py, vis.sprite.x, vis.sprite.y) < 30) {
          if (pickFinalRelicOrb(state, o.id)) {
            sfx.pickup();
            cb.toast(`${o.relicIcon} Llevas: ${o.relicName}. ¿A qué cultura pertenece?`);
          }
        }
      }
      if (mg.carriedOrbId) {
        for (const pl of mg.pillars) {
          const p = getRomanSlotWorldPos(pl.slot);
          if (Phaser.Math.Distance.Between(px, py, p.x, p.y) < 52) {
            const carried = mg.orbs.find((o) => o.id === mg.carriedOrbId)!;
            const r = deliverFinalRelicOrb(state, pl.slot);
            if (r.correctDelivery) {
              sfx.puzzleStepOk();
              cb.toast(`✔ ${carried.relicName} → ${conceptLabel(pl.concept.id)}. (${mg.delivered}/${mg.needed})`);
            } else {
              sfx.puzzleFail();
              this.scene.cameras.main.shake(150, 0.008);
              cb.toast(`❌ ${carried.relicName} NO es de ${conceptLabel(pl.concept.id)}: el Amaru se cura (+${r.healedWrong}).`);
              // El orbe vuelve a su sitio
              const idx = mg.orbs.indexOf(carried);
              const spot = RELIC_SPOTS[idx % RELIC_SPOTS.length];
              const vis = this.relicSprites.get(carried.id);
              vis?.sprite.setPosition(spot.x, spot.y);
              vis?.label.setPosition(spot.x, spot.y - 30);
              // Pequeño retroceso para no recogerlo al instante
            }
            if (r.success) cb.resolved(r);
            break;
          }
        }
      }
    } else if (mg.kind === 'FINAL_POLARITY') {
      this.polaritySpawnMs -= deltaMs;
      if (this.polaritySpawnMs <= 0 && this.polarityOrbs.length < 7) {
        this.polaritySpawnMs = 850;
        // ~50% verdaderos para que siempre haya material suficiente
        const good = CULTURE_GLYPHS.filter((c) => conceptMatches(c, mg.criterion));
        const bad = CULTURE_GLYPHS.filter((c) => !conceptMatches(c, mg.criterion));
        const concept = Math.random() < 0.5 ? Phaser.Utils.Array.GetRandom(good) : Phaser.Utils.Array.GetRandom(bad);
        const a = Math.random() * Math.PI * 2;
        const sprite = this.scene.add.image(bossX, bossY + 20, 'orb_magic').setDepth(9).setTint(concept.colorHex);
        const label = this.scene.add
          .text(bossX, bossY, concept.symbol, {
            fontFamily: 'Segoe UI Symbol, sans-serif',
            fontSize: '15px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#0f172a',
            strokeThickness: 4
          })
          .setOrigin(0.5)
          .setDepth(10);
        this.polarityOrbs.push({ sprite, label, conceptId: concept.id, vx: Math.cos(a) * 95, vy: Math.abs(Math.sin(a)) * 95 + 25, lifeMs: 7000 });
      }
      for (const o of [...this.polarityOrbs]) {
        o.lifeMs -= deltaMs;
        o.sprite.x += (o.vx * deltaMs) / 1000;
        o.sprite.y += (o.vy * deltaMs) / 1000;
        if (o.sprite.x < ROOM_INNER_X + 20 || o.sprite.x > ROOM_INNER_X + ROOM_INNER_W - 20) o.vx *= -1;
        if (o.sprite.y < ROOM_INNER_Y + 20 || o.sprite.y > ROOM_INNER_Y + ROOM_INNER_H - 20) o.vy *= -1;
        o.label.setPosition(o.sprite.x, o.sprite.y);
        let remove = o.lifeMs <= 0;
        if (!remove && Phaser.Math.Distance.Between(px, py, o.sprite.x, o.sprite.y) < 26) {
          remove = true;
          const r = absorbFinalPolarityOrb(state, o.conceptId);
          if (r.correctOrb) {
            sfx.pickup();
          } else {
            sfx.puzzleFail();
            cb.damagePlayer(r.punishDamage);
            cb.toast(`❌ ${conceptLabel(o.conceptId)} no es una cultura ${CRITERION_TEXT[mg.criterion]}: pierdes una carga.`);
          }
          if (r.success) {
            cb.toast('⚡ ¡Polaridad completa! El Amaru queda VULNERABLE.');
            cb.resolved(r);
            return;
          }
        }
        if (remove) {
          o.sprite.destroy();
          o.label.destroy();
          this.polarityOrbs = this.polarityOrbs.filter((x) => x !== o);
        }
      }
    } else if (mg.kind === 'FINAL_STONE') {
      if (this.carriedVisual) this.carriedVisual.setPosition(px, py - 36);
      if (this.thrownStone) {
        const t = this.thrownStone;
        const dx = (t.vx * deltaMs) / 1000;
        const dy = (t.vy * deltaMs) / 1000;
        t.sprite.x += dx;
        t.sprite.y += dy;
        t.sprite.rotation += deltaMs * 0.02;
        t.traveled += Math.hypot(dx, dy);
        if (Phaser.Math.Distance.Between(t.sprite.x, t.sprite.y, bossX, bossY) < 50) {
          t.sprite.destroy();
          this.thrownStone = null;
          this.scene.cameras.main.shake(300, 0.02);
          const r = finalStoneHitsBoss(state);
          cb.toast('🗿💥 ¡La piedra Chavín golpea al Amaru! ¡Último sello roto: VULNERABLE!');
          cb.resolved(r);
          return;
        }
        if (t.traveled > 700 || t.sprite.x < ROOM_INNER_X || t.sprite.x > ROOM_INNER_X + ROOM_INNER_W || t.sprite.y < ROOM_INNER_Y || t.sprite.y > ROOM_INNER_Y + ROOM_INNER_H) {
          t.sprite.destroy();
          this.thrownStone = null;
          finalStoneMissed(state);
          // La piedra reaparece en su base
          for (const s of mg.stones) {
            if (s.concept.id === mg.correctConceptId) {
              const vis = this.stoneSprites.get(s.slot);
              vis?.sprite.setVisible(true);
              vis?.label.setVisible(true);
            }
          }
          cb.toast('🗿 Fallaste el lanzamiento: la piedra volvió a su base. ¡Otra vez [E]!');
        }
      }
    }
  }

  /** Todos los slots romanos (para depuración y consistencia). */
  static slots(): RomanSlot[] {
    return ROMAN_SLOTS;
  }
}
