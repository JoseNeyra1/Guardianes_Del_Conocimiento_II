import type Phaser from 'phaser';
import type { SkillId } from '../../data/skillCatalog';
import type { HealerKitSim } from '../../sim/classes/healer/kit';
import type { Stance } from '../../sim/classes/healer';
import { mirrorsAligned } from '../../sim/classes/healer/espejos';
import { BALANCE } from '../../data/balanceConfig';
import { linkTargetPos } from '../../sim/classes/healer/atado';
import { altarVerdict } from '../../sim/classes/healer/altar';
import type { ClassKit, ClassKitHost, ClassKitHud } from './types';

const S = BALANCE.healer.staff;
const U = BALANCE.healer.urna;
const M = BALANCE.healer.espejos;
const WATER = 0x67e8f9;
const GOLD = 0xfde047;
const VIOLET = 0xa78bfa;

/**
 * v0.23.0: CURANDERO DEL YANANTIN (`mejoras/Ficha_Curandero_0.23.md`). La lógica es del kit de la
 * partida (`HealerKitSim`); esta vista dibuja el báculo en la mano (vara de madera con una cabeza
 * de dos mitades, sol y luna, que brilla con la postura actual), los proyectiles de Gracia ☀
 * (dorados) y de Condena ☾ (violetas) y el visor de las 3 últimas cargas en el HUD.
 * v0.23.1: la urna (vasija sobre su área, dorada o violeta según la postura) y los espejos de agua
 * (con una flecha hacia su cara de adelante y una línea entre los que están alineados).
 * v0.23.2: la cuerda de cera del atado (dorada a un aliado, naranja a un enemigo), los orbes de
 * curación y el área de la Ira del Supay.
 */
export class HealerKit implements ClassKit {
  readonly classId = 'curandero' as const;
  private readonly sim: HealerKitSim;
  private readonly staffGfx: Phaser.GameObjects.Graphics;
  private readonly boltGfx: Phaser.GameObjects.Graphics;
  private readonly groundGfx: Phaser.GameObjects.Graphics;
  private readonly mirrorGfx: Phaser.GameObjects.Graphics;
  private readonly linkGfx: Phaser.GameObjects.Graphics;

  constructor(private readonly host: ClassKitHost) {
    this.sim = host.simKit as HealerKitSim;
    this.staffGfx = host.scene.add.graphics();
    this.boltGfx = host.scene.add.graphics().setDepth(11);
    this.groundGfx = host.scene.add.graphics().setDepth(3);
    this.mirrorGfx = host.scene.add.graphics().setDepth(10);
    this.linkGfx = host.scene.add.graphics().setDepth(12);
  }

  render(): void {
    this.drawUrns();
    this.drawMirrors();
    this.drawLinks();
    this.drawStaff();
    this.drawBolts();
  }

  /** v0.23.1: el área de la urna (se apaga al final) y la vasija en el centro. */
  private drawUrns(): void {
    const g = this.groundGfx;
    g.clear();
    const now = this.host.scene.time.now;
    for (const u of this.sim.sim.urns) {
      const c = u.stance === 'gracia' ? GOLD : VIOLET;
      const fade = Math.min(1, u.ms / 600);
      const pulse = 0.5 + 0.5 * Math.sin(now / 180);
      g.fillStyle(c, (0.1 + 0.05 * pulse) * fade);
      g.fillCircle(u.x, u.y, u.radius);
      g.lineStyle(2, c, 0.7 * fade);
      g.strokeCircle(u.x, u.y, u.radius);
      // Lo que le queda, como un arco sobre el borde
      g.lineStyle(4, c, 0.9 * fade);
      g.beginPath();
      g.arc(u.x, u.y, u.radius - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (u.ms / U.durationMs), false);
      g.strokePath();
      // Vasija de barro con la boca del color de la postura
      g.fillStyle(0x1c1917, fade);
      g.fillEllipse(u.x, u.y + 2, 24, 26);
      g.fillStyle(0x9a3412, fade);
      g.fillEllipse(u.x, u.y + 2, 20, 22);
      g.fillStyle(0xc2410c, fade);
      g.fillRect(u.x - 6, u.y - 12, 12, 5);
      g.fillStyle(c, fade);
      g.fillEllipse(u.x, u.y - 12, 12, 4);
      g.lineStyle(1, 0xfde68a, 0.8 * fade);
      g.lineBetween(u.x - 8, u.y + 2, u.x + 8, u.y + 2);
      // v0.23.3 Tier III: anillo que marca dónde dispararle; brilla con la postura del 1.er disparo
      if (u.tier >= 3) {
        const oc = u.overcharge;
        const tc = oc === 'gracia' ? GOLD : oc === 'condena' ? VIOLET : 0xf5f5f4;
        g.lineStyle(oc ? 3 : 1.5, tc, (oc ? 0.7 + 0.3 * pulse : 0.5) * fade);
        g.strokeCircle(u.x, u.y, BALANCE.healer.urna.tier3.hitRadius);
        if (oc) {
          g.fillStyle(tc, 0.25 * pulse * fade);
          g.fillCircle(u.x, u.y, BALANCE.healer.urna.tier3.hitRadius);
        }
      }
    }
    // v0.23.3: el aura ☀☀ y el charco de azufre ☾☾ que deja la urna sobrecargada
    for (const z of this.sim.sim.zones) {
      const c = z.kind === 'aura' ? GOLD : 0x84cc16;
      const fade = Math.min(1, z.ms / 400);
      const pulse = 0.5 + 0.5 * Math.sin(now / 120);
      g.fillStyle(c, (0.14 + 0.08 * pulse) * fade);
      g.fillCircle(z.x, z.y, z.radius);
      g.lineStyle(2, c, 0.6 * fade);
      g.strokeCircle(z.x, z.y, z.radius);
    }
    // v0.23.3: el cono o el haz de los espejos en Tier III
    const half = (BALANCE.healer.espejos.tier3.coneHalfDeg * Math.PI) / 180;
    for (const f of this.sim.sim.flows) {
      const c = f.stance === 'gracia' ? GOLD : VIOLET;
      const fade = Math.min(1, f.ms / 250);
      const flick = 0.75 + 0.25 * Math.sin(now / 40);
      if (f.kind === 'haz') {
        const x1 = f.x + Math.cos(f.angle) * f.range;
        const y1 = f.y + Math.sin(f.angle) * f.range;
        g.lineStyle(14, c, 0.3 * fade);
        g.lineBetween(f.x, f.y, x1, y1);
        g.lineStyle(5, c, 0.9 * flick * fade);
        g.lineBetween(f.x, f.y, x1, y1);
        g.lineStyle(2, 0xffffff, 0.8 * fade);
        g.lineBetween(f.x, f.y, x1, y1);
        continue;
      }
      g.fillStyle(c, 0.22 * flick * fade);
      g.slice(f.x, f.y, f.range, f.angle - half, f.angle + half, false);
      g.fillPath();
      g.lineStyle(2, c, 0.7 * fade);
      g.slice(f.x, f.y, f.range, f.angle - half, f.angle + half, false);
      g.strokePath();
    }
  }

  /** v0.23.2: cuerdas del atado, orbes de curación y el área de la Ira del Supay. */
  private drawLinks(): void {
    const g = this.linkGfx;
    g.clear();
    const k = this.sim.sim;
    const now = this.host.scene.time.now;
    const p = this.host.sprite;
    for (const l of k.links) {
      const t = linkTargetPos(this.sim, l);
      if (!t) continue;
      const c = l.kind === 'ally' ? GOLD : 0xf97316;
      // Cuerda que ondula un poco entre el curandero y el objetivo
      const dx = t.x - p.x;
      const dy = t.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      g.lineStyle(3, c, 0.85);
      g.beginPath();
      for (let i = 0; i <= 16; i++) {
        const u = i / 16;
        const wave = Math.sin(u * Math.PI * 3 + now / 120) * 4 * Math.sin(u * Math.PI);
        const x = p.x + dx * u + nx * wave;
        const y = p.y + dy * u + ny * wave;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
      g.lineStyle(2, c, 0.6);
      g.strokeCircle(t.x, t.y, 20 + Math.sin(now / 150) * 2);
    }
    for (const o of k.orbs) {
      const a = Math.min(1, o.ms / 800);
      const bob = Math.sin(now / 200 + o.id) * 2;
      g.fillStyle(0x4ade80, 0.3 * a);
      g.fillCircle(o.x, o.y + bob, 9);
      g.fillStyle(0x4ade80, a);
      g.fillCircle(o.x, o.y + bob, 5);
      g.fillStyle(0xffffff, 0.9 * a);
      g.fillCircle(o.x - 1, o.y + bob - 1, 2);
    }
    for (const s of k.supay) {
      const a = Math.min(1, s.ms / 400);
      const pulse = 0.5 + 0.5 * Math.sin(now / 90);
      g.fillStyle(0x4c1d95, (0.18 + 0.08 * pulse) * a);
      g.fillCircle(s.x, s.y, s.radius);
      g.lineStyle(3, VIOLET, 0.8 * a);
      g.strokeCircle(s.x, s.y, s.radius);
    }
  }

  /** v0.23.1: los espejos (una placa de agua perpendicular a su cara) y su alineación. */
  private drawMirrors(): void {
    const g = this.mirrorGfx;
    g.clear();
    const ms = this.sim.sim.mirrors;
    if (ms.length === 2 && mirrorsAligned(ms[0], ms[1])) {
      g.lineStyle(2, WATER, 0.35);
      g.lineBetween(ms[0].x, ms[0].y, ms[1].x, ms[1].y);
    }
    for (const m of ms) {
      const fade = Math.min(1, m.ms / 500);
      const px = -Math.sin(m.angle) * M.halfLength;
      const py = Math.cos(m.angle) * M.halfLength;
      g.lineStyle(7, 0x0c4a6e, 0.9 * fade);
      g.lineBetween(m.x - px, m.y - py, m.x + px, m.y + py);
      g.lineStyle(4, WATER, fade);
      g.lineBetween(m.x - px, m.y - py, m.x + px, m.y + py);
      g.lineStyle(1, 0xffffff, 0.8 * fade);
      g.lineBetween(m.x - px * 0.6, m.y - py * 0.6, m.x + px * 0.2, m.y + py * 0.2);
      // Flecha hacia la cara de adelante (por donde sale lo que lo cruza)
      const cx = Math.cos(m.angle);
      const cy = Math.sin(m.angle);
      const tx = m.x + cx * 18;
      const ty = m.y + cy * 18;
      g.fillStyle(WATER, 0.8 * fade);
      g.fillTriangle(tx + cx * 7, ty + cy * 7, tx - cy * 5, ty + cx * 5, tx + cy * 5, ty - cx * 5);
    }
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
    this.groundGfx.clear();
    this.mirrorGfx.clear();
    this.linkGfx.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  hud(): ClassKitHud {
    const k = this.sim.sim;
    return {
      charge: null,
      ammo: null,
      // v0.23.1: segundos de la urna en Q y espejos listos en F
      slotBadges: [
        k.urns.length > 0 ? `🏺${Math.ceil(k.urns[0].ms / 1000)}s` : null,
        k.links.length > 0 ? '🕯️' : null,
        `🪞${k.mirrorCharges.filter((c) => c <= 0).length}`,
        // v0.23.2: qué juicio saldría con las cargas de ahora
        verdictBadge(altarVerdict(k.charges))
      ],
      charges: { stance: k.stance, slots: [...k.charges] as Stance[], max: BALANCE.healer.charges }
    };
  }

  showsEquippedSword(): boolean {
    return false;
  }
}

/** v0.23.2: el juicio que saldría, en la ranura X. */
function verdictBadge(v: ReturnType<typeof altarVerdict>): string | null {
  return v === 'milagro' ? '☀☀☀' : v === 'supay' ? '☾☾☾' : v === 'sincretismo' ? '☀☾' : null;
}

function wrap(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}
