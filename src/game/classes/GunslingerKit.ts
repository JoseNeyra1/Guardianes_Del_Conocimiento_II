import Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import type { SkillId } from '../../data/skillCatalog';
import { isCoinGlowing, isReloading, readyCoins, reloadRatio } from '../../rules/gunslinger';
import { computeSkillStats } from '../../rules/skills';
import type { GunslingerSim } from '../../sim/classes/gunslinger';
import type { GunslingerKitSim } from '../../sim/classes/gunslinger/kit';
import type { ClassKit, ClassKitHost, ClassKitHud } from './types';

/**
 * v0.9.0: PISTOLERO MOROCHUCO (`mejoras/Responder_Preguntas.md` §3).
 * v0.11.3: la lógica (revólver, qorilazo, Full shot, Fanning, Coin shot y Dead Eye) está en
 * `sim/classes/gunslinger.ts`; este kit es la VISTA: dibuja el revólver, las balas, las monedas,
 * la cuerda, las cargas y las marcas leyendo el estado de la simulación.
 * v0.12.5: la simulación es del kit de la partida (`GunslingerKitSim`): recibe los comandos allí.
 */

const GS = BALANCE.gunslinger;

interface CoinView {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
}

export class GunslingerKit implements ClassKit {
  readonly classId = 'pistolero' as const;

  readonly sim: GunslingerSim;
  private readonly bulletImgs = new Map<number, Phaser.GameObjects.Image>();
  private readonly coinViews = new Map<number, CoinView>();
  private readonly gunGfx: Phaser.GameObjects.Graphics;
  private readonly fxGfx: Phaser.GameObjects.Graphics;
  private readonly markLabels: Phaser.GameObjects.Text[] = [];

  constructor(private readonly host: ClassKitHost) {
    const scene = host.scene;
    ensureTextures(scene);
    this.sim = (host.simKit as GunslingerKitSim).sim;
    this.gunGfx = scene.add.graphics();
    this.fxGfx = scene.add.graphics().setDepth(13);
  }

  private get run() {
    return this.host.run();
  }

  // ----------------------------- dibujo -----------------------------
  render(): void {
    this.syncBullets();
    this.syncCoins();
    this.draw();
  }

  private syncBullets(): void {
    const scene = this.host.scene;
    const alive = new Set<number>();
    for (const b of this.sim.bullets) {
      alive.add(b.id);
      let img = this.bulletImgs.get(b.id);
      if (!img) {
        const tex = b.kind === 'full' ? 'gs_bullet_full' : b.kind === 'half' ? 'gs_coin_half' : 'gs_bullet';
        img = scene.add.image(b.x, b.y, tex).setDepth(11);
        this.bulletImgs.set(b.id, img);
      }
      img.setPosition(b.x, b.y).setRotation(Math.atan2(b.dirY, b.dirX));
    }
    for (const [id, img] of this.bulletImgs) {
      if (alive.has(id)) continue;
      img.destroy();
      this.bulletImgs.delete(id);
    }
  }

  private syncCoins(): void {
    const scene = this.host.scene;
    const alive = new Set<number>();
    for (const c of this.sim.coins) {
      alive.add(c.id);
      let v = this.coinViews.get(c.id);
      if (!v) {
        v = {
          shadow: scene.add.ellipse(c.groundX, c.groundY + 8, 10, 4, 0x000000, 0.35).setDepth(9),
          img: scene.add.image(c.x, c.y, 'gs_coin').setDepth(12)
        };
        this.coinViews.set(c.id, v);
      }
      v.shadow.setPosition(c.groundX, c.groundY + 8);
      v.img.setPosition(c.x, c.y);
      v.img.setScale(Math.max(0.15, Math.abs(Math.cos(c.ageMs * 0.025))), 1);
      if (isCoinGlowing(c.ageMs)) v.img.setTint(0xffffff).setScale(1.35, 1.35);
      else v.img.clearTint();
    }
    for (const [id, v] of this.coinViews) {
      if (alive.has(id)) continue;
      v.img.destroy();
      v.shadow.destroy();
      this.coinViews.delete(id);
    }
  }

  private draw(): void {
    const { host, sim } = this;
    const p = host.sprite;
    const aim = host.aimAngle();
    const g = this.fxGfx;
    g.clear();

    // Revólver en la mano (detrás del cuerpo si apunta hacia arriba)
    const gun = this.gunGfx;
    gun.clear();
    gun.setDepth(Math.sin(aim) < -0.45 ? p.depth - 0.5 : p.depth + 0.5);
    gun.setVisible(p.visible);
    const hx = p.x + Math.cos(aim) * 12;
    const hy = p.y + 4 + Math.sin(aim) * 9;
    const tx = hx + Math.cos(aim) * 13;
    const ty = hy + Math.sin(aim) * 13;
    gun.lineStyle(5, 0x1f2937, 1);
    gun.lineBetween(hx, hy, tx, ty);
    // v0.24.1: bala del Full shot cargada: brillo naranja (amarillo con 2 cargas) en la boca del cañón
    if (sim.fullLoaded > 0) {
      const pulse = 0.6 + 0.4 * Math.sin(host.scene.time.now / 90);
      const c = sim.fullLoaded === 2 ? 0xfde047 : 0xfb923c;
      gun.fillStyle(c, 0.35 * pulse);
      gun.fillCircle(tx, ty, 9);
      gun.fillStyle(c, 0.95);
      gun.fillCircle(tx, ty, 3.5);
    }
    gun.lineStyle(2, 0x9ca3af, 1);
    gun.lineBetween(hx, hy - 1, tx, ty - 1);
    const down = Math.cos(aim) >= 0 ? 1 : -1;
    gun.lineStyle(4, 0x78350f, 1);
    gun.lineBetween(hx, hy, hx - Math.cos(aim) * 3 - Math.sin(aim) * 6 * down, hy - Math.sin(aim) * 3 + Math.cos(aim) * 6 * down);

    // Recarga: arco alrededor del jugador
    if (isReloading(sim.gun)) {
      const r = reloadRatio(sim.gun);
      g.lineStyle(3, 0xfde68a, 0.85);
      g.beginPath();
      g.arc(p.x, p.y - 34, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * r, false);
      g.strokePath();
    }

    // v0.24.0 Qorilazo: tajo en cono. La cuerda barre el abanico de un lado al otro y deja la
    // estela del área; la franja de la punta (aturde) se marca en dorado
    if (sim.lassoMs > 0) {
      const t = 1 - sim.lassoMs / GS.lasso.activeMs;
      const len = GS.lasso.length;
      const half = (GS.lasso.halfAngleDeg * Math.PI) / 180;
      const a0 = sim.lassoAngle - half;
      const sweep = a0 + 2 * half * Math.min(1, t * 1.4);
      const fade = 1 - t * 0.6;
      g.fillStyle(0xfbbf24, 0.16 * fade);
      g.slice(p.x, p.y, len, a0, sweep, false);
      g.fillPath();
      g.lineStyle(5, 0xfacc15, 0.55 * fade);
      g.beginPath();
      g.arc(p.x, p.y, len * (1 - GS.lasso.tipFraction / 2), a0, sweep, false);
      g.strokePath();
      // La cuerda en el borde que avanza
      g.lineStyle(3, 0xa16207, 1);
      g.beginPath();
      g.moveTo(p.x, p.y);
      const dx = Math.cos(sweep);
      const dy = Math.sin(sweep);
      for (let d = 10; d <= len; d += 10) {
        const wave = Math.sin(d * 0.12 + t * 9) * 4 * (1 - d / (len + 1));
        g.lineTo(p.x + dx * d - dy * wave, p.y + dy * d + dx * wave);
      }
      g.strokePath();
      g.fillStyle(0xfacc15, 1);
      g.fillCircle(p.x + dx * len, p.y + dy * len, 4);
    }

    // Full shot cargando: anillo que se llena (v0.24.1: naranja = carga 1 desde el toque, amarillo = carga 2)
    if (sim.fullCharging) {
      const st = computeSkillStats(this.run, 'fullshot');
      const ratio = Math.min(1, sim.fullChargeMs / Math.max(1, st.durationMs));
      const level = ratio >= 1 ? 2 : 1;
      g.lineStyle(4, level === 2 ? 0xfde047 : 0xfb923c, 0.9);
      g.beginPath();
      g.arc(p.x, p.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
      g.strokePath();
      g.lineStyle(1, 0xfb923c, 0.5);
      g.lineBetween(p.x, p.y, p.x + Math.cos(aim) * 120, p.y + Math.sin(aim) * 120);
    }

    // Monedas brillando: halo
    for (const c of sim.coins) {
      if (isCoinGlowing(c.ageMs)) {
        g.fillStyle(0xffffff, 0.35);
        g.fillCircle(c.x, c.y, 11);
      }
    }

    // Dead Eye: marcas sobre los objetivos con el daño que recibirá cada uno
    if (sim.deadEyeChanneling) {
      const st = computeSkillStats(this.run, 'deadeye');
      const ratio = sim.deadEyeMs / Math.max(1, st.durationMs);
      g.lineStyle(2, 0xef4444, 0.35);
      g.strokeCircle(p.x, p.y, st.range);
      const plan = sim.deadEyePlan();
      sim.marked.forEach((t, i) => {
        const pos = sim.targetPos(t.enemyId ?? 'boss');
        if (!pos) return;
        const r = t.isBoss ? 46 : 20;
        g.lineStyle(2, 0xef4444, 0.9);
        g.strokeCircle(pos.x, pos.y, r * (1.6 - ratio * 0.6));
        g.lineBetween(pos.x - r - 6, pos.y, pos.x - r + 4, pos.y);
        g.lineBetween(pos.x + r - 4, pos.y, pos.x + r + 6, pos.y);
        g.lineBetween(pos.x, pos.y - r - 6, pos.x, pos.y - r + 4);
        g.lineBetween(pos.x, pos.y + r - 4, pos.x, pos.y + r + 6);
        const dmg = plan.filter((s) => s.id === t.id).reduce((n, s) => n + s.damage, 0);
        this.markLabel(i)
          .setPosition(pos.x, pos.y - r - 16)
          .setText(dmg > 0 ? `${dmg}` : '·')
          .setVisible(true);
      });
      for (let i = sim.marked.length; i < this.markLabels.length; i++) this.markLabels[i].setVisible(false);
    } else {
      for (const l of this.markLabels) l.setVisible(false);
    }
  }

  private markLabel(i: number): Phaser.GameObjects.Text {
    while (this.markLabels.length <= i) {
      this.markLabels.push(
        this.host.scene.add
          .text(0, 0, '', { fontFamily: 'monospace', fontSize: '13px', color: '#fecaca', stroke: '#000000', strokeThickness: 3 })
          .setOrigin(0.5)
          .setDepth(16)
          .setVisible(false)
      );
    }
    return this.markLabels[i];
  }

  // ----------------------------- ClassKit -----------------------------
  clear(): void {
    for (const img of this.bulletImgs.values()) img.destroy();
    this.bulletImgs.clear();
    for (const v of this.coinViews.values()) {
      v.img.destroy();
      v.shadow.destroy();
    }
    this.coinViews.clear();
    for (const l of this.markLabels) l.setVisible(false);
    this.fxGfx.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  hud(): ClassKitHud {
    const { sim } = this;
    let charge: ClassKitHud['charge'] = null;
    if (sim.fullCharging) {
      const st = computeSkillStats(this.run, 'fullshot');
      charge = { slot: 0, ratio: sim.fullChargeMs / Math.max(1, st.durationMs) };
    } else if (sim.deadEyeChanneling) {
      const st = computeSkillStats(this.run, 'deadeye');
      charge = { slot: 3, ratio: sim.deadEyeMs / Math.max(1, st.durationMs) };
    }
    return {
      charge,
      ammo: { current: sim.gun.ammo, max: GS.magazine, reloadRatio: reloadRatio(sim.gun) },
      slotBadges: [sim.fullLoaded === 2 ? '💥×2' : sim.fullLoaded === 1 ? '💥' : null, null, `${readyCoins(sim.coinCooldowns)}/${GS.coin.max}`, streakBadge(sim.coinStreak)]
    };
  }

  showsEquippedSword(): boolean {
    return false;
  }
}

/**
 * v0.16.2: la racha de monedas en la ranura del Dead Eye: un punto lleno por moneda acertada
 * (●●○). Con racha, cada tiro del Dead Eye gasta 1 bala; con la racha llena suma un tiro gratis.
 */
export function streakBadge(streak: number): string {
  const max = GS.deadEye.streakMax;
  const n = Math.max(0, Math.min(max, streak));
  return '●'.repeat(n) + '○'.repeat(max - n);
}

/** Texturas pequeñas del pistolero (se generan una vez). */
function ensureTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('gs_bullet')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // Bala: cuerpo de latón con estela clara (v0.24.0: más ancha, 7 px de alto, para que se vea)
  g.fillStyle(0x7c2d12, 1);
  g.fillRect(0, 1, 14, 9);
  g.fillStyle(0xfde68a, 1);
  g.fillRect(1, 2, 12, 7);
  g.fillStyle(0xfffbeb, 1);
  g.fillRect(9, 3, 4, 5);
  g.fillStyle(0xfbbf24, 0.9);
  g.fillRect(1, 2, 3, 7);
  g.generateTexture('gs_bullet', 14, 11);
  g.clear();
  // Bala cargada (Full shot)
  g.fillStyle(0x7c2d12, 1);
  g.fillCircle(8, 8, 8);
  g.fillStyle(0xfb923c, 1);
  g.fillCircle(8, 8, 6);
  g.fillStyle(0xfef08a, 1);
  g.fillCircle(10, 7, 3);
  g.generateTexture('gs_bullet_full', 16, 16);
  g.clear();
  // Real español
  g.fillStyle(0x713f12, 1);
  g.fillCircle(6, 6, 6);
  g.fillStyle(0xfacc15, 1);
  g.fillCircle(6, 6, 5);
  g.fillStyle(0xfef9c3, 1);
  g.fillRect(4, 3, 2, 6);
  g.generateTexture('gs_coin', 12, 12);
  g.clear();
  // Media moneda
  g.fillStyle(0x713f12, 1);
  g.fillRect(0, 1, 10, 6);
  g.fillStyle(0xfacc15, 1);
  g.fillRect(1, 2, 8, 4);
  g.generateTexture('gs_coin_half', 10, 8);
  g.destroy();
}
