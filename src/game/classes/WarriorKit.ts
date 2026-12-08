import type Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { SkillId } from '../../data/skillCatalog';
import type { WarriorKitSim } from '../../sim/classes/warrior/kit';
import type { ClassKit, ClassKitHost, ClassKitHud } from './types';

const C = BALANCE.warrior.champi;
const S = BALANCE.warrior.slam;

/**
 * v0.18.0: GUERRERO INCA (`mejoras/Guerrero inca.md`). La lógica es del kit de la partida
 * (`WarriorKitSim`); esta vista dibuja el champi en la mano: un mango de madera con la cabeza
 * estrellada de bronce. Durante un mazazo la cabeza barre de derecha a izquierda (el arco lo
 * dibuja el efecto `maceArc`). v0.18.1: mientras se prepara el mazazo en línea, el champi sube
 * y se marca la línea que va a golpear.
 */
export class WarriorKit implements ClassKit {
  readonly classId = 'guerrero' as const;
  private readonly sim: WarriorKitSim;
  private readonly champiGfx: Phaser.GameObjects.Graphics;
  private readonly lineGfx: Phaser.GameObjects.Graphics;

  constructor(private readonly host: ClassKitHost) {
    this.sim = host.simKit as WarriorKitSim;
    this.champiGfx = host.scene.add.graphics();
    this.lineGfx = host.scene.add.graphics().setDepth(4);
  }

  render(): void {
    const p = this.host.sprite;
    const st = this.host.state;
    const g = this.champiGfx;
    g.clear();
    g.setVisible(p.visible);
    const k = this.sim.sim;
    this.drawSlamLine(k.slamWindupMs, k.slamAngle);
    // Ángulo del mango: en reposo, hacia donde apunta y algo a la derecha; en un mazazo, barre
    // de +arco a −arco alrededor de la dirección del golpe
    let a = this.host.aimAngle() + 0.9;
    let reach = 30;
    if (k.slamWindupMs > 0) {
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

  clear(): void {
    this.champiGfx.clear();
    this.lineGfx.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  hud(): ClassKitHud {
    return { charge: null, ammo: null, slotBadges: [null, null, null, null] };
  }

  showsEquippedSword(): boolean {
    return false;
  }
}
