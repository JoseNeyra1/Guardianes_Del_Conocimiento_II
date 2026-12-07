import Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import { SKILL_BY_ID, type SkillId } from '../../data/skillCatalog';
import {
  canFire,
  coinMultiplier,
  createGunState,
  deadEyeSecured,
  deadEyeShotsAvailable,
  fanningAngles,
  fullShotLevel,
  isCoinGlowing,
  isLassoTip,
  isReloading,
  lassoPushSpeed,
  pickDeadEyeTargets,
  planDeadEye,
  readyCoins,
  reloadRatio,
  spendAmmo,
  tickGun,
  type DeadEyeTarget
} from '../../rules/gunslinger';
import { gainManaOnSwordHit, hasMana, maxManaOf, trySpendMana } from '../../rules/mana';
import { computeSkillStats } from '../../rules/skills';
import type { ActiveEnemy } from '../enemies/types';
import { gameEvents } from '../gameEvents';
import { playPlayerSlash } from '../playerSprite';
import { ROOM_BOUNDS } from '../roomGeometry';
import { sfx } from '../soundFx';
import type { ClassKit, ClassKitHost, ClassKitHud, KitMovement } from './types';

/**
 * v0.9.0: PISTOLERO MOROCHUCO (`mejoras/Responder_Preguntas.md` §3).
 *  - Clic / J: revólver de 6 balas; al vaciarse recarga solo (sin frenar al jugador).
 *  - Clic derecho: qorilazo. Empuja según la vida del enemigo (los jefes no se mueven), la punta
 *    además aturde y deshace las balas que toca. No hace daño.
 *  - Q Full shot (mantener): bala cargada que explota 1 o 2 veces.
 *  - R Fanning (mantener para ver el cono): vacía el tambor en abanico.
 *  - F Coin shot: lanza un real; si una bala lo golpea, se parte y las mitades buscan enemigos.
 *  - X Dead Eye: canaliza, marca hasta 3 objetivos y dispara de 1 a 3 tiros de 2 balas.
 * Las cifras salen de `BALANCE.gunslinger`, de `computeSkillStats` y de `rules/gunslinger.ts`.
 */

const GS = BALANCE.gunslinger;
/** Paso máximo de una bala por sub-paso (para no atravesar enemigos pequeños). */
const BULLET_STEP = 12;

type BulletKind = 'normal' | 'full' | 'fan' | 'half';
type BulletTarget = ActiveEnemy | 'boss' | null;

interface Bullet {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  speed: number;
  traveled: number;
  range: number;
  damage: number;
  kind: BulletKind;
  fullLevel: 0 | 1 | 2;
  /** Las mitades de una moneda persiguen a su objetivo. */
  target: BulletTarget;
}

interface Coin {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  startX: number;
  startY: number;
  dirX: number;
  dirY: number;
  dist: number;
  ageMs: number;
  lifeMs: number;
  /** Posición visible (donde hay que acertarle). */
  x: number;
  y: number;
  /** Posición en el suelo; se detiene al chocar con una roca o un muro. */
  groundX: number;
  groundY: number;
  stopped: boolean;
}

interface MarkedTarget extends DeadEyeTarget {
  enemy: ActiveEnemy | null;
}

export class GunslingerKit implements ClassKit {
  readonly classId = 'pistolero' as const;

  private readonly gun = createGunState();
  private readonly cooldowns = new Map<SkillId, number>();
  private readonly coinCooldowns: number[] = new Array(GS.coin.max).fill(0);
  private bullets: Bullet[] = [];
  private coins: Coin[] = [];
  /** Sube al limpiar la sala: los efectos con retraso de la sala anterior se descartan. */
  private roomToken = 0;

  // Qorilazo
  private lassoCooldownMs = 0;
  private lassoMs = 0;
  private lassoAngle = 0;

  // Full shot
  private fullCharging = false;
  private fullChargeMs = 0;
  private fullLevelShown: 0 | 1 | 2 = 0;

  // Fanning
  private fanAiming = false;

  // Dead Eye
  private deadEyeChanneling = false;
  private deadEyeMs = 0;
  private marked: MarkedTarget[] = [];

  private readonly gunGfx: Phaser.GameObjects.Graphics;
  private readonly fxGfx: Phaser.GameObjects.Graphics;
  private readonly markLabels: Phaser.GameObjects.Text[] = [];

  constructor(private readonly host: ClassKitHost) {
    const scene = host.scene;
    ensureTextures(scene);
    this.gunGfx = scene.add.graphics();
    this.fxGfx = scene.add.graphics().setDepth(13);
  }

  // ----------------------------- utilidades -----------------------------
  private get run() {
    return this.host.run();
  }

  private inBossRoom(): boolean {
    return !this.host.inHub() && this.host.currentRoom().kind === 'BOSS';
  }

  private bossAlive(): boolean {
    const st = this.host.boss().state;
    return this.inBossRoom() && Boolean(st && this.host.boss().sprite && st.phase !== 'DEFEATED');
  }

  private failMana(id: SkillId): void {
    sfx.noMana();
    this.host.toast(`💧 Maná insuficiente para ${SKILL_BY_ID[id].name}.`);
  }

  /** Desbloqueada y sin enfriamiento; si no, avisa (como el caballero). */
  private preCheck(id: SkillId): boolean {
    if (!this.run.skillsUnlocked.includes(id)) {
      this.host.toast(`🔒 ${SKILL_BY_ID[id].name} aún no está desbloqueada (niveles 3 · 5 · 8 · 10).`);
      return false;
    }
    return (this.cooldowns.get(id) ?? 0) <= 0;
  }

  /** ¿Hay balas para disparar ya? Si recarga, lo dice. */
  private needAmmo(bullets: number): boolean {
    if (isReloading(this.gun)) {
      this.host.toast('🔄 Recargando el revólver…');
      return false;
    }
    if (this.gun.ammo < bullets) {
      this.host.toast(`🔫 Hacen falta ${bullets} balas.`);
      return false;
    }
    return true;
  }

  /** Costo por bala/tiro proporcional al maná máximo (con la rebaja del Tier II si la hay). */
  private scaledCost(id: SkillId, fraction: number): number {
    const def = SKILL_BY_ID[id];
    const st = computeSkillStats(this.run, id);
    return maxManaOf(this.run) * fraction * (st.manaCost / Math.max(1, def.base.manaCost));
  }

  private castDone(id: SkillId, charge?: number): void {
    const st = computeSkillStats(this.run, id);
    this.cooldowns.set(id, SKILL_BY_ID[id].cooldownMs);
    gameEvents.emit('skill-cast', { by: this.host.playerId, id, tier: st.tier, level: this.run.level, charge });
  }

  private muzzle(angle: number): { x: number; y: number } {
    const p = this.host.sprite;
    return { x: p.x + Math.cos(angle) * 24, y: p.y + 2 + Math.sin(angle) * 20 };
  }

  private delayed(ms: number, fn: () => void): void {
    const token = this.roomToken;
    this.host.scene.time.delayedCall(ms, () => {
      if (token === this.roomToken) fn();
    });
  }

  // ----------------------------- revólver -----------------------------
  primary(angle: number): void {
    const { host } = this;
    const boss = host.boss();
    // Sello 5/5 del Amaru: con la piedra en la mano, el clic la lanza
    if (this.inBossRoom() && boss.isCarryingStone()) {
      boss.throwStone(host.sprite.x, host.sprite.y, angle);
      return;
    }
    if (this.fullCharging || this.deadEyeChanneling || this.fanAiming) return;
    if (!canFire(this.gun)) return;
    spendAmmo(this.gun, 1);
    host.state.facingAngle = angle;
    playPlayerSlash(host.sprite, angle);
    sfx.gunShot();
    const m = this.muzzle(angle);
    this.flash(m.x, m.y);
    this.spawnBullet(host.sprite.x, host.sprite.y, angle, 'normal', host.stats().swordDamage, GS.bulletRange);
  }

  private flash(x: number, y: number, color = 0xfde68a): void {
    const f = this.host.scene.add.circle(x, y, 7, color, 0.95).setDepth(14);
    this.host.scene.tweens.add({ targets: f, scale: 1.8, alpha: 0, duration: 90, onComplete: () => f.destroy() });
  }

  /**
   * Las balas del jugador salen de su centro (así aciertan a quemarropa) y se dibujan desde el
   * cañón: en el primer frame ya lo pasaron.
   */
  private spawnBullet(
    x: number,
    y: number,
    angle: number,
    kind: BulletKind,
    damage: number,
    range: number,
    opts: { fullLevel?: 0 | 1 | 2; target?: BulletTarget; speed?: number } = {}
  ): void {
    const tex = kind === 'full' ? 'gs_bullet_full' : kind === 'half' ? 'gs_coin_half' : 'gs_bullet';
    const img = this.host.scene.add.image(x, y, tex).setDepth(11).setRotation(angle);
    this.bullets.push({
      img,
      x,
      y,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      speed: opts.speed ?? (kind === 'full' ? GS.bulletSpeed * 0.8 : GS.bulletSpeed),
      traveled: 0,
      range,
      damage,
      kind,
      fullLevel: opts.fullLevel ?? 0,
      target: opts.target ?? null
    });
  }

  // ----------------------------- qorilazo -----------------------------
  secondaryDown(): void {
    if (this.lassoCooldownMs > 0 || this.deadEyeChanneling || this.fullCharging) return;
    const { host } = this;
    const p = host.sprite;
    const angle = host.aimAngle();
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const len = GS.lasso.length;
    this.lassoCooldownMs = GS.lasso.cooldownMs;
    this.lassoMs = GS.lasso.activeMs;
    this.lassoAngle = angle;
    host.state.facingAngle = angle;
    playPlayerSlash(p, angle);
    sfx.lasso();

    // Enemigos tocados por la cuerda: empuje según su vida; la punta además aturde
    const enemies = host.enemies();
    for (const e of [...enemies.activeEnemies]) {
      if (e.dead) continue;
      const rx = e.sprite.x - p.x;
      const ry = e.sprite.y - p.y;
      const along = rx * dirX + ry * dirY;
      const body = e.sprite.body as Phaser.Physics.Arcade.Body;
      const r = body.halfWidth;
      if (along < -r || along > len + r) continue;
      const perp = Math.abs(rx * dirY - ry * dirX);
      if (perp > GS.lasso.width / 2 + r) continue;
      const speed = lassoPushSpeed(e.maxHp);
      if (speed > 0) enemies.pullEnemyTowards(e, p.x, p.y, -speed);
      host.sparks(e.sprite.x, e.sprite.y, 0xfbbf24, 4);
      if (isLassoTip(along, len)) {
        this.delayed(170, () => {
          if (!e.dead) enemies.stunEnemy(e, GS.lasso.tipStunMs);
        });
      }
    }

    // Deshace las balas que toca a lo largo de la cuerda
    let cut = 0;
    for (let d = 18; d <= len; d += 22) {
      const x = p.x + dirX * d;
      const y = p.y + dirY * d;
      cut += enemies.destroyBulletsInCircle(x, y, 18);
      if (this.inBossRoom()) cut += host.boss().destroyBulletsInCircle(x, y, 18);
    }
    if (cut > 0) {
      sfx.ricochet();
      host.sparks(p.x + dirX * len * 0.6, p.y + dirY * len * 0.6, 0xfef3c7, 5);
    }
  }

  secondaryUp(): void {
    // El latigazo es instantáneo: no hay nada que soltar
  }

  // ----------------------------- habilidades -----------------------------
  skillDown(id: SkillId): void {
    if (id === 'deadeye') {
      if (this.deadEyeChanneling) this.fireDeadEye();
      else this.startDeadEye();
      return;
    }
    if (this.deadEyeChanneling || this.fullCharging || this.fanAiming) return;
    if (id === 'fullshot') this.startFullShot();
    else if (id === 'fanning') this.startFanning();
    else if (id === 'coinshot') this.throwCoin();
  }

  skillUp(id: SkillId): void {
    if (id === 'fullshot' && this.fullCharging) this.releaseFullShot();
    if (id === 'fanning' && this.fanAiming) this.fireFanning();
  }

  // Full shot ---------------------------------------------------------------
  private startFullShot(): void {
    if (!this.preCheck('fullshot') || !this.needAmmo(1)) return;
    const st = computeSkillStats(this.run, 'fullshot');
    if (!hasMana(this.run, st.manaCost)) return this.failMana('fullshot');
    this.fullCharging = true;
    this.fullChargeMs = 0;
    this.fullLevelShown = 0;
  }

  private releaseFullShot(): void {
    this.fullCharging = false;
    const st = computeSkillStats(this.run, 'fullshot');
    const level = fullShotLevel(this.fullChargeMs, st.durationMs);
    // Soltar antes de la carga 1 no dispara ni gasta nada
    if (level === 0) return;
    if (isReloading(this.gun) || this.gun.ammo < 1) return;
    if (!trySpendMana(this.run, st.manaCost)) return this.failMana('fullshot');
    const angle = this.host.aimAngle();
    spendAmmo(this.gun, 1);
    this.host.state.facingAngle = angle;
    playPlayerSlash(this.host.sprite, angle);
    sfx.gunShot();
    sfx.skillCast();
    const m = this.muzzle(angle);
    this.flash(m.x, m.y, 0xfb923c);
    this.host.scene.cameras.main.shake(90, 0.004);
    this.spawnBullet(this.host.sprite.x, this.host.sprite.y, angle, 'full', st.damage, st.range, { fullLevel: level });
    this.castDone('fullshot', level);
  }

  private explode(x: number, y: number, damage: number, hitBoss: boolean): void {
    const { host } = this;
    const scene = host.scene;
    const r = GS.fullShot.radius;
    const ring = scene.add.circle(x, y, r * 0.35, 0xfb923c, 0.55).setDepth(13);
    scene.tweens.add({ targets: ring, scale: 2.9, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
    host.sparks(x, y, 0xf97316, 10);
    sfx.explosion();
    scene.cameras.main.shake(120, 0.006);
    const enemies = host.enemies();
    for (const e of [...enemies.activeEnemies]) {
      if (e.dead) continue;
      const rr = (e.sprite.body as Phaser.Physics.Arcade.Body).halfWidth;
      if (Phaser.Math.Distance.Between(x, y, e.sprite.x, e.sprite.y) <= r + rr) {
        enemies.damageEnemy(e, damage, x, y, 300);
      }
    }
    if (hitBoss && this.bossAlive() && host.boss().bossOverlaps(x, y, r)) {
      host.boss().damageBossDirect(damage, (m) => host.toast(m), () => host.onBossDefeated());
    }
  }

  /** La bala cargada llegó a algo: 1 o 2 explosiones. `bossAlreadyHit` = la bala ya dañó al jefe. */
  private detonate(b: Bullet, bossAlreadyHit: boolean): void {
    this.explode(b.x, b.y, b.damage, !bossAlreadyHit);
    if (b.fullLevel >= 2) {
      const { x, y, damage } = b;
      this.delayed(GS.fullShot.secondBlastDelayMs, () => this.explode(x, y, damage, true));
    }
  }

  // Fanning -----------------------------------------------------------------
  private startFanning(): void {
    if (!this.preCheck('fanning') || !this.needAmmo(1)) return;
    if (!hasMana(this.run, this.scaledCost('fanning', 1 / 6))) return this.failMana('fanning');
    this.fanAiming = true;
  }

  private fireFanning(): void {
    this.fanAiming = false;
    if (isReloading(this.gun) || this.gun.ammo <= 0) return;
    const st = computeSkillStats(this.run, 'fanning');
    const costPer = this.scaledCost('fanning', 1 / 6);
    const n = Math.min(this.gun.ammo, Math.floor((this.run.mana + 1e-6) / costPer));
    if (n <= 0) return this.failMana('fanning');
    trySpendMana(this.run, costPer * n);
    // Vacía el tambor: recarga automática después
    spendAmmo(this.gun, this.gun.ammo);
    const angle = this.host.aimAngle();
    this.host.state.facingAngle = angle;
    playPlayerSlash(this.host.sprite, angle);
    const m = this.muzzle(angle);
    const angles = fanningAngles(n, angle, Phaser.Math.DegToRad(GS.fanning.halfAngleDeg));
    angles.forEach((a, i) => {
      this.delayed(i * 28, () => {
        sfx.gunShot();
        this.flash(m.x, m.y);
        this.spawnBullet(this.host.sprite.x, this.host.sprite.y, a, 'fan', st.damage, st.range);
      });
    });
    this.host.scene.cameras.main.shake(110, 0.005);
    this.castDone('fanning', n);
  }

  // Coin shot ---------------------------------------------------------------
  private throwCoin(): void {
    if (!this.run.skillsUnlocked.includes('coinshot')) {
      this.preCheck('coinshot');
      return;
    }
    const slot = this.coinCooldowns.findIndex((c) => c <= 0);
    if (slot < 0) return;
    const st = computeSkillStats(this.run, 'coinshot');
    if (!trySpendMana(this.run, st.manaCost)) return this.failMana('coinshot');
    this.coinCooldowns[slot] = SKILL_BY_ID.coinshot.cooldownMs;
    const { host } = this;
    const p = host.sprite;
    const angle = host.aimAngle();
    const scene = host.scene;
    const shadow = scene.add.ellipse(p.x, p.y + 14, 10, 4, 0x000000, 0.35).setDepth(9);
    const img = scene.add.image(p.x, p.y, 'gs_coin').setDepth(12);
    this.coins.push({
      img,
      shadow,
      startX: p.x,
      startY: p.y + 6,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      dist: st.range,
      ageMs: 0,
      lifeMs: st.durationMs,
      x: p.x,
      y: p.y,
      groundX: p.x,
      groundY: p.y + 6,
      stopped: false
    });
    sfx.coin();
    this.castDone('coinshot');
  }

  private updateCoins(delta: number): void {
    for (const c of this.coins) {
      c.ageMs += delta;
      const t = Math.min(1, c.ageMs / c.lifeMs);
      const ease = 1 - (1 - t) * (1 - t);
      // Choca con rocas y muros: sigue en el aire pero ya no avanza
      if (!c.stopped) {
        const gx = c.startX + c.dirX * c.dist * ease;
        const gy = c.startY + c.dirY * c.dist * ease;
        if (this.host.isBlocked(gx, gy)) c.stopped = true;
        else {
          c.groundX = gx;
          c.groundY = gy;
        }
      }
      const gx = c.groundX;
      const gy = c.groundY;
      const h = Math.sin(Math.PI * t) * 46;
      c.x = gx;
      c.y = gy - h;
      c.shadow.setPosition(gx, gy + 8);
      c.img.setPosition(c.x, c.y);
      c.img.setScale(Math.max(0.15, Math.abs(Math.cos(c.ageMs * 0.025))), 1);
      if (isCoinGlowing(c.ageMs)) c.img.setTint(0xffffff).setScale(1.35, 1.35);
      else c.img.clearTint();
    }
    const landed = this.coins.filter((c) => c.ageMs >= c.lifeMs);
    if (landed.length === 0) return;
    for (const c of landed) this.removeCoin(c);
  }

  private removeCoin(c: Coin): void {
    c.img.destroy();
    c.shadow.destroy();
    this.coins = this.coins.filter((x) => x !== c);
  }

  /** Una bala le dio a la moneda: se parte en dos y cada mitad busca un enemigo cercano. */
  private splitCoin(c: Coin, baseDamage: number): void {
    const { host } = this;
    const mult = coinMultiplier(c.ageMs, c.lifeMs);
    const damage = Math.round(baseDamage * mult);
    const candidates: { target: BulletTarget; d: number }[] = [];
    for (const e of host.enemies().activeEnemies) {
      if (e.dead) continue;
      const d = Phaser.Math.Distance.Between(c.x, c.y, e.sprite.x, e.sprite.y);
      if (d <= GS.coin.seekRadius) candidates.push({ target: e, d });
    }
    const bossSprite = host.boss().sprite;
    if (this.bossAlive() && bossSprite) {
      const d = Phaser.Math.Distance.Between(c.x, c.y, bossSprite.x, bossSprite.y);
      if (d <= GS.coin.seekRadius * 1.4) candidates.push({ target: 'boss', d });
    }
    candidates.sort((a, b) => a.d - b.d);
    const targets: BulletTarget[] =
      candidates.length === 0
        ? [null, null]
        : candidates.length === 1
          ? [candidates[0].target, candidates[0].target]
          : [candidates[0].target, candidates[1].target];

    const glow = isCoinGlowing(c.ageMs);
    sfx.ricochet();
    host.sparks(c.x, c.y, glow ? 0xffffff : 0xfacc15, glow ? 10 : 6);
    this.floatText(c.x, c.y - 12, `×${mult.toFixed(2)}`, glow ? '#ffffff' : '#fde047');
    const spread = Math.random() * Math.PI;
    targets.forEach((target, i) => {
      const pos = this.targetPos(target);
      const angle = pos ? Math.atan2(pos.y - c.y, pos.x - c.x) : spread + i * Math.PI;
      this.spawnBullet(c.x, c.y, angle, 'half', damage, pos ? GS.coin.seekRadius * 2 : 160, {
        target,
        speed: GS.bulletSpeed * 1.4
      });
    });
    this.removeCoin(c);
  }

  private targetPos(t: BulletTarget): { x: number; y: number } | null {
    if (t === 'boss') {
      const s = this.host.boss().sprite;
      return s && this.bossAlive() ? { x: s.x, y: s.y } : null;
    }
    if (t && !t.dead) return { x: t.sprite.x, y: t.sprite.y };
    return null;
  }

  private floatText(x: number, y: number, text: string, color: string): void {
    const scene = this.host.scene;
    const t = scene.add
      .text(x, y, text, { fontFamily: 'monospace', fontSize: '13px', color, stroke: '#000000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(16);
    scene.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 650, onComplete: () => t.destroy() });
  }

  // Dead Eye ----------------------------------------------------------------
  private deadEyeCost(): number {
    return this.scaledCost('deadeye', 1 / 3);
  }

  private startDeadEye(): void {
    if (this.fullCharging || this.fanAiming) return;
    if (!this.preCheck('deadeye')) return;
    const ammo = isReloading(this.gun) ? 0 : this.gun.ammo;
    if (deadEyeShotsAvailable(ammo, this.run.mana, this.deadEyeCost()) <= 0) {
      if (ammo < GS.deadEye.bulletsPerShot) this.host.toast('🔫 Dead Eye necesita 2 balas por tiro.');
      else this.failMana('deadeye');
      return;
    }
    this.deadEyeChanneling = true;
    this.deadEyeMs = 0;
    this.marked = [];
    sfx.skillCharge();
    this.host.toast('🎯 Dead Eye: el daño asegurado sube… pulsa [X] otra vez para disparar.');
  }

  /** Objetivos en alcance: enemigos y el jefe (si se le puede pegar). */
  private deadEyeCandidates(range: number): MarkedTarget[] {
    const p = this.host.sprite;
    const out: MarkedTarget[] = [];
    this.host.enemies().activeEnemies.forEach((e, i) => {
      if (e.dead || e.hp <= 0) return;
      if (Phaser.Math.Distance.Between(p.x, p.y, e.sprite.x, e.sprite.y) > range) return;
      out.push({ id: i, hp: e.hp, maxHp: e.maxHp, isBoss: false, enemy: e });
    });
    const boss = this.host.boss();
    if (this.bossAlive() && boss.state && boss.sprite) {
      if (Phaser.Math.Distance.Between(p.x, p.y, boss.sprite.x, boss.sprite.y) <= range) {
        out.push({ id: -1, hp: boss.state.hp, maxHp: boss.state.maxHp, isBoss: true, enemy: null });
      }
    }
    return out;
  }

  private fireDeadEye(): void {
    this.deadEyeChanneling = false;
    const st = computeSkillStats(this.run, 'deadeye');
    const targets = this.marked;
    this.clearMarks();
    const ammo = isReloading(this.gun) ? 0 : this.gun.ammo;
    const cost = this.deadEyeCost();
    const available = deadEyeShotsAvailable(ammo, this.run.mana, cost);
    const secured = deadEyeSecured(this.deadEyeMs, st.durationMs, targets);
    const shots = planDeadEye(targets, available, secured, st.damage);
    if (shots.length === 0) {
      this.host.toast('🎯 Dead Eye: sin objetivos o sin daño asegurado.');
      return;
    }
    // Los tiros que sobran no se gastan
    trySpendMana(this.run, cost * shots.length);
    spendAmmo(this.gun, shots.length * GS.deadEye.bulletsPerShot);
    const { host } = this;
    shots.forEach((shot, i) => {
      const t = targets.find((x) => x.id === shot.id);
      if (!t) return;
      this.delayed(i * 120, () => {
        const p = host.sprite;
        const pos = t.enemy ? this.targetPos(t.enemy) : this.targetPos('boss');
        if (!pos) return;
        const angle = Math.atan2(pos.y - p.y, pos.x - p.x);
        host.state.facingAngle = angle;
        playPlayerSlash(p, angle);
        sfx.gunShot();
        this.tracer(p.x, p.y, pos.x, pos.y);
        if (t.enemy) {
          host.sparks(pos.x, pos.y, 0xef4444, 8);
          host.enemies().damageEnemy(t.enemy, shot.damage, p.x, p.y, 220);
        } else {
          host.boss().damageBossDirect(shot.damage, (m) => host.toast(m), () => host.onBossDefeated());
        }
        this.floatText(pos.x, pos.y - 26, `-${shot.damage}`, '#f87171');
      });
    });
    this.host.scene.cameras.main.flash(120, 255, 240, 200);
    this.castDone('deadeye', shots.length);
  }

  private tracer(x1: number, y1: number, x2: number, y2: number): void {
    const g = this.host.scene.add.graphics().setDepth(14);
    g.lineStyle(3, 0xfef3c7, 0.95);
    g.lineBetween(x1, y1, x2, y2);
    this.host.scene.tweens.add({ targets: g, alpha: 0, duration: 160, onComplete: () => g.destroy() });
  }

  private clearMarks(): void {
    for (const l of this.markLabels) l.setVisible(false);
  }

  private updateDeadEye(delta: number): void {
    if (!this.deadEyeChanneling) return;
    const st = computeSkillStats(this.run, 'deadeye');
    this.deadEyeMs = Math.min(st.durationMs, this.deadEyeMs + delta);
    this.marked = pickDeadEyeTargets(this.deadEyeCandidates(st.range));
    if (this.deadEyeMs >= st.durationMs) this.fireDeadEye();
  }

  // ----------------------------- bucle -----------------------------
  update(delta: number, held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void {
    // Teclas soltadas mientras había un modal abierto
    if (this.fullCharging && !held.skills.has('fullshot')) this.releaseFullShot();
    if (this.fanAiming && !held.skills.has('fanning')) this.fireFanning();

    for (const [id, cd] of this.cooldowns) if (cd > 0) this.cooldowns.set(id, cd - delta);
    for (let i = 0; i < this.coinCooldowns.length; i++) {
      if (this.coinCooldowns[i] > 0) this.coinCooldowns[i] -= delta;
    }
    if (this.lassoCooldownMs > 0) this.lassoCooldownMs -= delta;
    if (this.lassoMs > 0) this.lassoMs -= delta;
    if (tickGun(this.gun, delta)) sfx.reload();

    if (this.fullCharging) {
      const st = computeSkillStats(this.run, 'fullshot');
      this.fullChargeMs = Math.min(st.durationMs, this.fullChargeMs + delta);
      const level = fullShotLevel(this.fullChargeMs, st.durationMs);
      if (level > this.fullLevelShown) {
        this.fullLevelShown = level;
        sfx.skillCharge();
        this.host.sparks(this.host.sprite.x, this.host.sprite.y, level === 2 ? 0xfde047 : 0xfb923c, 5);
      }
    }
    this.updateDeadEye(delta);
    this.updateCoins(delta);
    this.updateBullets(delta);
    this.draw();
  }

  private updateBullets(delta: number): void {
    if (this.bullets.length === 0) return;
    const { host } = this;
    const enemies = host.enemies();
    const room = host.currentRoom();
    const minX = ROOM_BOUNDS.x;
    const maxX = ROOM_BOUNDS.x + ROOM_BOUNDS.w;
    const minY = ROOM_BOUNDS.y;
    const maxY = ROOM_BOUNDS.y + ROOM_BOUNDS.h;
    const survivors: Bullet[] = [];

    for (const b of this.bullets) {
      let alive = true;
      let remaining = (b.speed * delta) / 1000;
      // Las mitades de moneda giran hacia su objetivo
      if (b.kind === 'half' && b.target) {
        const pos = this.targetPos(b.target);
        if (pos) {
          const a = Math.atan2(pos.y - b.y, pos.x - b.x);
          b.dirX = Math.cos(a);
          b.dirY = Math.sin(a);
          b.img.setRotation(a);
        } else b.target = null;
      }
      while (alive && remaining > 0) {
        const step = Math.min(BULLET_STEP, remaining);
        remaining -= step;
        b.x += b.dirX * step;
        b.y += b.dirY * step;
        b.traveled += step;

        // Fin del alcance o choque con roca/muro (las mitades de moneda rebotan por encima de las rocas)
        const outside = b.x < minX || b.x > maxX || b.y < minY || b.y > maxY;
        const blocked = b.kind === 'half' && b.target ? false : host.isBlocked(b.x, b.y);
        if (b.traveled >= b.range || outside || blocked) {
          if (b.kind === 'full') this.detonate(b, false);
          else if (outside || b.traveled < b.range) host.sparks(b.x, b.y, 0x9ca3af, 3);
          alive = false;
          break;
        }

        // Monedas en el aire (las mitades no rebotan en otras monedas)
        if (b.kind !== 'half') {
          const coin = this.coins.find((c) => Phaser.Math.Distance.Between(b.x, b.y, c.x, c.y) <= GS.coin.hitRadius);
          if (coin) {
            this.splitCoin(coin, b.damage);
            alive = false;
            break;
          }
        }

        // Enemigos
        let hitEnemy: ActiveEnemy | null = null;
        for (const e of enemies.activeEnemies) {
          if (e.dead) continue;
          const r = (e.sprite.body as Phaser.Physics.Arcade.Body).halfWidth + GS.bulletRadius;
          if (Math.abs(e.sprite.x - b.x) > r || Math.abs(e.sprite.y - b.y) > r) continue;
          if (Phaser.Math.Distance.Between(b.x, b.y, e.sprite.x, e.sprite.y) <= r) {
            hitEnemy = e;
            break;
          }
        }
        if (hitEnemy) {
          if (b.kind === 'full') this.detonate(b, false);
          else {
            host.sparks(b.x, b.y, b.kind === 'half' ? 0xfacc15 : 0xfef08a, 4);
            enemies.damageEnemy(hitEnemy, b.damage, b.x - b.dirX * 30, b.y - b.dirY * 30, 150);
            if (b.kind === 'normal' || b.kind === 'half') gainManaOnSwordHit(this.run);
          }
          alive = false;
          break;
        }

        // Jefe, orbes, tótems y sellos
        if (this.inBossRoom()) {
          const boss = host.boss();
          const hpBefore = boss.state?.hp ?? 0;
          if (boss.handlePlayerProjectile(b.x, b.y, GS.bulletRadius, b.damage, (m) => host.toast(m), () => host.onBossDefeated())) {
            if ((boss.state?.hp ?? 0) < hpBefore && (b.kind === 'normal' || b.kind === 'half')) gainManaOnSwordHit(this.run);
            host.sparks(b.x, b.y, 0xfef08a, 4);
            if (b.kind === 'full') this.detonate(b, true);
            alive = false;
            break;
          }
        }

        // Mecanismos de las salas de acertijo
        if (room.kind === 'PUZZLE' && !host.inHub()) {
          if (host.puzzles().handleSwordHit(room, b.x, b.y, 4, (m) => host.toast(m))) {
            host.sparks(b.x, b.y, 0xfef08a, 4);
            alive = false;
            break;
          }
        }
      }
      if (alive) {
        b.img.setPosition(b.x, b.y);
        survivors.push(b);
      } else b.img.destroy();
    }
    this.bullets = survivors;
  }

  // ----------------------------- dibujo -----------------------------
  private draw(): void {
    const { host } = this;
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
    gun.lineStyle(2, 0x9ca3af, 1);
    gun.lineBetween(hx, hy - 1, tx, ty - 1);
    const down = Math.cos(aim) >= 0 ? 1 : -1;
    gun.lineStyle(4, 0x78350f, 1);
    gun.lineBetween(hx, hy, hx - Math.cos(aim) * 3 - Math.sin(aim) * 6 * down, hy - Math.sin(aim) * 3 + Math.cos(aim) * 6 * down);

    // Recarga: arco alrededor del jugador
    if (isReloading(this.gun)) {
      const r = reloadRatio(this.gun);
      g.lineStyle(3, 0xfde68a, 0.85);
      g.beginPath();
      g.arc(p.x, p.y - 34, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * r, false);
      g.strokePath();
    }

    // Qorilazo: la cuerda ondulada hasta la punta
    if (this.lassoMs > 0) {
      const t = 1 - this.lassoMs / GS.lasso.activeMs;
      const len = GS.lasso.length * Math.min(1, 0.4 + t * 1.6);
      const dx = Math.cos(this.lassoAngle);
      const dy = Math.sin(this.lassoAngle);
      g.lineStyle(3, 0xa16207, 1);
      g.beginPath();
      g.moveTo(p.x, p.y);
      for (let d = 10; d <= len; d += 10) {
        const wave = Math.sin(d * 0.12 + t * 9) * 5 * (1 - d / (len + 1));
        g.lineTo(p.x + dx * d - dy * wave, p.y + dy * d + dx * wave);
      }
      g.strokePath();
      g.fillStyle(0xfacc15, 1);
      g.fillCircle(p.x + dx * len, p.y + dy * len, 4);
    }

    // Full shot cargando: anillo que se llena (naranja = carga 1, amarillo = carga 2)
    if (this.fullCharging) {
      const st = computeSkillStats(this.run, 'fullshot');
      const ratio = this.fullChargeMs / Math.max(1, st.durationMs);
      const level = fullShotLevel(this.fullChargeMs, st.durationMs);
      g.lineStyle(4, level === 2 ? 0xfde047 : level === 1 ? 0xfb923c : 0x94a3b8, 0.9);
      g.beginPath();
      g.arc(p.x, p.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
      g.strokePath();
      g.lineStyle(1, 0xfb923c, 0.5);
      g.lineBetween(p.x, p.y, p.x + Math.cos(aim) * 120, p.y + Math.sin(aim) * 120);
    }

    // Fanning: el cono mientras se apunta
    if (this.fanAiming) {
      const st = computeSkillStats(this.run, 'fanning');
      const half = Phaser.Math.DegToRad(GS.fanning.halfAngleDeg);
      g.fillStyle(0xfde68a, 0.14);
      g.slice(p.x, p.y, st.range, aim - half, aim + half, false);
      g.fillPath();
      g.lineStyle(2, 0xfde68a, 0.6);
      g.beginPath();
      g.arc(p.x, p.y, st.range, aim - half, aim + half, false);
      g.strokePath();
    }

    // Monedas brillando: halo
    for (const c of this.coins) {
      if (isCoinGlowing(c.ageMs)) {
        g.fillStyle(0xffffff, 0.35);
        g.fillCircle(c.x, c.y, 11);
      }
    }

    // Dead Eye: marcas sobre los objetivos con el daño que recibirá cada uno
    if (this.deadEyeChanneling) {
      const st = computeSkillStats(this.run, 'deadeye');
      const ratio = this.deadEyeMs / Math.max(1, st.durationMs);
      g.lineStyle(2, 0xef4444, 0.35);
      g.strokeCircle(p.x, p.y, st.range);
      const ammo = isReloading(this.gun) ? 0 : this.gun.ammo;
      const available = deadEyeShotsAvailable(ammo, this.run.mana, this.deadEyeCost());
      const secured = deadEyeSecured(this.deadEyeMs, st.durationMs, this.marked);
      const plan = planDeadEye(this.marked, available, secured, st.damage);
      this.marked.forEach((t, i) => {
        const pos = t.enemy ? this.targetPos(t.enemy) : this.targetPos('boss');
        if (!pos) return;
        const r = t.isBoss ? 46 : 20;
        g.lineStyle(2, 0xef4444, 0.9);
        g.strokeCircle(pos.x, pos.y, r * (1.6 - ratio * 0.6));
        g.lineBetween(pos.x - r - 6, pos.y, pos.x - r + 4, pos.y);
        g.lineBetween(pos.x + r - 4, pos.y, pos.x + r + 6, pos.y);
        g.lineBetween(pos.x, pos.y - r - 6, pos.x, pos.y - r + 4);
        g.lineBetween(pos.x, pos.y + r - 4, pos.x, pos.y + r + 6);
        const dmg = plan.filter((s) => s.id === t.id).reduce((n, s) => n + s.damage, 0);
        const label = this.markLabel(i);
        label.setPosition(pos.x, pos.y - r - 16).setText(dmg > 0 ? `${dmg}` : '·').setVisible(true);
      });
      for (let i = this.marked.length; i < this.markLabels.length; i++) this.markLabels[i].setVisible(false);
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
  movement(): KitMovement {
    if (this.deadEyeChanneling) return { mode: 'libre', speedFactor: 0.55 };
    if (this.fullCharging) return { mode: 'libre', speedFactor: 0.65 };
    if (this.fanAiming) return { mode: 'libre', speedFactor: 0.85 };
    return { mode: 'libre', speedFactor: 1 };
  }

  cancelHeld(): void {
    this.fullCharging = false;
    this.fanAiming = false;
    if (this.deadEyeChanneling) {
      this.deadEyeChanneling = false;
      this.clearMarks();
    }
  }

  clear(): void {
    this.roomToken++;
    for (const b of this.bullets) b.img.destroy();
    this.bullets = [];
    for (const c of [...this.coins]) this.removeCoin(c);
    this.cancelHeld();
    this.lassoMs = 0;
    this.fxGfx.clear();
  }

  cooldownRemaining(id: SkillId): number {
    if (id === 'coinshot') {
      if (readyCoins(this.coinCooldowns) > 0) return 0;
      return Math.max(0, Math.min(...this.coinCooldowns));
    }
    return Math.max(0, this.cooldowns.get(id) ?? 0);
  }

  hud(): ClassKitHud {
    let charge: ClassKitHud['charge'] = null;
    if (this.fullCharging) {
      const st = computeSkillStats(this.run, 'fullshot');
      charge = { slot: 0, ratio: this.fullChargeMs / Math.max(1, st.durationMs) };
    } else if (this.deadEyeChanneling) {
      const st = computeSkillStats(this.run, 'deadeye');
      charge = { slot: 3, ratio: this.deadEyeMs / Math.max(1, st.durationMs) };
    }
    return {
      charge,
      ammo: { current: isReloading(this.gun) ? 0 : this.gun.ammo, max: GS.magazine, reloadRatio: reloadRatio(this.gun) },
      slotBadges: [null, null, `${readyCoins(this.coinCooldowns)}/${GS.coin.max}`, null]
    };
  }

  showsEquippedSword(): boolean {
    return false;
  }
}

/** Texturas pequeñas del pistolero (se generan una vez). */
function ensureTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('gs_bullet')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // Bala: cuerpo de latón con estela clara
  g.fillStyle(0x7c2d12, 1);
  g.fillRect(0, 2, 12, 5);
  g.fillStyle(0xfde68a, 1);
  g.fillRect(1, 3, 10, 3);
  g.fillStyle(0xfffbeb, 1);
  g.fillRect(8, 3, 3, 3);
  g.generateTexture('gs_bullet', 12, 9);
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
