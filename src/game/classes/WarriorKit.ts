import type Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { SkillId } from '../../data/skillCatalog';
import type { WarriorKitSim } from '../../sim/classes/warrior/kit';
import type { ClassKit, ClassKitHost, ClassKitHud } from './types';

const C = BALANCE.warrior.champi;

/**
 * v0.18.0: GUERRERO INCA (`mejoras/Guerrero inca.md`). La lógica es del kit de la partida
 * (`WarriorKitSim`); esta vista dibuja el champi en la mano: un mango de madera con la cabeza
 * estrellada de bronce. Durante un mazazo la cabeza barre de derecha a izquierda (el arco lo
 * dibuja el efecto `maceArc`).
 */
export class WarriorKit implements ClassKit {
  readonly classId = 'guerrero' as const;
  private readonly sim: WarriorKitSim;
  private readonly champiGfx: Phaser.GameObjects.Graphics;

  constructor(private readonly host: ClassKitHost) {
    this.sim = host.simKit as WarriorKitSim;
    this.champiGfx = host.scene.add.graphics();
  }

  render(): void {
    const p = this.host.sprite;
    const st = this.host.state;
    const g = this.champiGfx;
    g.clear();
    g.setVisible(p.visible);
    // Ángulo del mango: en reposo, hacia donde apunta y algo a la derecha; en un mazazo, barre
    // de +arco a −arco alrededor de la dirección del golpe
    let a = this.host.aimAngle() + 0.9;
    let reach = 30;
    if (st.attackCooldownMs > 0) {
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

  clear(): void {
    this.champiGfx.clear();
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
