import { STATUS_TAG } from '../rules/status';
import Phaser from 'phaser';
import { getRomanSlotWorldPos } from './roomGeometry';
import { FinalBossArena } from './FinalBossArena';
import type { BossState, SafeZonesMinigameState } from '../rules/bossRules';
import type { FloorBossProfile } from '../rules/dungeonGenerator';
import {
  bossAlive,
  bossCarryingStone,
  bossInteract,
  bossOverlaps,
  bossProjectile,
  bossSwordArc,
  bossThrowStone,
  damageBoss,
  isFinalMinigameActive,
  meleeSlashRadius,
  resetBossSwing
} from '../sim/boss/bossSim';
import { SAFE_ZONE_R, safeZoneProgress } from '../sim/boss/minigames';
import {
  CLAVA_HEAD_YS,
  CLAVA_LEFT_X,
  CLAVA_RIGHT_X,
  JET_WARN_MS,
  JUMP_WAVE_R,
  PILLAR_R,
  TURRET_R,
  degolladorHidden,
  degolladorPhase
} from '../sim/boss/degollador';
import { TURRET_HITS } from '../rules/miniBossRules';
import { ApaecView } from './ApaecView';
import { IncaView } from './IncaView';
import { SpheresView } from './SpheresView';
import { TejedoraView } from './TejedoraView';
import type { BossFx, SimBoss } from '../sim/boss/types';
import { destroyEnemyBulletsInCircle } from '../sim/enemySim';
import type { SimPlayer } from '../sim/player/playerSim';
import type { SimWorld } from '../sim/world';
import { ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from './roomGeometry';

/** Dibujo de cada jefe de piso. */
const BOSS_TEXTURES: Partial<Record<FloorBossProfile['archetypeId'], string>> = {
  DEGOLLADOR_CHAVIN: 'boss_degollador',
  TEJEDORA_PARACAS: 'boss_tejedora',
  AI_APAEC: 'boss_apaec_cangrejo',
  INCA_OBSIDIANA: 'boss_inca'
};

/**
 * Vista del jefe. Desde la v0.11.5 el jefe vive en la simulación (`sim/boss/`): patrones,
 * zonas de peligro, escudos, minijuegos y la arena del Amaru. Esto dibuja el sprite, el anillo
 * del escudo, lo telegrafiado, las zonas, los orbes y las etiquetas, y convierte los eventos
 * `bossFx` en sonido, avisos y destellos. Las balas del jefe las dibuja `EnemySystem`.
 */
export class BossSystem {
  private scene: Phaser.Scene;
  public sprite: Phaser.GameObjects.Image | null = null;

  private arenaGfx: Phaser.GameObjects.Graphics | null = null;
  private shieldGfx: Phaser.GameObjects.Graphics | null = null;
  private hazardGfx: Phaser.GameObjects.Graphics | null = null;
  private mgObjects: Phaser.GameObjects.GameObject[] = [];
  private drawnMgVersion = -1;
  private finalArena: FinalBossArena;
  /** v0.27.0: las 6 Cabezas Clavas de las paredes (Degollador, fases 3 y 4). */
  private clavaHeads: Phaser.GameObjects.Image[] = [];
  /** v0.27.1: hilos, esferas y carriles de la Tejedora. */
  private tejedora: TejedoraView | null = null;
  /** v0.27.2: postura, olas y órbita de Ai Apaec. */
  private apaec: ApaecView | null = null;
  /** v0.27.2: Lluvia de Esferas (la usan varios minijefes). */
  private spheres: SpheresView | null = null;
  /** v0.27.3: muros, haces, Óptica y Láser del Inca. */
  private inca: IncaView | null = null;
  private drawnBoss = '';

  constructor(
    scene: Phaser.Scene,
    private readonly world: () => SimWorld,
    private readonly player: () => SimPlayer
  ) {
    this.scene = scene;
    this.finalArena = new FinalBossArena(scene);
  }

  private get boss(): SimBoss | null {
    return this.world().boss;
  }

  /** Estado del jefe (HUD, depuración). */
  get state(): BossState | null {
    return this.boss?.state ?? null;
  }

  get profile(): FloorBossProfile | null {
    return this.boss?.profile ?? null;
  }

  /** Borra el dibujo (la partida ya quitó al jefe al cambiar de sala). */
  clear(): void {
    this.destroyVisuals();
  }

  private destroyVisuals(): void {
    this.clearMinigameVisuals();
    this.finalArena.clear();
    this.hazardGfx?.destroy();
    this.hazardGfx = null;
    this.arenaGfx?.destroy();
    this.arenaGfx = null;
    this.shieldGfx?.destroy();
    this.shieldGfx = null;
    for (const h of this.clavaHeads) h.destroy();
    this.clavaHeads = [];
    this.tejedora?.destroy();
    this.tejedora = null;
    this.apaec?.destroy();
    this.apaec = null;
    this.spheres?.destroy();
    this.spheres = null;
    this.inca?.destroy();
    this.inca = null;
    this.sprite?.destroy();
    this.sprite = null;
  }

  private clearMinigameVisuals(): void {
    for (const o of this.mgObjects) {
      this.scene.tweens.killTweensOf(o);
      o.destroy();
    }
    this.mgObjects = [];
    this.drawnMgVersion = -1;
  }

  /** v0.12.0: el jefe ya lo puso la partida al entrar (`enterMatchRoom`); aquí su dibujo. */
  attachBoss(profile: FloorBossProfile): void {
    this.destroyVisuals();
    this.drawnBoss = profile.archetypeId;
    const b = this.world().boss;
    if (!b) return;
    this.arenaGfx = this.scene.add.graphics().setDepth(2);
    this.shieldGfx = this.scene.add.graphics().setDepth(11);
    this.hazardGfx = this.scene.add.graphics().setDepth(3);
    const texKey = profile.isFinal ? 'boss_amaru' : (BOSS_TEXTURES[profile.archetypeId] ?? 'boss_amaru');
    this.sprite = this.scene.add.image(b.body.x, b.body.y, texKey).setDepth(10);
    if (profile.miniBoss) this.spheres = new SpheresView(this.scene);
    if (profile.archetypeId === 'INCA_OBSIDIANA') this.inca = new IncaView(this.scene);
    if (profile.archetypeId === 'AI_APAEC') this.apaec = new ApaecView(this.scene, this.sprite);
    if (profile.archetypeId === 'TEJEDORA_PARACAS') this.tejedora = new TejedoraView(this.scene);
    if (profile.archetypeId === 'DEGOLLADOR_CHAVIN') {
      for (const x of [CLAVA_LEFT_X, CLAVA_RIGHT_X]) {
        for (const y of CLAVA_HEAD_YS) {
          this.clavaHeads.push(this.scene.add.image(x, y, 'clava_head').setDepth(4).setFlipX(x === CLAVA_RIGHT_X).setVisible(false));
        }
      }
    }
  }

  // ----------------------------- golpes y acciones (los decide la simulación) -----------------------------
  resetSwingFlags(): void {
    resetBossSwing(this.world());
  }

  isCarryingStone(): boolean {
    return bossCarryingStone(this.world());
  }

  throwStone(fromX: number, fromY: number, angle: number): void {
    bossThrowStone(this.world(), fromX, fromY, angle);
  }

  /** Tecla E en la arena final (agarrar piedras). Devuelve true si la consumió. */
  handleInteract(p: SimPlayer = this.player()): boolean {
    return bossInteract(this.world(), p);
  }

  /** Depuración [F8]: fuerza el siguiente bloqueo (o resuelve el minijuego activo). */
  handlePlayerSwordArc(x: number, y: number, radius: number, damage: number): boolean {
    return bossSwordArc(this.world(), x, y, radius, damage);
  }

  handlePlayerProjectile(x: number, y: number, radius: number, damage: number): boolean {
    return bossProjectile(this.world(), x, y, radius, damage);
  }

  destroyBulletsInCircle(x: number, y: number, r: number): number {
    return destroyEnemyBulletsInCircle(this.world(), x, y, r);
  }

  bossOverlaps(x: number, y: number, r: number): boolean {
    return bossOverlaps(this.world(), x, y, r);
  }

  damageBossDirect(amount: number): boolean {
    return damageBoss(this.world(), amount);
  }

  isAlive(): boolean {
    return Boolean(bossAlive(this.world()));
  }

  /** El jefe cayó (evento `bossDefeated`): se va su dibujo. */
  onDefeated(): void {
    this.destroyVisuals();
  }

  // ----------------------------- efectos -----------------------------
  /** Un efecto cosmético del jefe. Devuelve el aviso o el sonido para que los haga la escena. */
  handleFx(fx: BossFx): void {
    const s = this.sprite;
    switch (fx.k) {
      case 'hit': {
        if (!s) return;
        s.setTintFill(0xffffff);
        this.scene.time.delayedCall(75, () => {
          if (s.active) s.clearTint();
        });
        const pop = this.scene.add
          .text(s.x + Phaser.Math.Between(-20, 20), s.y - 42, `-${fx.amount}`, {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: fx.vulnerable ? '20px' : '15px',
            fontStyle: 'bold',
            color: fx.vulnerable ? '#fde047' : '#ffffff'
          })
          .setOrigin(0.5)
          .setDepth(15);
        this.scene.tweens.add({ targets: pop, y: pop.y - 28, alpha: 0, duration: 480, onComplete: () => pop.destroy() });
        return;
      }
      case 'slash': {
        const arc = this.scene.add.graphics().setDepth(13);
        arc.lineStyle(10, 0xfda4af, 0.95);
        arc.beginPath();
        arc.arc(fx.x, fx.y, fx.r, fx.angle - 0.95, fx.angle + 0.95, false);
        arc.strokePath();
        this.scene.tweens.add({ targets: arc, alpha: 0, duration: 210, onComplete: () => arc.destroy() });
        return;
      }
      case 'boom': {
        const boom = this.scene.add.circle(fx.x, fx.y, 12, fx.color, 0.7).setDepth(12);
        this.scene.tweens.add({ targets: boom, scale: 3, alpha: 0, duration: 200, onComplete: () => boom.destroy() });
        return;
      }
      case 'crumble':
        this.finalArena.crumble(fx.slot);
        return;
      default:
        return;
    }
  }

  // ----------------------------- dibujo -----------------------------
  /** Dibuja al jefe tal como lo dejó el último paso (interpolado con `alpha`). */
  render(alpha: number): void {
    const b = bossAlive(this.world());
    if (!b || !this.sprite) return;
    // v0.27.1: la depuración puede cambiar de jefe sin salir de la sala
    if (this.drawnBoss !== b.profile.archetypeId) this.attachBoss(b.profile);
    const s = this.sprite;
    s.setPosition(b.prevX + (b.body.x - b.prevX) * alpha, b.prevY + (b.body.y - b.prevY) * alpha);
    const now = this.scene.time.now;
    const p = this.player().body;
    const arena = this.arenaGfx;
    const shield = this.shieldGfx;
    arena?.clear();
    shield?.clear();
    this.drawHazards(b, now);

    const st = b.state;
    if (st.phase === 'SHIELDED_MINIGAME' && isFinalMinigameActive(b)) {
      shield?.lineStyle(5, 0x84cc16, 0.9);
      shield?.strokeCircle(s.x, s.y, 54 + Math.sin(now * 0.01) * 4);
    } else if (st.phase === 'SHIELDED_MINIGAME') {
      shield?.lineStyle(4, 0x38bdf8, 0.9);
      shield?.strokeCircle(s.x, s.y, 46 + Math.sin(now * 0.01) * 4);
      const mg = st.activeMinigame;
      if (mg?.kind === 'SAFE_ZONES_3_STEPS') this.drawSafeZones(mg);
    } else if (st.phase === 'VULNERABLE') {
      shield?.lineStyle(3, 0xfacc15, 0.9);
      shield?.strokeCircle(s.x, s.y, 42);
    } else if (st.phase === 'COMBAT' && b.status.has(STATUS_TAG.stunned)) {
      // v0.18.1: aturdido por el mazazo en línea (estrellas que giran)
      for (let i = 0; i < 3; i++) {
        const a = now * 0.006 + (i * Math.PI * 2) / 3;
        shield?.fillStyle(0xfde047, 0.95);
        shield?.fillCircle(s.x + Math.cos(a) * 26, s.y - 46 + Math.sin(a) * 7, 4);
      }
    } else if (st.phase === 'COMBAT' && arena) {
      // Ataques telegrafiados
      if (b.pattern === 'MELEE_SLASH') {
        arena.fillStyle(b.profile.accentHex, 0.24);
        arena.slice(s.x, s.y, meleeSlashRadius(b), b.aimAngle - 0.95, b.aimAngle + 0.95, false);
        arena.fillPath();
      } else if (b.pattern === 'DASH' && !b.dashActive) {
        arena.lineStyle(6, 0xef4444, 0.55);
        arena.lineBetween(s.x, s.y, s.x + b.dashDirX * 360, s.y + b.dashDirY * 360);
      } else if (b.pattern === 'TRAIL_DASH' && !b.dashActive) {
        arena.lineStyle(8, 0xf97316, 0.5);
        arena.lineBetween(s.x, s.y, s.x + b.dashDirX * 420, s.y + b.dashDirY * 420);
      }
    }

    // v0.18.1: vulnerable por el mazazo en línea: anillo morado
    if (b.status.has(STATUS_TAG.vulnerable)) {
      shield?.lineStyle(3, 0xc084fc, 0.85);
      shield?.strokeCircle(s.x, s.y, b.body.r + 10 + Math.sin(now * 0.012) * 2);
    }
    this.tejedora?.render(b, now);
    this.apaec?.render(b, now);
    this.spheres?.render(b, now);
    this.inca?.render(b, s.x, s.y, now);
    if (b.profile.archetypeId === 'DEGOLLADOR_CHAVIN') this.drawMiniBoss(b, now);
    if (this.drawnMgVersion !== b.mgVersion) this.rebuildMinigameVisuals(b);
    this.finalArena.render(st, b.arena, p.x, p.y);
  }

  /** v0.27.0: lo propio del Degollador: salto, embestida telegrafiada, cabezas, torretas y pilares. */
  private drawMiniBoss(b: SimBoss, now: number): void {
    const s = this.sprite;
    const g = this.arenaGfx;
    if (!s || !g) return;
    const st = b.state;
    const hidden = degolladorHidden(b);
    s.setAlpha(hidden ? 0.08 : 1);
    // En el aire no se ve su anillo (escudo, vulnerable)
    if (hidden) this.shieldGfx?.clear();
    if (b.mark) {
      const pulse = 0.2 + 0.15 * Math.sin(now * 0.025);
      g.fillStyle(0xf59e0b, pulse);
      g.fillCircle(b.mark.x, b.mark.y, JUMP_WAVE_R);
      g.lineStyle(3, 0xf59e0b, 0.9);
      g.strokeCircle(b.mark.x, b.mark.y, JUMP_WAVE_R);
    }
    if (st.phase === 'SHIELDED_MINIGAME' && b.pattern === 'DASH' && !b.dashActive) {
      g.lineStyle(7, 0xef4444, 0.6);
      g.lineBetween(s.x, s.y, s.x + b.dashDirX * 520, s.y + b.dashDirY * 520);
    }
    // Cabezas Clavas: se encienden en la fase 3; las que van a disparar brillan antes
    const jets = degolladorPhase(st) >= 3;
    this.clavaHeads.forEach((h, i) => {
      h.setVisible(jets);
      const lane = b.jetLanes[i < 3 ? 0 : 1];
      const armed = jets && b.jetLanes.length > 0 && lane === i % 3 && b.jetMs <= JET_WARN_MS;
      if (armed) {
        h.setTint(0xfb923c);
        g.fillStyle(0xef4444, 0.25 + 0.2 * Math.sin(now * 0.03));
        const x0 = i < 3 ? h.x : h.x - 220;
        g.fillRect(x0, h.y - 9, 220, 18);
      } else h.clearTint();
    });
    const mg = st.phase === 'SHIELDED_MINIGAME' ? st.activeMinigame : null;
    if (mg?.kind === 'TORRETAS') {
      mg.turrets.forEach((t, i) => {
        if (t.destroyed) return;
        if (mg.armed.includes(i) && mg.fireTimerMs <= 650) {
          g.fillStyle(0xef4444, 0.3 + 0.25 * Math.sin(now * 0.04));
          g.fillCircle(t.x, t.y, TURRET_R + 10);
        }
        g.lineStyle(3, t.glyph.colorHex, 0.95);
        g.strokeCircle(t.x, t.y, TURRET_R + 4);
        for (let k = 0; k < TURRET_HITS; k++) {
          g.fillStyle(k < t.hp ? 0xfde047 : 0x334155, 1);
          g.fillCircle(t.x - 10 + k * 10, t.y + TURRET_R + 10, 3);
        }
      });
    } else if (mg?.kind === 'PILARES') {
      for (const p of mg.pillars) {
        if (p.broken) continue;
        g.lineStyle(3, p.glyph.colorHex, 0.9);
        g.strokeCircle(p.x, p.y + 6, PILLAR_R + 4);
      }
    }
  }

  private drawHazards(b: SimBoss, now: number): void {
    const g = this.hazardGfx;
    if (!g) return;
    g.clear();
    for (const z of b.hazards) {
      if (!z.detonated) {
        const pulse = 0.18 + 0.12 * Math.sin(now * 0.02);
        g.fillStyle(z.color, pulse);
        g.lineStyle(2, z.color, 0.9);
        if (z.shape === 'circle') {
          g.fillCircle(z.x, z.y, z.r);
          g.strokeCircle(z.x, z.y, z.r);
        } else {
          g.fillRect(z.x, z.y, z.w, z.h);
          g.strokeRect(z.x, z.y, z.w, z.h);
        }
      } else {
        g.fillStyle(0xf97316, 0.42);
        g.fillCircle(z.x, z.y, z.r);
      }
    }
  }

  private drawSafeZones(mg: SafeZonesMinigameState): void {
    const gfx = this.arenaGfx;
    if (!gfx) return;
    const progress = safeZoneProgress(mg);
    gfx.fillStyle(0xdc2626, 0.14 + progress * 0.34);
    gfx.fillRect(ROOM_INNER_X, ROOM_INNER_Y, ROOM_INNER_W, ROOM_INNER_H);
    gfx.lineStyle(3, 0xf87171, 0.85);
    gfx.strokeRect(ROOM_INNER_X + 2, ROOM_INNER_Y + 2, ROOM_INNER_W - 4, ROOM_INNER_H - 4);
    if (mg.step === 1 || mg.step === 2) {
      for (const z of mg.zones) {
        const pos = getRomanSlotWorldPos(z.slot);
        gfx.fillStyle(0x1e293b, 0.92);
        gfx.fillCircle(pos.x, pos.y, SAFE_ZONE_R - 2);
        gfx.lineStyle(3, z.seal.colorHex, 0.95);
        gfx.strokeCircle(pos.x, pos.y, SAFE_ZONE_R - 2);
      }
    }
  }

  /** Orbes y etiquetas del minijuego (4 Orbes, zonas seguras, Orbe de Ruptura). */
  private rebuildMinigameVisuals(b: SimBoss): void {
    this.clearMinigameVisuals();
    this.drawnMgVersion = b.mgVersion;
    const mg = b.state.activeMinigame;
    if (!mg || b.state.phase !== 'SHIELDED_MINIGAME') return;
    const scene = this.scene;

    if (mg.kind === 'ORBS_4') {
      for (const orb of b.orbs) {
        const opt = mg.options.find((o) => o.slot === orb.slot);
        if (!opt) continue;
        const spr = scene.add.image(orb.x, orb.y, 'orb_magic').setDepth(9).setTint(opt.seal.colorHex);
        scene.tweens.add({ targets: spr, y: orb.y - 7, yoyo: true, repeat: -1, duration: 620, ease: 'Sine.InOut' });
        const lbl = scene.add
          .text(orb.x, orb.y, `${opt.seal.symbol}\n[${opt.slot}]`, {
            fontFamily: 'Segoe UI Symbol, sans-serif',
            fontSize: '16px',
            fontStyle: 'bold',
            align: 'center',
            color: '#ffffff',
            stroke: '#0f172a',
            strokeThickness: 4
          })
          .setOrigin(0.5)
          .setDepth(10);
        this.mgObjects.push(spr, lbl);
      }
    } else if (mg.kind === 'TORRETAS') {
      for (const t of mg.turrets) {
        const head = scene.add.image(t.x, t.y, 'clava_head').setScale(1.25).setDepth(9).setFlipX(t.side === 'R');
        if (t.destroyed) head.setAlpha(0.25).setTint(0x44403c);
        const lbl = scene.add
          .text(t.x + (t.side === 'L' ? 34 : -34), t.y, `${t.glyph.symbol} ${t.glyph.shortName}`, {
            fontFamily: 'Segoe UI Symbol, sans-serif',
            fontSize: '13px',
            fontStyle: 'bold',
            color: t.destroyed ? '#64748b' : t.glyph.color,
            backgroundColor: '#0f172add',
            padding: { x: 4, y: 2 }
          })
          .setOrigin(t.side === 'L' ? 0 : 1, 0.5)
          .setDepth(10);
        this.mgObjects.push(head, lbl);
      }
    } else if (mg.kind === 'PILARES') {
      for (const p of mg.pillars) {
        const img = scene.add.image(p.x, p.y - 6, 'boss_pillar').setDepth(8);
        if (p.broken) img.setAlpha(0.22).setTint(0x44403c);
        const lbl = scene.add
          .text(p.x, p.y - 52, `${p.glyph.symbol} ${p.glyph.shortName}`, {
            fontFamily: 'Segoe UI Symbol, sans-serif',
            fontSize: '13px',
            fontStyle: 'bold',
            color: p.broken ? '#64748b' : p.glyph.color,
            backgroundColor: '#0f172add',
            padding: { x: 4, y: 2 }
          })
          .setOrigin(0.5)
          .setDepth(10);
        this.mgObjects.push(img, lbl);
      }
    } else if (mg.kind === 'SAFE_ZONES_3_STEPS') {
      if (mg.step === 1 || mg.step === 2) {
        for (const z of mg.zones) {
          const pos = getRomanSlotWorldPos(z.slot);
          const lbl = scene.add
            .text(pos.x, pos.y, `${z.seal.symbol}\nZona ${z.slot}`, {
              fontFamily: 'Segoe UI Symbol, sans-serif',
              fontSize: '19px',
              fontStyle: 'bold',
              align: 'center',
              color: z.seal.color,
              backgroundColor: '#0f172add',
              padding: { x: 6, y: 3 }
            })
            .setOrigin(0.5)
            .setDepth(4);
          this.mgObjects.push(lbl);
        }
      }
      for (const orb of b.orbs) {
        if (orb.slot !== 'RUPTURE') continue;
        const spr = scene.add.image(orb.x, orb.y, 'orb_magic').setScale(1.22).setDepth(10).setTint(0xfde047);
        scene.tweens.add({ targets: spr, scale: 1.38, yoyo: true, repeat: -1, duration: 340 });
        const lbl = scene.add
          .text(orb.x, orb.y - 38, '⚡ ¡GOLPÉAME CON ESPADA!', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '12.5px',
            fontStyle: 'bold',
            color: '#fef08a',
            backgroundColor: '#7c2d12ee',
            padding: { x: 6, y: 2 }
          })
          .setOrigin(0.5)
          .setDepth(11);
        this.mgObjects.push(spr, lbl);
      }
    }
  }
}
