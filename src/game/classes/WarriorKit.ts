import type Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { SkillId } from '../../data/skillCatalog';
import { STATUS_TAG } from '../../rules/status';
import type { WarriorKitSim } from '../../sim/classes/warrior/kit';
import type { ClassKit, ClassKitHost, ClassKitHud } from './types';

const C = BALANCE.warrior.champi;
const S = BALANCE.warrior.slam;
const SP = BALANCE.warrior.spin;
const J = BALANCE.warrior.salto;
/** Altura máxima del salto en la vista (px). */
const JUMP_HEIGHT = 80;

/**
 * v0.18.0: GUERRERO INCA (`mejoras/Guerrero inca.md`). La lógica es del kit de la partida
 * (`WarriorKitSim`); esta vista dibuja el champi en la mano: un mango de madera con la cabeza
 * estrellada de bronce. Durante un mazazo la cabeza barre de derecha a izquierda (el arco lo
 * dibuja el efecto `maceArc`). v0.18.1: mientras se prepara el mazazo en línea, el champi sube
 * y se marca la línea que va a golpear. v0.18.2: en furia, un aura roja; sobre los enemigos que él
 * provocó, una marca roja. v0.18.3: el giro marca su radio mientras se prepara y el champi da la
 * vuelta (el barrido lo dibuja el efecto `maceSpin`). v0.18.4: el daño acumulado se ve en la
 * ranura del Castigo y su onda es el efecto `castigoWave`. v0.18.5: en el Salto, el sprite sube y
 * baja en parábola sobre su sombra, se marca dónde caerá, y la caída es el efecto `saltoImpact`.
 */
export class WarriorKit implements ClassKit {
  readonly classId = 'guerrero' as const;
  private readonly sim: WarriorKitSim;
  private readonly champiGfx: Phaser.GameObjects.Graphics;
  private readonly lineGfx: Phaser.GameObjects.Graphics;
  private readonly furyGfx: Phaser.GameObjects.Graphics;

  constructor(private readonly host: ClassKitHost) {
    this.sim = host.simKit as WarriorKitSim;
    this.champiGfx = host.scene.add.graphics();
    this.lineGfx = host.scene.add.graphics().setDepth(4);
    this.furyGfx = host.scene.add.graphics().setDepth(14);
  }

  render(): void {
    const p = this.host.sprite;
    const st = this.host.state;
    const g = this.champiGfx;
    g.clear();
    g.setVisible(p.visible);
    const k = this.sim.sim;
    this.drawSlamLine(k.slamWindupMs, k.slamAngle);
    this.drawCracks();
    this.drawSpinRing(k.spinWindupMs, k.spinRadius);
    this.drawJump();
    this.drawFury(k.furyMs);
    // Ángulo del mango: en reposo, hacia donde apunta y algo a la derecha; en un mazazo, barre
    // de +arco a −arco alrededor de la dirección del golpe
    let a = this.host.aimAngle() + 0.9;
    let reach = 30;
    if (k.spinWindupMs > 0) {
      // Giro, preparación: el champi se lleva hacia atrás, a la izquierda
      const t = 1 - k.spinWindupMs / SP.windupMs;
      a = this.host.aimAngle() + Math.PI * (0.6 + 0.4 * t);
      reach = 30 + 6 * t;
    } else if (k.spinStrikeMs > 0) {
      // Giro: la cabeza da una vuelta completa con el brazo estirado
      const t = 1 - k.spinStrikeMs / SP.strikeMs;
      a = -Math.PI / 2 + Math.PI * 2 * Math.min(1, t * 1.6);
      reach = 40;
    } else if (k.slamWindupMs > 0) {
      // Preparación: el champi sube por detrás, al lado contrario del golpe
      const t = 1 - k.slamWindupMs / S.windupMs;
      a = k.slamAngle + Math.PI - 0.5 * t;
      reach = 26 + 6 * t;
    } else if (k.slamStrikeMs > 0) {
      // Golpe: la cabeza cae hacia adelante
      a = k.slamAngle;
      reach = 38;
    } else if (st.attackCooldownMs > 0) {
      const t = Math.min(1, 1 - st.attackCooldownMs / C.hitCooldownMs);
      const k = Math.min(1, t / 0.4);
      a = st.facingAngle + C.arcHalf - C.arcHalf * 2 * k;
      reach = 30 + 10 * Math.sin(Math.PI * k);
    }
    g.setDepth(Math.sin(a) < -0.3 ? p.depth - 0.5 : p.depth + 0.5);
    const hx = p.x + Math.cos(a) * 8;
    const hy = p.y + 6 + Math.sin(a) * 6;
    const tx = p.x + Math.cos(a) * reach;
    const ty = p.y + 6 + Math.sin(a) * reach;
    g.lineStyle(5, 0x1c1917, 1);
    g.lineBetween(hx, hy, tx, ty);
    g.lineStyle(3, 0x92400e, 1);
    g.lineBetween(hx, hy, tx, ty);
    // Cabeza estrellada: 6 puntas de bronce
    g.fillStyle(0x1c1917, 1);
    g.fillCircle(tx, ty, 8);
    g.fillStyle(0xb45309, 1);
    for (let i = 0; i < 6; i++) {
      const s = a + (i * Math.PI) / 3;
      g.fillTriangle(
        tx + Math.cos(s - 0.35) * 5,
        ty + Math.sin(s - 0.35) * 5,
        tx + Math.cos(s + 0.35) * 5,
        ty + Math.sin(s + 0.35) * 5,
        tx + Math.cos(s) * 10,
        ty + Math.sin(s) * 10
      );
    }
    g.fillStyle(0xd97706, 1);
    g.fillCircle(tx, ty, 6);
    g.fillStyle(0xfde68a, 1);
    g.fillCircle(tx - 2, ty - 2, 2);
  }

  /** Línea del mazazo mientras se prepara: se llena a medida que se acerca el golpe. */
  private drawSlamLine(windupMs: number, angle: number): void {
    const g = this.lineGfx;
    g.clear();
    if (windupMs <= 0) return;
    const p = this.host.sprite;
    const t = 1 - windupMs / S.windupMs;
    const cx = Math.cos(angle);
    const cy = Math.sin(angle);
    const hw = S.width / 2;
    const quad = (from: number, to: number) => [
      { x: p.x + cx * from - cy * hw, y: p.y + cy * from + cx * hw },
      { x: p.x + cx * to - cy * hw, y: p.y + cy * to + cx * hw },
      { x: p.x + cx * to + cy * hw, y: p.y + cy * to - cx * hw },
      { x: p.x + cx * from + cy * hw, y: p.y + cy * from - cx * hw }
    ];
    g.lineStyle(2, 0xf97316, 0.8);
    g.strokePoints(quad(0, S.length), true);
    g.fillStyle(0xf97316, 0.12 + 0.18 * t);
    g.fillPoints(quad(0, S.length * t), true);
    g.fillStyle(0xfacc15, 0.3);
    g.fillPoints(quad(S.length - S.sweetLength, S.length), true);
  }

  /**
   * v0.20.2: grietas del Salto Tier III (tierra rota): mancha oscura y grietas que salen del centro,
   * con la forma fija según el punto (no tiemblan entre fotos). Se apagan el último medio segundo.
   */
  private drawCracks(): void {
    const g = this.lineGfx;
    for (const c of this.sim.sim.cracks) {
      const alpha = Math.min(1, c.ms / 500);
      if (alpha <= 0) continue;
      g.fillStyle(0x3f2a1a, 0.22 * alpha);
      g.fillCircle(c.x, c.y, c.r);
      let seed = (Math.round(c.x) * 73856093) ^ (Math.round(c.y) * 19349663);
      const rnd = () => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      g.lineStyle(3, 0x1c1108, 0.75 * alpha);
      for (let i = 0; i < 9; i++) {
        let a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
        let x = c.x;
        let y = c.y;
        const steps = 3 + Math.floor(rnd() * 2);
        for (let s = 0; s < steps; s++) {
          const len = (c.r / steps) * (0.7 + rnd() * 0.5);
          a += (rnd() - 0.5) * 0.8;
          const nx = x + Math.cos(a) * len;
          const ny = y + Math.sin(a) * len;
          g.lineBetween(x, y, nx, ny);
          x = nx;
          y = ny;
        }
      }
      g.lineStyle(1, 0xd6a35c, 0.35 * alpha);
      g.strokeCircle(c.x, c.y, c.r);
    }
  }

  /** Salto: sombra en el suelo, marca de caída y el sprite en parábola (la física no lo sube). */
  private drawJump(): void {
    const k = this.sim.sim;
    if (!k.saltoAir) return;
    const g = this.lineGfx;
    const p = this.host.sprite;
    const t = Math.min(1, 1 - k.saltoMs / J.airMs);
    // Marca de caída: el radio de atracción y el punto dulce en dorado
    g.lineStyle(2, 0xfb923c, 0.7);
    g.strokeCircle(k.saltoToX, k.saltoToY, J.landRadius);
    g.fillStyle(0xfb923c, 0.06 + 0.1 * t);
    g.fillCircle(k.saltoToX, k.saltoToY, J.landRadius);
    g.fillStyle(0xfacc15, 0.25 + 0.25 * t);
    g.fillCircle(k.saltoToX, k.saltoToY, J.sweetRadius);
    // Sombra donde está el cuerpo, más chica cuanto más alto
    const lift = JUMP_HEIGHT * Math.sin(Math.PI * t);
    const s = 1 - (0.45 * lift) / JUMP_HEIGHT;
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(p.x, p.y + 18, 34 * s, 12 * s);
    p.y -= lift;
  }

  /** Radio del giro mientras se prepara: el borde (la cabeza del mazo) en dorado, se llena hacia el giro. */
  private drawSpinRing(windupMs: number, radius: number): void {
    if (windupMs <= 0) return;
    const g = this.lineGfx;
    const p = this.host.sprite;
    const t = 1 - windupMs / SP.windupMs;
    g.lineStyle(2, 0xf97316, 0.8);
    g.strokeCircle(p.x, p.y, radius);
    g.fillStyle(0xf97316, 0.08 + 0.14 * t);
    g.fillCircle(p.x, p.y, radius * t);
    g.lineStyle(SP.sweetWidth, 0xfacc15, 0.18);
    g.strokeCircle(p.x, p.y, radius - SP.sweetWidth / 2);
  }

  /** Furia: aura roja que late; marca roja sobre lo que este guerrero provocó. */
  private drawFury(furyMs: number): void {
    const g = this.furyGfx;
    g.clear();
    const p = this.host.sprite;
    const now = this.host.scene.time.now;
    if (furyMs > 0 && p.visible) {
      const pulse = Math.sin(now * 0.012);
      g.lineStyle(3, 0xef4444, 0.55 + 0.25 * pulse);
      g.strokeCircle(p.x, p.y + 4, 26 + 2 * pulse);
      g.fillStyle(0xef4444, 0.1);
      g.fillCircle(p.x, p.y + 4, 26);
    }
    const me = this.sim.player.id;
    const world = this.sim.env.world();
    const mark = (x: number, y: number) => {
      g.fillStyle(0x7f1d1d, 1);
      g.fillTriangle(x - 6, y - 9, x + 6, y - 9, x, y + 1);
      g.fillStyle(0xef4444, 1);
      g.fillTriangle(x - 4, y - 8, x + 4, y - 8, x, y - 1);
    };
    for (const e of world.enemies) {
      if (e.tauntedBy === me && e.status.has(STATUS_TAG.taunted)) mark(e.body.x, e.body.y - 30);
    }
    const b = world.boss;
    if (b && !b.defeated && b.tauntedBy === me && b.status.has(STATUS_TAG.taunted)) mark(b.body.x, b.body.y - b.body.r - 22);
  }

  clear(): void {
    this.champiGfx.clear();
    this.lineGfx.clear();
    this.furyGfx.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  hud(): ClassKitHud {
    // v0.18.2: los segundos de furia que quedan, en la ranura de Provocar. v0.18.4: el daño
    // acumulado, en barra (sobre la vida máxima) y en número, en la ranura del Castigo
    const fury = this.sim.sim.furyMs;
    const stored = Math.round(this.sim.player.state.storedDamage);
    const maxHp = this.sim.env.stats().maxHp;
    return {
      charge: stored > 0 ? { slot: 2, ratio: Math.min(1, stored / maxHp) } : null,
      ammo: null,
      slotBadges: [fury > 0 ? `🔥${Math.ceil(fury / 1000)}s` : null, null, stored > 0 ? `💢${stored}` : null, null]
    };
  }

  showsEquippedSword(): boolean {
    return false;
  }
}
