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
  spendAmmo,
  tickGun,
  type DeadEyeShot,
  type DeadEyeTarget,
  type GunState
} from '../../rules/gunslinger';
import { gainManaOnSwordHit, hasMana, maxManaOf, trySpendMana } from '../../rules/mana';
import { computeSkillStats } from '../../rules/skills';
import { damageEnemy, destroyEnemyBulletsInCircle, pullEnemyTowards, stunEnemy } from '../enemySim';
import type { SimEnemy } from '../enemies/types';
import { pointInRects } from '../physics';
import { allocId } from '../world';
import { dist, emitFx, type ClassCtx, type ClassFx, type ClassMovement } from './types';

/**
 * v0.11.3: el PISTOLERO MOROCHUCO (antes la lógica de `game/classes/GunslingerKit.ts`), sin Phaser.
 *  - Clic / J: revólver de 6 balas; al vaciarse recarga solo (sin frenar al jugador).
 *  - Clic derecho: qorilazo. Empuja según la vida del enemigo (los jefes no se mueven), la punta
 *    además aturde y deshace las balas que toca. No hace daño.
 *  - Q Full shot (mantener): bala cargada que explota 1 o 2 veces.
 *  - R Fanning (mantener para ver el cono): vacía el tambor en abanico.
 *  - F Coin shot: lanza un real; si una bala lo golpea, se parte y las mitades buscan enemigos.
 *  - X Dead Eye: canaliza, marca hasta 3 objetivos y dispara de 1 a 3 tiros de 2 balas.
 * Las cifras salen de `BALANCE.gunslinger`, de `computeSkillStats` y de `rules/gunslinger.ts`.
 * Lo que antes era un `delayedCall` es una acción pendiente con su hora en `world.timeMs`.
 */

const GS = BALANCE.gunslinger;
/** Paso máximo de una bala por sub-paso (para no atravesar enemigos pequeños). */
const BULLET_STEP = 12;

export type BulletKind = 'normal' | 'full' | 'fan' | 'half';
/** Id de un enemigo, el jefe o nada. */
export type BulletTarget = number | 'boss' | null;

export interface SimPlayerBullet {
  id: number;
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

export interface SimCoin {
  id: number;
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

export interface MarkedTarget extends DeadEyeTarget {
  /** Id del enemigo (null = el jefe). */
  enemyId: number | null;
}

type PendingAction =
  | { at: number; a: 'stun'; enemyId: number; ms: number }
  | { at: number; a: 'blast'; x: number; y: number; damage: number }
  | { at: number; a: 'fan'; angle: number; damage: number; range: number; mx: number; my: number }
  | { at: number; a: 'deadeye'; enemyId: number | null; damage: number };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export class GunslingerSim {
  readonly gun: GunState = createGunState();
  readonly cooldowns = new Map<SkillId, number>();
  readonly coinCooldowns: number[] = new Array(GS.coin.max).fill(0);
  bullets: SimPlayerBullet[] = [];
  coins: SimCoin[] = [];
  private pending: PendingAction[] = [];

  // Qorilazo
  lassoCooldownMs = 0;
  lassoMs = 0;
  lassoAngle = 0;

  // Full shot
  fullCharging = false;
  fullChargeMs = 0;
  private fullLevelShown: 0 | 1 | 2 = 0;

  // Fanning
  fanAiming = false;

  // Dead Eye
  deadEyeChanneling = false;
  deadEyeMs = 0;
  marked: MarkedTarget[] = [];

  constructor(private readonly ctx: ClassCtx) {}

  // ----------------------------- utilidades -----------------------------
  private get run() {
    return this.ctx.run();
  }

  private fx(fx: ClassFx): void {
    emitFx(this.ctx, fx);
  }

  private bossAlive(): boolean {
    return this.ctx.boss()?.alive() ?? false;
  }

  private failMana(id: SkillId): void {
    this.fx({ k: 'sfx', name: 'noMana' });
    this.fx({ k: 'toast', msg: `💧 Maná insuficiente para ${SKILL_BY_ID[id].name}.` });
  }

  /** Desbloqueada y sin enfriamiento; si no, avisa (como el caballero). */
  private preCheck(id: SkillId): boolean {
    if (!this.run.skillsUnlocked.includes(id)) {
      this.fx({ k: 'toast', msg: `🔒 ${SKILL_BY_ID[id].name} aún no está desbloqueada (niveles 3 · 5 · 8 · 10).` });
      return false;
    }
    return (this.cooldowns.get(id) ?? 0) <= 0;
  }

  /** ¿Hay balas para disparar ya? Si recarga, lo dice. */
  private needAmmo(bullets: number): boolean {
    if (isReloading(this.gun)) {
      this.fx({ k: 'toast', msg: '🔄 Recargando el revólver…' });
      return false;
    }
    if (this.gun.ammo < bullets) {
      this.fx({ k: 'toast', msg: `🔫 Hacen falta ${bullets} balas.` });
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
    this.fx({ k: 'skillCast', id, tier: st.tier, level: this.run.level, charge });
  }

  private muzzle(angle: number): { x: number; y: number } {
    const p = this.ctx.player.body;
    return { x: p.x + Math.cos(angle) * 24, y: p.y + 2 + Math.sin(angle) * 20 };
  }

  private later(ms: number, action: DistributiveOmit<PendingAction, 'at'>): void {
    this.pending.push({ ...action, at: this.ctx.world.timeMs + ms } as PendingAction);
  }

  private isBlocked(x: number, y: number): boolean {
    return pointInRects(x, y, this.ctx.world.room.solids);
  }

  private enemyById(id: number): SimEnemy | null {
    const e = this.ctx.world.enemies.find((x) => x.id === id);
    return e && !e.dead ? e : null;
  }

  // ----------------------------- revólver -----------------------------
  primary(angle: number): void {
    const boss = this.ctx.boss();
    const p = this.ctx.player;
    // Sello 5/5 del Amaru: con la piedra en la mano, el clic la lanza
    if (boss && boss.carryingStone()) {
      boss.throwStone(p.body.x, p.body.y, angle);
      return;
    }
    if (this.fullCharging || this.deadEyeChanneling || this.fanAiming) return;
    if (!canFire(this.gun)) return;
    spendAmmo(this.gun, 1);
    p.state.facingAngle = angle;
    this.fx({ k: 'playerSlash', angle });
    this.fx({ k: 'sfx', name: 'gunShot' });
    const m = this.muzzle(angle);
    this.fx({ k: 'muzzle', x: m.x, y: m.y, color: 0xfde68a });
    this.spawnBullet(p.body.x, p.body.y, angle, 'normal', this.ctx.swordDamage(), GS.bulletRange);
  }

  /**
   * Las balas del jugador salen de su centro (así aciertan a quemarropa) y se dibujan desde el
   * cañón: en el primer frame ya lo pasaron.
   */
  spawnBullet(
    x: number,
    y: number,
    angle: number,
    kind: BulletKind,
    damage: number,
    range: number,
    opts: { fullLevel?: 0 | 1 | 2; target?: BulletTarget; speed?: number } = {}
  ): void {
    this.bullets.push({
      id: allocId(this.ctx.world),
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
    const { world } = this.ctx;
    const p = this.ctx.player.body;
    const angle = this.ctx.aim();
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const len = GS.lasso.length;
    this.lassoCooldownMs = GS.lasso.cooldownMs;
    this.lassoMs = GS.lasso.activeMs;
    this.lassoAngle = angle;
    this.ctx.player.state.facingAngle = angle;
    this.fx({ k: 'playerSlash', angle });
    this.fx({ k: 'sfx', name: 'lasso' });

    // Enemigos tocados por la cuerda: empuje según su vida; la punta además aturde
    for (const e of world.enemies) {
      if (e.dead) continue;
      const rx = e.body.x - p.x;
      const ry = e.body.y - p.y;
      const along = rx * dirX + ry * dirY;
      const r = e.body.r;
      if (along < -r || along > len + r) continue;
      const perp = Math.abs(rx * dirY - ry * dirX);
      if (perp > GS.lasso.width / 2 + r) continue;
      const speed = lassoPushSpeed(e.maxHp);
      if (speed > 0) pullEnemyTowards(e, p.x, p.y, -speed);
      this.fx({ k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfbbf24, n: 4 });
      if (isLassoTip(along, len)) this.later(170, { a: 'stun', enemyId: e.id, ms: GS.lasso.tipStunMs });
    }

    // Deshace las balas que toca a lo largo de la cuerda
    const boss = this.ctx.boss();
    let cut = 0;
    for (let d = 18; d <= len; d += 22) {
      const x = p.x + dirX * d;
      const y = p.y + dirY * d;
      cut += destroyEnemyBulletsInCircle(world, x, y, 18);
      if (boss) cut += boss.destroyBulletsInCircle(x, y, 18);
    }
    if (cut > 0) {
      this.fx({ k: 'sfx', name: 'ricochet' });
      this.fx({ k: 'sparks', x: p.x + dirX * len * 0.6, y: p.y + dirY * len * 0.6, color: 0xfef3c7, n: 5 });
    }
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

  /** Teclas soltadas mientras había un modal abierto. */
  reconcileHeld(skills: ReadonlySet<SkillId>): void {
    if (this.fullCharging && !skills.has('fullshot')) this.releaseFullShot();
    if (this.fanAiming && !skills.has('fanning')) this.fireFanning();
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

  releaseFullShot(): void {
    this.fullCharging = false;
    const st = computeSkillStats(this.run, 'fullshot');
    const level = fullShotLevel(this.fullChargeMs, st.durationMs);
    // Soltar antes de la carga 1 no dispara ni gasta nada
    if (level === 0) return;
    if (isReloading(this.gun) || this.gun.ammo < 1) return;
    if (!trySpendMana(this.run, st.manaCost)) return this.failMana('fullshot');
    const angle = this.ctx.aim();
    const p = this.ctx.player;
    spendAmmo(this.gun, 1);
    p.state.facingAngle = angle;
    this.fx({ k: 'playerSlash', angle });
    this.fx({ k: 'sfx', name: 'gunShot' });
    this.fx({ k: 'sfx', name: 'skillCast' });
    const m = this.muzzle(angle);
    this.fx({ k: 'muzzle', x: m.x, y: m.y, color: 0xfb923c });
    this.fx({ k: 'shake', ms: 90, intensity: 0.004 });
    this.spawnBullet(p.body.x, p.body.y, angle, 'full', st.damage, st.range, { fullLevel: level });
    this.castDone('fullshot', level);
  }

  private explode(x: number, y: number, damage: number, hitBoss: boolean): void {
    const r = GS.fullShot.radius;
    this.fx({ k: 'ring', x, y, radius: r * 0.35, color: 0xfb923c, alpha: 0.55, scale: 2.9, ms: 260 });
    this.fx({ k: 'sparks', x, y, color: 0xf97316, n: 10 });
    this.fx({ k: 'sfx', name: 'explosion' });
    this.fx({ k: 'shake', ms: 120, intensity: 0.006 });
    const { world } = this.ctx;
    for (const e of world.enemies) {
      if (e.dead) continue;
      if (dist(x, y, e.body.x, e.body.y) <= r + e.body.r) damageEnemy(world, e, damage, x, y, 300);
    }
    const boss = this.ctx.boss();
    if (hitBoss && boss && boss.alive() && boss.overlaps(x, y, r)) boss.damage(damage);
  }

  /** La bala cargada llegó a algo: 1 o 2 explosiones. `bossAlreadyHit` = la bala ya dañó al jefe. */
  private detonate(b: SimPlayerBullet, bossAlreadyHit: boolean): void {
    this.explode(b.x, b.y, b.damage, !bossAlreadyHit);
    if (b.fullLevel >= 2) this.later(GS.fullShot.secondBlastDelayMs, { a: 'blast', x: b.x, y: b.y, damage: b.damage });
  }

  // Fanning -----------------------------------------------------------------
  private startFanning(): void {
    if (!this.preCheck('fanning') || !this.needAmmo(1)) return;
    if (!hasMana(this.run, this.scaledCost('fanning', 1 / 6))) return this.failMana('fanning');
    this.fanAiming = true;
  }

  fireFanning(): void {
    this.fanAiming = false;
    if (isReloading(this.gun) || this.gun.ammo <= 0) return;
    const st = computeSkillStats(this.run, 'fanning');
    const costPer = this.scaledCost('fanning', 1 / 6);
    const n = Math.min(this.gun.ammo, Math.floor((this.run.mana + 1e-6) / costPer));
    if (n <= 0) return this.failMana('fanning');
    trySpendMana(this.run, costPer * n);
    // Vacía el tambor: recarga automática después
    spendAmmo(this.gun, this.gun.ammo);
    const angle = this.ctx.aim();
    this.ctx.player.state.facingAngle = angle;
    this.fx({ k: 'playerSlash', angle });
    const m = this.muzzle(angle);
    const angles = fanningAngles(n, angle, (GS.fanning.halfAngleDeg * Math.PI) / 180);
    angles.forEach((a, i) => this.later(i * 28, { a: 'fan', angle: a, damage: st.damage, range: st.range, mx: m.x, my: m.y }));
    this.fx({ k: 'shake', ms: 110, intensity: 0.005 });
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
    const p = this.ctx.player.body;
    const angle = this.ctx.aim();
    this.coins.push({
      id: allocId(this.ctx.world),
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
    this.fx({ k: 'sfx', name: 'coin' });
    this.castDone('coinshot');
  }

  private stepCoins(dt: number): void {
    if (this.coins.length === 0) return;
    for (const c of this.coins) {
      c.ageMs += dt;
      const t = Math.min(1, c.ageMs / c.lifeMs);
      const ease = 1 - (1 - t) * (1 - t);
      // Choca con rocas y muros: sigue en el aire pero ya no avanza
      if (!c.stopped) {
        const gx = c.startX + c.dirX * c.dist * ease;
        const gy = c.startY + c.dirY * c.dist * ease;
        if (this.isBlocked(gx, gy)) c.stopped = true;
        else {
          c.groundX = gx;
          c.groundY = gy;
        }
      }
      c.x = c.groundX;
      c.y = c.groundY - Math.sin(Math.PI * t) * 46;
    }
    if (this.coins.some((c) => c.ageMs >= c.lifeMs)) this.coins = this.coins.filter((c) => c.ageMs < c.lifeMs);
  }

  /** Una bala le dio a la moneda: se parte en dos y cada mitad busca un enemigo cercano. */
  private splitCoin(c: SimCoin, baseDamage: number): void {
    const mult = coinMultiplier(c.ageMs, c.lifeMs);
    const damage = Math.round(baseDamage * mult);
    const candidates: { target: BulletTarget; d: number }[] = [];
    for (const e of this.ctx.world.enemies) {
      if (e.dead) continue;
      const d = dist(c.x, c.y, e.body.x, e.body.y);
      if (d <= GS.coin.seekRadius) candidates.push({ target: e.id, d });
    }
    const bossPos = this.bossAlive() ? this.ctx.boss()?.position() : null;
    if (bossPos) {
      const d = dist(c.x, c.y, bossPos.x, bossPos.y);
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
    this.fx({ k: 'sfx', name: 'ricochet' });
    this.fx({ k: 'sparks', x: c.x, y: c.y, color: glow ? 0xffffff : 0xfacc15, n: glow ? 10 : 6 });
    this.fx({ k: 'floatText', x: c.x, y: c.y - 12, text: `×${mult.toFixed(2)}`, color: glow ? '#ffffff' : '#fde047' });
    const spread = this.ctx.world.rng.combat.next() * Math.PI;
    targets.forEach((target, i) => {
      const pos = this.targetPos(target);
      const angle = pos ? Math.atan2(pos.y - c.y, pos.x - c.x) : spread + i * Math.PI;
      this.spawnBullet(c.x, c.y, angle, 'half', damage, pos ? GS.coin.seekRadius * 2 : 160, {
        target,
        speed: GS.bulletSpeed * 1.4
      });
    });
    this.coins = this.coins.filter((x) => x !== c);
  }

  targetPos(t: BulletTarget): { x: number; y: number } | null {
    if (t === 'boss') return this.bossAlive() ? (this.ctx.boss()?.position() ?? null) : null;
    if (t === null) return null;
    const e = this.enemyById(t);
    return e ? { x: e.body.x, y: e.body.y } : null;
  }

  // Dead Eye ----------------------------------------------------------------
  deadEyeCost(): number {
    return this.scaledCost('deadeye', 1 / 3);
  }

  private startDeadEye(): void {
    if (this.fullCharging || this.fanAiming) return;
    if (!this.preCheck('deadeye')) return;
    const ammo = isReloading(this.gun) ? 0 : this.gun.ammo;
    if (deadEyeShotsAvailable(ammo, this.run.mana, this.deadEyeCost()) <= 0) {
      if (ammo < GS.deadEye.bulletsPerShot) this.fx({ k: 'toast', msg: '🔫 Dead Eye necesita 2 balas por tiro.' });
      else this.failMana('deadeye');
      return;
    }
    this.deadEyeChanneling = true;
    this.deadEyeMs = 0;
    this.marked = [];
    this.fx({ k: 'sfx', name: 'skillCharge' });
    this.fx({ k: 'toast', msg: '🎯 Dead Eye: el daño asegurado sube… pulsa [X] otra vez para disparar.' });
  }

  /** Objetivos en alcance: enemigos y el jefe (si se le puede pegar). */
  private deadEyeCandidates(range: number): MarkedTarget[] {
    const p = this.ctx.player.body;
    const out: MarkedTarget[] = [];
    for (const e of this.ctx.world.enemies) {
      if (e.dead || e.hp <= 0) continue;
      if (dist(p.x, p.y, e.body.x, e.body.y) > range) continue;
      out.push({ id: e.id, hp: e.hp, maxHp: e.maxHp, isBoss: false, enemyId: e.id });
    }
    const boss = this.ctx.boss();
    const pos = boss?.position();
    const hp = boss?.hp();
    if (boss && boss.alive() && pos && hp && dist(p.x, p.y, pos.x, pos.y) <= range) {
      out.push({ id: -1, hp: hp.hp, maxHp: hp.maxHp, isBoss: true, enemyId: null });
    }
    return out;
  }

  /** Plan de tiros con `targets` (la vista lo usa para mostrar el daño sobre cada marca). */
  deadEyePlan(targets: readonly MarkedTarget[] = this.marked): DeadEyeShot[] {
    const st = computeSkillStats(this.run, 'deadeye');
    const ammo = isReloading(this.gun) ? 0 : this.gun.ammo;
    const available = deadEyeShotsAvailable(ammo, this.run.mana, this.deadEyeCost());
    const secured = deadEyeSecured(this.deadEyeMs, st.durationMs, targets);
    return planDeadEye(targets, available, secured, st.damage);
  }

  private fireDeadEye(): void {
    this.deadEyeChanneling = false;
    const targets = this.marked;
    this.marked = [];
    const shots = this.deadEyePlan(targets);
    if (shots.length === 0) {
      this.fx({ k: 'toast', msg: '🎯 Dead Eye: sin objetivos o sin daño asegurado.' });
      return;
    }
    // Los tiros que sobran no se gastan
    trySpendMana(this.run, this.deadEyeCost() * shots.length);
    spendAmmo(this.gun, shots.length * GS.deadEye.bulletsPerShot);
    shots.forEach((shot, i) => {
      const t = targets.find((x) => x.id === shot.id);
      if (t) this.later(i * 120, { a: 'deadeye', enemyId: t.enemyId, damage: shot.damage });
    });
    this.fx({ k: 'flash', ms: 120, r: 255, g: 240, b: 200 });
    this.castDone('deadeye', shots.length);
  }

  private deadEyeShot(enemyId: number | null, damage: number): void {
    const p = this.ctx.player;
    const pos = this.targetPos(enemyId === null ? 'boss' : enemyId);
    if (!pos) return;
    const angle = Math.atan2(pos.y - p.body.y, pos.x - p.body.x);
    p.state.facingAngle = angle;
    this.fx({ k: 'playerSlash', angle });
    this.fx({ k: 'sfx', name: 'gunShot' });
    this.fx({ k: 'line', x0: p.body.x, y0: p.body.y, x1: pos.x, y1: pos.y, width: 3, color: 0xfef3c7, ms: 160 });
    if (enemyId !== null) {
      const e = this.enemyById(enemyId);
      this.fx({ k: 'sparks', x: pos.x, y: pos.y, color: 0xef4444, n: 8 });
      if (e) damageEnemy(this.ctx.world, e, damage, p.body.x, p.body.y, 220);
    } else {
      this.ctx.boss()?.damage(damage);
    }
    this.fx({ k: 'floatText', x: pos.x, y: pos.y - 26, text: `-${damage}`, color: '#f87171' });
  }

  private stepDeadEye(dt: number): void {
    if (!this.deadEyeChanneling) return;
    const st = computeSkillStats(this.run, 'deadeye');
    this.deadEyeMs = Math.min(st.durationMs, this.deadEyeMs + dt);
    this.marked = pickDeadEyeTargets(this.deadEyeCandidates(st.range));
    if (this.deadEyeMs >= st.durationMs) this.fireDeadEye();
  }

  // ----------------------------- acciones pendientes -----------------------------
  private runPending(): void {
    if (this.pending.length === 0) return;
    const now = this.ctx.world.timeMs;
    if (!this.pending.some((p) => p.at <= now)) return;
    const due = this.pending.filter((p) => p.at <= now);
    this.pending = this.pending.filter((p) => p.at > now);
    for (const act of due) {
      if (act.a === 'stun') {
        const e = this.enemyById(act.enemyId);
        if (e) stunEnemy(e, act.ms);
      } else if (act.a === 'blast') {
        this.explode(act.x, act.y, act.damage, true);
      } else if (act.a === 'fan') {
        const p = this.ctx.player.body;
        this.fx({ k: 'sfx', name: 'gunShot' });
        this.fx({ k: 'muzzle', x: act.mx, y: act.my, color: 0xfde68a });
        this.spawnBullet(p.x, p.y, act.angle, 'fan', act.damage, act.range);
      } else {
        this.deadEyeShot(act.enemyId, act.damage);
      }
    }
  }

  // ----------------------------- paso -----------------------------
  step(dt: number): void {
    this.runPending();
    for (const [id, cd] of this.cooldowns) if (cd > 0) this.cooldowns.set(id, cd - dt);
    for (let i = 0; i < this.coinCooldowns.length; i++) {
      if (this.coinCooldowns[i] > 0) this.coinCooldowns[i] -= dt;
    }
    if (this.lassoCooldownMs > 0) this.lassoCooldownMs -= dt;
    if (this.lassoMs > 0) this.lassoMs -= dt;
    if (tickGun(this.gun, dt)) this.fx({ k: 'sfx', name: 'reload' });

    if (this.fullCharging) {
      const st = computeSkillStats(this.run, 'fullshot');
      this.fullChargeMs = Math.min(st.durationMs, this.fullChargeMs + dt);
      const level = fullShotLevel(this.fullChargeMs, st.durationMs);
      if (level > this.fullLevelShown) {
        this.fullLevelShown = level;
        const p = this.ctx.player.body;
        this.fx({ k: 'sfx', name: 'skillCharge' });
        this.fx({ k: 'sparks', x: p.x, y: p.y, color: level === 2 ? 0xfde047 : 0xfb923c, n: 5 });
      }
    }
    this.stepDeadEye(dt);
    this.stepCoins(dt);
    this.stepBullets(dt);
  }

  private stepBullets(dt: number): void {
    if (this.bullets.length === 0) return;
    const { world } = this.ctx;
    const boss = this.ctx.boss();
    const bounds = world.room.bounds;
    const survivors: SimPlayerBullet[] = [];

    for (const b of this.bullets) {
      let alive = true;
      let remaining = (b.speed * dt) / 1000;
      // Las mitades de moneda giran hacia su objetivo
      if (b.kind === 'half' && b.target !== null) {
        const pos = this.targetPos(b.target);
        if (pos) {
          const a = Math.atan2(pos.y - b.y, pos.x - b.x);
          b.dirX = Math.cos(a);
          b.dirY = Math.sin(a);
        } else b.target = null;
      }
      while (alive && remaining > 0) {
        const step = Math.min(BULLET_STEP, remaining);
        remaining -= step;
        b.x += b.dirX * step;
        b.y += b.dirY * step;
        b.traveled += step;

        // Fin del alcance o choque con roca/muro (las mitades de moneda rebotan por encima de las rocas)
        const outside = b.x < bounds.minX || b.x > bounds.maxX || b.y < bounds.minY || b.y > bounds.maxY;
        const blocked = b.kind === 'half' && b.target !== null ? false : this.isBlocked(b.x, b.y);
        if (b.traveled >= b.range || outside || blocked) {
          if (b.kind === 'full') this.detonate(b, false);
          else if (outside || b.traveled < b.range) this.fx({ k: 'sparks', x: b.x, y: b.y, color: 0x9ca3af, n: 3 });
          alive = false;
          break;
        }

        // Monedas en el aire (las mitades no rebotan en otras monedas)
        if (b.kind !== 'half') {
          const coin = this.coins.find((c) => dist(b.x, b.y, c.x, c.y) <= GS.coin.hitRadius);
          if (coin) {
            this.splitCoin(coin, b.damage);
            alive = false;
            break;
          }
        }

        // Enemigos
        let hitEnemy: SimEnemy | null = null;
        for (const e of world.enemies) {
          if (e.dead) continue;
          const r = e.body.r + GS.bulletRadius;
          if (Math.abs(e.body.x - b.x) > r || Math.abs(e.body.y - b.y) > r) continue;
          if (dist(b.x, b.y, e.body.x, e.body.y) <= r) {
            hitEnemy = e;
            break;
          }
        }
        if (hitEnemy) {
          if (b.kind === 'full') this.detonate(b, false);
          else {
            this.fx({ k: 'sparks', x: b.x, y: b.y, color: b.kind === 'half' ? 0xfacc15 : 0xfef08a, n: 4 });
            damageEnemy(world, hitEnemy, b.damage, b.x - b.dirX * 30, b.y - b.dirY * 30, 150);
            if (b.kind === 'normal' || b.kind === 'half') gainManaOnSwordHit(this.run);
          }
          alive = false;
          break;
        }

        // Jefe, orbes, tótems y sellos
        if (boss) {
          const res = boss.projectile(b.x, b.y, GS.bulletRadius, b.damage);
          if (res.hit) {
            if (res.damaged && (b.kind === 'normal' || b.kind === 'half')) gainManaOnSwordHit(this.run);
            this.fx({ k: 'sparks', x: b.x, y: b.y, color: 0xfef08a, n: 4 });
            if (b.kind === 'full') this.detonate(b, true);
            alive = false;
            break;
          }
        }

        // Mecanismos de las salas de acertijo
        if (this.ctx.puzzleHit(b.x, b.y, 4)) {
          this.fx({ k: 'sparks', x: b.x, y: b.y, color: 0xfef08a, n: 4 });
          alive = false;
          break;
        }
      }
      if (alive) survivors.push(b);
    }
    this.bullets = survivors;
  }

  // ----------------------------- estado de la clase -----------------------------
  movement(): ClassMovement {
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
      this.marked = [];
    }
  }

  /** Limpia la sala: balas, monedas y lo pendiente (los efectos de la sala anterior se descartan). */
  clear(): void {
    this.pending = [];
    this.bullets = [];
    this.coins = [];
    this.cancelHeld();
    this.lassoMs = 0;
  }

  cooldownRemaining(id: SkillId): number {
    if (id === 'coinshot') {
      if (this.coinCooldowns.some((c) => c <= 0)) return 0;
      return Math.max(0, Math.min(...this.coinCooldowns));
    }
    return Math.max(0, this.cooldowns.get(id) ?? 0);
  }
}
