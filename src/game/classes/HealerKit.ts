import type Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { SkillId } from '../../data/skillCatalog';
import type { HealerKitSim } from '../../sim/classes/healer/kit';
import type { Stance } from '../../sim/classes/healer';
import type { ClassKit, ClassKitHost, ClassKitHud } from './types';

const S = BALANCE.healer.staff;
const GOLD = 0xfde047;
const VIOLET = 0xa78bfa;

/**
 * v0.23.0: CURANDERO DEL YANANTIN (`mejoras/Ficha_Curandero_0.23.md`). La lógica es del kit de la
 * partida (`HealerKitSim`); esta vista dibuja el báculo en la mano (vara de madera con una cabeza
 * de dos mitades, sol y luna, que brilla con la postura actual), los proyectiles de Gracia ☀
 * (dorados) y de Condena ☾ (violetas) y el visor de las 3 últimas cargas en el HUD.
 */
export class HealerKit implements ClassKit {
  readonly classId = 'curandero' as const;
  private readonly sim: HealerKitSim;
  private readonly staffGfx: Phaser.GameObjects.Graphics;
  private readonly boltGfx: Phaser.GameObjects.Graphics;

  constructor(private readonly host: ClassKitHost) {
    this.sim = host.simKit as HealerKitSim;
    this.staffGfx = host.scene.add.graphics();
    this.boltGfx = host.scene.add.graphics().setDepth(11);
  }

  render(): void {
    this.drawStaff();
    this.drawBolts();
  }

  private drawStaff(): void {
    const p = this.host.sprite;
    const st = this.host.state;
    const g = this.staffGfx;
    g.clear();
    g.setVisible(p.visible);
    const k = this.sim.sim;
    // En reposo el báculo va vertical a un lado; al disparar se inclina hacia el tiro
    const aim = this.host.aimAngle();
    const shooting = k.fireCooldownMs > 0;
    const side = Math.cos(aim) >= 0 ? 1 : -1;
    const baseX = p.x + side * 12;
    const baseY = p.y + 18;
    let a = -Math.PI / 2 + side * 0.12;
    if (shooting) {
      const t = k.fireCooldownMs / S.fireCooldownMs;
      a = -Math.PI / 2 + (wrap(st.facingAngle + Math.PI / 2) * 0.45) * t + side * 0.12 * (1 - t);
    }
    const len = 40;
    const tx = baseX + Math.cos(a) * len;
    const ty = baseY + Math.sin(a) * len;
    g.setDepth(Math.sin(aim) < -0.3 ? p.depth - 0.5 : p.depth + 0.5);
    g.lineStyle(5, 0x1c1917, 1);
    g.lineBetween(baseX, baseY, tx, ty);
    g.lineStyle(3, 0x854d0e, 1);
    g.lineBetween(baseX, baseY, tx, ty);
    // Cintas de lana bajo la cabeza
    g.lineStyle(2, 0xdc2626, 1);
    g.lineBetween(tx, ty + 6, tx - 4, ty + 14);
    g.lineStyle(2, 0x16a34a, 1);
    g.lineBetween(tx, ty + 6, tx + 3, ty + 15);
    // Cabeza: medio sol y media luna; la mitad de la postura actual brilla
    const glow = k.stance === 'gracia' ? GOLD : VIOLET;
    g.fillStyle(glow, 0.25);
    g.fillCircle(tx, ty, 11);
    g.fillStyle(0x1c1917, 1);
    g.fillCircle(tx, ty, 7);
    g.fillStyle(k.stance === 'gracia' ? GOLD : 0x854d0e, 1);
    g.slice(tx, ty, 6, Math.PI / 2, -Math.PI / 2, true);
    g.fillPath();
    g.fillStyle(k.stance === 'condena' ? VIOLET : 0x4c1d95, 1);
    g.slice(tx, ty, 6, -Math.PI / 2, Math.PI / 2, true);
    g.fillPath();
  }

  private drawBolts(): void {
    const g = this.boltGfx;
    g.clear();
    for (const b of this.sim.sim.bolts) {
      const c = b.stance === 'gracia' ? GOLD : VIOLET;
      // Estela
      g.lineStyle(4, c, 0.35);
      g.lineBetween(b.x - b.dirX * 18, b.y - b.dirY * 18, b.x, b.y);
      g.fillStyle(c, 0.35);
      g.fillCircle(b.x, b.y, S.boltRadius + 3);
      g.fillStyle(c, 1);
      g.fillCircle(b.x, b.y, S.boltRadius - 2);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(b.x - 1, b.y - 1, 2);
    }
  }

  clear(): void {
    this.staffGfx.clear();
    this.boltGfx.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  hud(): ClassKitHud {
    const k = this.sim.sim;
    return {
      charge: null,
      ammo: null,
      slotBadges: [null, null, null, null],
      charges: { stance: k.stance, slots: [...k.charges] as Stance[], max: BALANCE.healer.charges }
    };
  }

  showsEquippedSword(): boolean {
    return false;
  }
}

function wrap(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}
