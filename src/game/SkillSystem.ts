import Phaser from 'phaser';
import type { SkillId } from '../data/skillCatalog';
import { KnightSim, type WaveOpts } from '../sim/classes/knight';
import type { ClassCtx } from '../sim/classes/types';

export type { WaveOpts } from '../sim/classes/knight';

/** Lo que la vista de habilidades necesita de la escena de juego. */
export interface SkillHost {
  scene: Phaser.Scene;
  player: Phaser.Physics.Arcade.Sprite;
  /** v0.11.3: la lógica vive en la simulación y recibe este contexto. */
  ctx: ClassCtx;
  aimAngle(): number;
}

/**
 * Las 4 habilidades del caballero (`habilidades.md`):
 *  Q Embiste Lineal · R Sierra Remota · F Tajo de Onda Cargada (mantener) · X Juicio de Sobrecarga.
 * v0.11.3: la lógica está en `sim/classes/knight.ts` (`KnightSim`); esto es la VISTA: dibuja la
 * sierra, las ondas, la carga del Tajo y el área del Juicio leyendo el estado de la simulación.
 * Los efectos de un instante (chispas, sonidos, anillos) llegan como eventos `classFx`.
 */
export class SkillSystem {
  readonly sim: KnightSim;
  private saw: Phaser.GameObjects.Image | null = null;
  private readonly waves = new Map<number, Phaser.GameObjects.Image>();
  private tajoGfx: Phaser.GameObjects.Graphics | null = null;
  private juicioGfx: Phaser.GameObjects.Graphics | null = null;

  constructor(private readonly host: SkillHost) {
    this.sim = new KnightSim(host.ctx);
  }

  // ----------------------------- consultas (delegan en la simulación) -----------------------------
  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  isSwordAway(): boolean {
    return this.sim.isSwordAway();
  }

  isLockingMovement(): boolean {
    return this.sim.isLockingMovement();
  }

  isInvulnerable(): boolean {
    return this.sim.isInvulnerable();
  }

  isChargingTajo(): boolean {
    return this.sim.tajoCharging;
  }

  tajoChargeRatio(): number {
    return this.sim.tajoChargeRatio();
  }

  tryCast(id: SkillId): void {
    this.sim.tryCast(id);
  }

  releaseTajo(): void {
    this.sim.releaseTajo();
  }

  /** Onda a ras del suelo (Tajo y atributo ONDA_FINAL de la espada maestra). */
  spawnWave(x: number, y: number, angle: number, opts: WaveOpts): void {
    this.sim.spawnWave(x, y, angle, opts);
  }

  step(dtMs: number): void {
    this.sim.step(dtMs);
  }

  /** Limpia todo al cambiar de sala. */
  clear(): void {
    this.sim.clear();
    this.saw?.destroy();
    this.saw = null;
    for (const img of this.waves.values()) img.destroy();
    this.waves.clear();
    this.tajoGfx?.destroy();
    this.tajoGfx = null;
    this.juicioGfx?.destroy();
    this.juicioGfx = null;
  }

  // ----------------------------- dibujo -----------------------------
  render(delta: number): void {
    const { scene, player: p } = this.host;
    const sim = this.sim;

    // Sierra
    if (sim.saw) {
      if (!this.saw) this.saw = scene.add.image(sim.saw.x, sim.saw.y, 'sword_pixel').setDepth(12).setScale(1.3);
      this.saw.setPosition(sim.saw.x, sim.saw.y);
      this.saw.rotation += delta * 0.03;
    } else if (this.saw) {
      this.saw.destroy();
      this.saw = null;
    }

    // Ondas: las que terminaron se desvanecen (ya no hacen daño)
    const alive = new Set<number>();
    for (const w of sim.waves) {
      alive.add(w.id);
      let img = this.waves.get(w.id);
      if (!img) {
        img = scene.add
          .image(w.x, w.y, 'fx_wave')
          .setRotation(w.angle)
          .setDepth(12)
          .setScale(w.scale)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.waves.set(w.id, img);
      }
      img.setPosition(w.x, w.y);
    }
    for (const [id, img] of this.waves) {
      if (alive.has(id)) continue;
      this.waves.delete(id);
      scene.tweens.add({ targets: img, alpha: 0, scaleX: img.scaleX * 1.25, duration: 180, onComplete: () => img.destroy() });
    }

    // Carga del Tajo
    if (sim.tajoCharging) {
      if (!this.tajoGfx) this.tajoGfx = scene.add.graphics().setDepth(12);
      const r = sim.tajoChargeRatio();
      const g = this.tajoGfx;
      g.clear();
      g.lineStyle(3, r >= 1 ? 0xfde047 : 0x38bdf8, 0.9);
      g.strokeCircle(p.x, p.y, 20 + 22 * r);
      const a = this.host.aimAngle();
      g.lineStyle(2, 0x7dd3fc, 0.5);
      g.lineBetween(p.x, p.y, p.x + Math.cos(a) * (60 + 80 * r), p.y + Math.sin(a) * (60 + 80 * r));
    } else if (this.tajoGfx) {
      this.tajoGfx.destroy();
      this.tajoGfx = null;
    }

    // Área del Juicio
    if (sim.juicioMs > 0) {
      if (!this.juicioGfx) this.juicioGfx = scene.add.graphics().setDepth(12);
      const g = this.juicioGfx;
      g.clear();
      g.fillStyle(0xfacc15, 0.12);
      g.fillCircle(sim.juicioX, sim.juicioY, sim.juicioRange);
      g.lineStyle(3, 0xfde047, 0.85);
      g.strokeCircle(sim.juicioX, sim.juicioY, sim.juicioRange + Math.sin(scene.time.now * 0.02) * 6);
    } else if (this.juicioGfx) {
      this.juicioGfx.destroy();
      this.juicioGfx = null;
    }
  }
}
