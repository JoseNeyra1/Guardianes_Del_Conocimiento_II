import {
  EMBISTE_TIER3,
  JUICIO_EXECUTE_MISSING_HP_RATIO,
  JUICIO_TIER3_MANA_REFUND,
  SIERRA_PULL,
  SIERRA_TIER3,
  SKILL_BY_ID,
  TAJO_FULL_CHARGE_DAMAGE_MULT,
  TAJO_FULL_CHARGE_MANA_MULT,
  TAJO_MIN_CHARGE_MS,
  TAJO_TIER3,
  type SkillId
} from '../../data/skillCatalog';
import { addMana, hasMana, isManaFull, trySpendMana } from '../../rules/mana';
import { computeSkillStats, embisteDurationMs } from '../../rules/skills';
import { damageEnemy, destroyEnemyBulletsInCircle, pullEnemyTowards, setEnemyVelocity, stunEnemy } from '../enemySim';
import type { SimEnemy } from '../enemies/types';
import { setPlayerVelocity } from '../player/playerSim';
import { allocId } from '../world';
import { clamp, dist, emitFx, wrapAngle, type ClassCtx, type ClassMovement } from './types';

/**
 * v0.11.3: las 4 habilidades del CABALLERO (antes `game/SkillSystem.ts`), sin Phaser:
 *  Q Embiste Lineal · R Sierra Remota · F Tajo de Onda Cargada (mantener) · X Juicio de Sobrecarga.
 * Toda cifra sale de `computeSkillStats` (tier por afinidad del Códice + nivel). Los efectos
 * (chispas, sonidos, anillos, sacudidas) salen como eventos `classFx`; la sierra, las ondas, la
 * carga del Tajo y el área del Juicio los dibuja la vista leyendo este estado.
 */

const EMBISTE_SPEED = 900;
const SAW_OUT_SPEED = 700;
const SAW_RETURN_SPEED = 820;
const SAW_SPIN_RADIUS = 66;
const SAW_TICK_MS = 250;
const TAJO_SPEED = 760;
const TAJO_STUN_MS = 650;
const JUICIO_TICK_MS = 200;
const JUICIO_PULL_SPEED = 240;

export interface SimWave {
  id: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  angle: number;
  scale: number;
  traveled: number;
  range: number;
  speed: number;
  damage: number;
  pierce: boolean;
  destroyBullets: boolean;
  stunMs: number;
  /** Ids de los enemigos ya golpeados. */
  hit: Set<number>;
  hitBoss: boolean;
  /** v0.10.0 (Tajo Tier III): golpes repetidos cada `tickMs` a lo que esté dentro de `radius`. */
  tickMs: number;
  tickDamage: number;
  tickTimer: number;
  /** Velocidad con la que arrastra a los enemigos que toca (0 = no arrastra). */
  push: number;
  radius: number;
}

export interface WaveOpts {
  damage: number;
  range: number;
  speed: number;
  pierce: boolean;
  destroyBullets: boolean;
  stunMs: number;
  scale?: number;
  tickMs?: number;
  tickDamage?: number;
  push?: number;
  radius?: number;
}

export interface SimSaw {
  x: number;
  y: number;
  state: 'OUT' | 'SPIN' | 'RETURN';
  dirX: number;
  dirY: number;
  traveled: number;
  range: number;
  spinMs: number;
  tickMs: number;
  damage: number;
  tier3: boolean;
}

export class KnightSim {
  readonly cooldowns: Partial<Record<SkillId, number>> = { embiste: 0, sierra: 0, tajo: 0, juicio: 0 };

  // Embiste
  embisteMs = 0;
  embisteDirX = 1;
  embisteDirY = 0;
  embisteSpeed = EMBISTE_SPEED;
  embisteHit = new Set<number>();
  embisteHitBoss = false;
  embisteDamage = 0;

  // Embiste Tier III: ráfaga de estocadas ([Q] otra vez dentro del embiste)
  stabsAvailable = false;
  stabGraceMs = 0;
  stabsLeft = 0;
  stabTickMs = 0;
  stabAngle = 0;
  stabDamage = 0;

  saw: SimSaw | null = null;

  // Tajo
  tajoCharging = false;
  tajoChargeMs = 0;
  tajoChargeSfxMs = 0;
  waves: SimWave[] = [];

  // Juicio
  juicioMs = 0;
  juicioX = 0;
  juicioY = 0;
  juicioTickMs = 0;
  juicioDamage = 0;
  juicioRange = 0;
  juicioTier3 = false;
  juicioKilled = false;

  constructor(private readonly ctx: ClassCtx) {}

  // ----------------------------- consultas -----------------------------
  cooldownRemaining(id: SkillId): number {
    return Math.max(0, this.cooldowns[id] ?? 0);
  }

  /** El arma está lanzada (Sierra): no hay ataque básico. */
  isSwordAway(): boolean {
    return this.saw !== null;
  }

  /** La habilidad controla el movimiento del jugador (embiste, carga o definitiva). */
  isLockingMovement(): boolean {
    return this.embisteMs > 0 || this.stabsLeft > 0 || this.tajoCharging || this.juicioMs > 0;
  }

  /** Inmunidad mientras dura la definitiva. */
  isInvulnerable(): boolean {
    return this.juicioMs > 0;
  }

  tajoChargeRatio(): number {
    const st = computeSkillStats(this.ctx.run(), 'tajo');
    return clamp(this.tajoChargeMs / Math.max(1, st.durationMs), 0, 1);
  }

  /** Movimiento del jugador según las habilidades (el escudo lo ajusta quien llama). */
  movement(libreFactor: number): ClassMovement {
    if (this.embisteMs > 0) return { mode: 'forzado', vx: this.embisteDirX * this.embisteSpeed, vy: this.embisteDirY * this.embisteSpeed };
    if (this.isLockingMovement()) return { mode: 'bloqueado' };
    return { mode: 'libre', speedFactor: libreFactor };
  }

  /** Limpia todo al cambiar de sala. */
  clear(): void {
    this.embisteMs = 0;
    this.stabsLeft = 0;
    this.stabsAvailable = false;
    this.stabGraceMs = 0;
    this.saw = null;
    this.tajoCharging = false;
    this.waves = [];
    this.juicioMs = 0;
  }

  // ----------------------------- lanzamiento -----------------------------
  private failCast(reason: 'locked' | 'mana', id: SkillId): void {
    const def = SKILL_BY_ID[id];
    if (reason === 'locked') {
      emitFx(this.ctx, { k: 'toast', msg: `🔒 ${def.name} aún no está desbloqueada (niveles 3 · 5 · 8 · 10).` });
    } else {
      emitFx(this.ctx, { k: 'sfx', name: 'noMana' });
      emitFx(this.ctx, {
        k: 'toast',
        msg: def.requiresFullMana ? `⚡ ${def.name} necesita la barra de maná LLENA.` : `💧 Maná insuficiente para ${def.name}.`
      });
    }
  }

  private preCheck(id: SkillId): boolean {
    if (!this.ctx.run().skillsUnlocked.includes(id)) {
      this.failCast('locked', id);
      return false;
    }
    if ((this.cooldowns[id] ?? 0) > 0) return false;
    if (this.isLockingMovement()) return false;
    return true;
  }

  private stopPlayer(): void {
    setPlayerVelocity(this.ctx.player, 0, 0);
  }

  tryCast(id: SkillId): void {
    if (id === 'tajo') {
      this.startTajoCharge();
      return;
    }
    // Embiste Tier III: [Q] otra vez mientras dura el embiste = ráfaga de estocadas (sin costo)
    if (id === 'embiste' && this.stabsAvailable && (this.embisteMs > 0 || this.stabGraceMs > 0)) {
      this.startStabs();
      return;
    }
    if (!this.preCheck(id)) return;
    const run = this.ctx.run();
    const st = computeSkillStats(run, id);

    if (id === 'embiste') {
      if (!trySpendMana(run, st.manaCost)) return this.failCast('mana', id);
      this.castEmbiste(st.damage, st.range, st.hasTier3);
    } else if (id === 'sierra') {
      if (this.saw) return;
      if (!trySpendMana(run, st.manaCost)) return this.failCast('mana', id);
      this.castSierra(st.damage, st.range, st.durationMs, st.hasTier3);
    } else if (id === 'juicio') {
      if (!isManaFull(run)) return this.failCast('mana', id);
      run.mana = 0;
      this.castJuicio(st.damage, st.range, st.durationMs, st.hasTier3);
    }
    this.cooldowns[id] = SKILL_BY_ID[id].cooldownMs;
    emitFx(this.ctx, { k: 'skillCast', id, tier: st.tier, level: run.level });
  }

  // ----------------------------- EMBISTE -----------------------------
  private castEmbiste(damage: number, range: number, tier3: boolean): void {
    const a = this.ctx.aim();
    this.embisteDirX = Math.cos(a);
    this.embisteDirY = Math.sin(a);
    this.embisteSpeed = tier3 ? EMBISTE_SPEED * EMBISTE_TIER3.speedMult : EMBISTE_SPEED;
    this.embisteMs = embisteDurationMs(range, EMBISTE_SPEED, tier3);
    this.stabsAvailable = tier3;
    this.stabGraceMs = 0;
    this.embisteHit.clear();
    this.embisteHitBoss = false;
    this.embisteDamage = damage;
    const p = this.ctx.player.body;
    emitFx(this.ctx, { k: 'sparks', x: p.x, y: p.y, color: 0xfbbf24, n: 8 });
  }

  private stepEmbiste(dt: number): void {
    if (this.embisteMs <= 0) return;
    const { world } = this.ctx;
    this.embisteMs -= dt;
    const p = this.ctx.player.body;
    emitFx(this.ctx, { k: 'ghost', color: 0xfbbf24 });

    for (const e of world.enemies) {
      if (this.embisteHit.has(e.id)) continue;
      if (dist(p.x, p.y, e.body.x, e.body.y) <= 50) {
        this.embisteHit.add(e.id);
        emitFx(this.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfde68a, n: 6 });
        damageEnemy(world, e, this.embisteDamage, p.x, p.y, 430);
      }
    }
    const boss = this.ctx.boss();
    if (boss && !this.embisteHitBoss && boss.overlaps(p.x, p.y, 30)) {
      this.embisteHitBoss = true;
      boss.damage(this.embisteDamage);
    }

    if (this.embisteMs <= 0) {
      // Estocada final: pequeño golpe en área al terminar
      const fx = p.x + this.embisteDirX * 30;
      const fy = p.y + this.embisteDirY * 30;
      emitFx(this.ctx, { k: 'ring', x: fx, y: fy, radius: 14, color: 0xfbbf24, alpha: 0.6, scale: 3.4, ms: 220 });
      for (const e of world.enemies) {
        if (this.embisteHit.has(e.id)) continue;
        if (dist(fx, fy, e.body.x, e.body.y) <= 64) {
          damageEnemy(world, e, Math.round(this.embisteDamage * 0.6), p.x, p.y, 380);
        }
      }
      this.stopPlayer();
      // Tier III: un pequeño margen para pulsar [Q] otra vez
      if (this.stabsAvailable) this.stabGraceMs = EMBISTE_TIER3.graceMs;
    }
  }

  // Embiste Tier III: ráfaga de estocadas ---------------------------------------------
  private startStabs(): void {
    const p = this.ctx.player.body;
    this.stabsAvailable = false;
    this.stabGraceMs = 0;
    this.embisteMs = 0;
    this.stopPlayer();
    this.stabAngle = this.ctx.aim();
    this.stabDamage = Math.max(1, Math.round(this.embisteDamage * EMBISTE_TIER3.stabDamageRatio));
    this.stabsLeft = EMBISTE_TIER3.stabs;
    this.stabTickMs = 0;
    this.embisteHitBoss = false;
    emitFx(this.ctx, { k: 'sfx', name: 'skillCast' });
    emitFx(this.ctx, { k: 'sparks', x: p.x, y: p.y, color: 0xfde68a, n: 8 });
    emitFx(this.ctx, { k: 'skillCast', id: 'embiste', tier: 3, level: this.ctx.run().level, charge: 2 });
  }

  private stab(index: number): void {
    const { world } = this.ctx;
    const p = this.ctx.player.body;
    const t3 = EMBISTE_TIER3;
    if (index % 2 === 0) emitFx(this.ctx, { k: 'playerSlash', angle: this.stabAngle });
    emitFx(this.ctx, { k: 'sfx', name: 'swordSlash' });
    emitFx(this.ctx, { k: 'stab', angle: this.stabAngle, range: t3.stabRange, halfArc: t3.stabHalfArc });

    for (const e of world.enemies) {
      if (e.dead) continue;
      const d = dist(p.x, p.y, e.body.x, e.body.y);
      const diff = Math.abs(wrapAngle(Math.atan2(e.body.y - p.y, e.body.x - p.x) - this.stabAngle));
      if (d <= t3.stabRange + 16 && diff <= t3.stabHalfArc + 0.25) {
        emitFx(this.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfef08a, n: 3 });
        // Empuje mínimo: la ráfaga mantiene al enemigo delante
        damageEnemy(world, e, this.stabDamage, p.x, p.y, t3.stabKnockback);
      }
    }
    const boss = this.ctx.boss();
    if (boss) {
      const bx = p.x + Math.cos(this.stabAngle) * t3.stabRange * 0.7;
      const by = p.y + Math.sin(this.stabAngle) * t3.stabRange * 0.7;
      if (boss.overlaps(bx, by, 30)) boss.damage(this.stabDamage);
    }
  }

  private stepStabs(dt: number): void {
    if (this.stabGraceMs > 0) {
      this.stabGraceMs -= dt;
      if (this.stabGraceMs <= 0) this.stabsAvailable = false;
    }
    if (this.stabsLeft <= 0) return;
    this.stopPlayer();
    this.stabTickMs -= dt;
    while (this.stabTickMs <= 0 && this.stabsLeft > 0) {
      this.stab(EMBISTE_TIER3.stabs - this.stabsLeft);
      this.stabsLeft -= 1;
      this.stabTickMs += EMBISTE_TIER3.stabIntervalMs;
    }
  }

  // ----------------------------- SIERRA -----------------------------
  private castSierra(damage: number, range: number, durationMs: number, tier3: boolean): void {
    const p = this.ctx.player.body;
    const a = this.ctx.aim();
    this.saw = {
      x: p.x,
      y: p.y,
      state: 'OUT',
      dirX: Math.cos(a),
      dirY: Math.sin(a),
      traveled: 0,
      range,
      spinMs: durationMs,
      tickMs: 0,
      damage,
      tier3
    };
  }

  private sawTick(s: SimSaw, radius: number): void {
    const { world } = this.ctx;
    for (const e of world.enemies) {
      if (dist(s.x, s.y, e.body.x, e.body.y) <= radius) {
        emitFx(this.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0x5eead4, n: 3 });
        damageEnemy(world, e, s.damage, s.x, s.y, 0);
      }
    }
    const boss = this.ctx.boss();
    if (boss && boss.overlaps(s.x, s.y, radius - 20)) boss.damage(s.damage);
  }

  /** Aspiradora de la Sierra: atrae a los enemigos cercanos hacia (x, y). */
  private sawPull(x: number, y: number): void {
    for (const e of this.ctx.world.enemies) {
      if (e.dead) continue;
      const d = dist(x, y, e.body.x, e.body.y);
      if (d > SIERRA_PULL.radius) continue;
      if (d <= SIERRA_PULL.minDist) {
        setEnemyVelocity(e, 0, 0);
        continue;
      }
      pullEnemyTowards(e, x, y, SIERRA_PULL.speed);
    }
  }

  private stepSierra(dt: number): void {
    const s = this.saw;
    if (!s) return;
    const p = this.ctx.player.body;
    const b = this.ctx.world.room.bounds;
    const minX = b.minX + 16;
    const maxX = b.maxX - 16;
    const minY = b.minY + 16;
    const maxY = b.maxY - 16;

    if (s.state === 'OUT') {
      const step = (SAW_OUT_SPEED * dt) / 1000;
      s.x += s.dirX * step;
      s.y += s.dirY * step;
      s.traveled += step;
      const hitEnemy = this.ctx.world.enemies.some((e) => dist(s.x, s.y, e.body.x, e.body.y) <= 34);
      const hitBoss = this.ctx.boss()?.overlaps(s.x, s.y, 10) ?? false;
      const hitWall = s.x <= minX || s.x >= maxX || s.y <= minY || s.y >= maxY;
      if (hitEnemy || hitBoss || hitWall || s.traveled >= s.range) {
        s.x = clamp(s.x, minX, maxX);
        s.y = clamp(s.y, minY, maxY);
        s.state = 'SPIN';
        s.tickMs = 0;
      }
    } else if (s.state === 'SPIN') {
      s.spinMs -= dt;
      s.tickMs -= dt;
      // v0.10.0: aspiradora. Atrae a los enemigos cercanos hacia el giro
      this.sawPull(s.x, s.y);
      if (s.tickMs <= 0) {
        s.tickMs = SAW_TICK_MS;
        this.sawTick(s, SAW_SPIN_RADIUS);
      }
      if (s.spinMs <= 0) s.state = 'RETURN';
    } else {
      const a = Math.atan2(p.y - s.y, p.x - s.x);
      // Tier III: vuelve lenta buscándote, sigue atrayendo y golpea en el camino
      const step = ((s.tier3 ? SIERRA_TIER3.returnSpeed : SAW_RETURN_SPEED) * dt) / 1000;
      s.x += Math.cos(a) * step;
      s.y += Math.sin(a) * step;
      if (s.tier3) {
        this.sawPull(s.x, s.y);
        s.tickMs -= dt;
        if (s.tickMs <= 0) {
          s.tickMs = SIERRA_TIER3.returnTickMs;
          this.sawTick(s, SIERRA_TIER3.returnRadius);
        }
      }
      if (dist(s.x, s.y, p.x, p.y) <= 28) {
        this.saw = null;
        emitFx(this.ctx, { k: 'sfx', name: 'puzzleStepOk' });
      }
    }
  }

  // ----------------------------- TAJO -----------------------------
  private startTajoCharge(): void {
    if (this.tajoCharging) return;
    if (!this.preCheck('tajo')) return;
    const st = computeSkillStats(this.ctx.run(), 'tajo');
    if (!hasMana(this.ctx.run(), st.manaCost)) return this.failCast('mana', 'tajo');
    this.tajoCharging = true;
    this.tajoChargeMs = 0;
    this.tajoChargeSfxMs = 0;
    this.stopPlayer();
  }

  /** Soltar [F]: lanza la onda si se cargó lo mínimo. */
  releaseTajo(): void {
    if (!this.tajoCharging) return;
    this.tajoCharging = false;
    if (this.tajoChargeMs < TAJO_MIN_CHARGE_MS) return;

    const run = this.ctx.run();
    const st = computeSkillStats(run, 'tajo');
    let ratio = this.tajoChargeRatio();
    let cost = st.manaCost * (1 + (TAJO_FULL_CHARGE_MANA_MULT - 1) * ratio);
    if (!hasMana(run, cost)) {
      // Con poco maná la carga se limita a lo que puedes pagar
      ratio = clamp((run.mana / st.manaCost - 1) / (TAJO_FULL_CHARGE_MANA_MULT - 1), 0, 1);
      cost = st.manaCost * (1 + (TAJO_FULL_CHARGE_MANA_MULT - 1) * ratio);
    }
    if (!trySpendMana(run, cost)) return this.failCast('mana', 'tajo');

    const dmg = Math.round(st.damage * (1 + (TAJO_FULL_CHARGE_DAMAGE_MULT - 1) * ratio));
    const a = this.ctx.aim();
    const p = this.ctx.player.body;
    if (st.hasTier3) {
      // v0.10.0 Tier III: onda lenta y grande que arrastra y daña por golpes repetidos
      this.spawnWave(p.x, p.y, a, {
        damage: 0,
        range: st.range,
        speed: TAJO_TIER3.speed,
        pierce: true,
        destroyBullets: false,
        stunMs: 0,
        scale: (1 + ratio * 0.6) * TAJO_TIER3.scale,
        tickMs: TAJO_TIER3.tickMs,
        tickDamage: Math.max(1, Math.round(dmg * TAJO_TIER3.tickDamageRatio)),
        push: TAJO_TIER3.push,
        radius: TAJO_TIER3.radius
      });
    } else {
      this.spawnWave(p.x, p.y, a, {
        damage: dmg,
        range: st.range,
        speed: TAJO_SPEED,
        // Atraviesa enemigos y recorre todo su alcance
        pierce: true,
        destroyBullets: false,
        stunMs: TAJO_STUN_MS,
        scale: 1 + ratio * 0.6
      });
    }
    this.cooldowns.tajo = SKILL_BY_ID.tajo.cooldownMs;
    emitFx(this.ctx, { k: 'shake', ms: 120, intensity: 0.006 });
    emitFx(this.ctx, { k: 'skillCast', id: 'tajo', tier: st.tier, level: run.level, charge: Math.round(ratio * 100) });
  }

  private stepTajoCharge(dt: number): void {
    if (!this.tajoCharging) return;
    const st = computeSkillStats(this.ctx.run(), 'tajo');
    this.tajoChargeMs = Math.min(st.durationMs, this.tajoChargeMs + dt);
    this.tajoChargeSfxMs -= dt;
    if (this.tajoChargeSfxMs <= 0 && this.tajoChargeMs < st.durationMs) {
      this.tajoChargeSfxMs = 180;
      emitFx(this.ctx, { k: 'sfx', name: 'skillCharge' });
    }
  }

  /** Onda a ras del suelo (Tajo y atributo ONDA_FINAL de la espada maestra). */
  spawnWave(x: number, y: number, angle: number, opts: WaveOpts): void {
    this.waves.push({
      id: allocId(this.ctx.world),
      x,
      y,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      angle,
      scale: opts.scale ?? 1,
      traveled: 0,
      range: opts.range,
      speed: opts.speed,
      damage: opts.damage,
      pierce: opts.pierce,
      destroyBullets: opts.destroyBullets,
      stunMs: opts.stunMs,
      hit: new Set(),
      hitBoss: false,
      tickMs: opts.tickMs ?? 0,
      tickDamage: opts.tickDamage ?? 0,
      tickTimer: 0,
      push: opts.push ?? 0,
      radius: opts.radius ?? 40
    });
  }

  private stepWaves(dt: number): void {
    if (this.waves.length === 0) return;
    const { world } = this.ctx;
    const boss = this.ctx.boss();
    const b = world.room.bounds;
    const survivors: SimWave[] = [];
    for (const w of this.waves) {
      const step = (w.speed * dt) / 1000;
      w.x += w.dirX * step;
      w.y += w.dirY * step;
      w.traveled += step;
      let consumed = false;

      // Tajo Tier III: arrastra a los que toca y los golpea cada `tickMs`
      if (w.tickMs > 0) {
        w.tickTimer -= dt;
        const tick = w.tickTimer <= 0;
        if (tick) w.tickTimer += w.tickMs;
        for (const e of world.enemies) {
          if (e.dead) continue;
          if (dist(w.x, w.y, e.body.x, e.body.y) > w.radius) continue;
          if (tick) {
            emitFx(this.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0x7dd3fc, n: 3 });
            if (damageEnemy(world, e, w.tickDamage, w.x, w.y, 0)) continue;
          }
          if (w.push > 0) {
            // Lo lleva pegado al frente de la onda: corre a lo sumo `push` para alcanzarlo
            const fx = w.x + w.dirX * 22;
            const fy = w.y + w.dirY * 22;
            const d = dist(e.body.x, e.body.y, fx, fy);
            if (d > 4) pullEnemyTowards(e, fx, fy, Math.min(w.push, Math.max(w.speed, d * 8)));
            else setEnemyVelocity(e, w.dirX * w.speed, w.dirY * w.speed);
          }
        }
        if (tick && boss && boss.overlaps(w.x, w.y, w.radius - 20)) boss.damage(w.tickDamage);
      } else {
        for (const e of world.enemies) {
          if (w.hit.has(e.id)) continue;
          if (dist(w.x, w.y, e.body.x, e.body.y) <= 40) {
            w.hit.add(e.id);
            emitFx(this.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0x7dd3fc, n: 6 });
            const killed = damageEnemy(world, e, w.damage, w.x - w.dirX * 40, w.y - w.dirY * 40, 360);
            if (!killed && w.stunMs > 0) stunEnemy(e, w.stunMs);
            if (!w.pierce) {
              consumed = true;
              break;
            }
          }
        }
        if (!consumed && !w.hitBoss && boss && boss.overlaps(w.x, w.y, 12)) {
          w.hitBoss = true;
          boss.damage(w.damage);
          if (!w.pierce) consumed = true;
        }
      }
      if (w.destroyBullets) {
        destroyEnemyBulletsInCircle(world, w.x, w.y, 34);
        boss?.destroyBulletsInCircle(w.x, w.y, 34);
      }
      const outOfRoom = w.x < b.minX + 16 || w.x > b.maxX - 16 || w.y < b.minY + 16 || w.y > b.maxY - 16;
      // Al final del recorrido la onda se desvanece (la vista la apaga; ya no hace daño)
      if (!(consumed || outOfRoom || w.traveled >= w.range)) survivors.push(w);
    }
    this.waves = survivors;
  }

  // ----------------------------- JUICIO -----------------------------
  private castJuicio(damage: number, range: number, durationMs: number, tier3: boolean): void {
    const p = this.ctx.player.body;
    // Si la Sierra está en el campo, la definitiva detona allí
    this.juicioX = this.saw ? this.saw.x : p.x;
    this.juicioY = this.saw ? this.saw.y : p.y;
    this.juicioMs = durationMs;
    this.juicioTickMs = 0;
    this.juicioDamage = damage;
    this.juicioRange = range;
    this.juicioTier3 = tier3;
    this.juicioKilled = false;
    this.stopPlayer();
    emitFx(this.ctx, { k: 'flash', ms: 160, r: 250, g: 204, b: 21 });
    emitFx(this.ctx, { k: 'toast', msg: '⚡ ¡JUICIO DE SOBRECARGA! Eres inmune mientras dura.' });
  }

  private juicioHit(e: SimEnemy, dmg: number): void {
    if (damageEnemy(this.ctx.world, e, dmg, this.juicioX, this.juicioY, 0)) this.juicioKilled = true;
  }

  private stepJuicio(dt: number): void {
    if (this.juicioMs <= 0) return;
    const { world } = this.ctx;
    const boss = this.ctx.boss();
    this.juicioMs -= dt;
    this.juicioTickMs -= dt;
    const cx = this.juicioX;
    const cy = this.juicioY;
    const pull = this.juicioRange * 1.7;

    for (const e of world.enemies) {
      const d = dist(cx, cy, e.body.x, e.body.y);
      if (d <= pull && d > 26) pullEnemyTowards(e, cx, cy, JUICIO_PULL_SPEED);
    }

    if (this.juicioTickMs <= 0 && this.juicioMs > 0) {
      this.juicioTickMs = JUICIO_TICK_MS;
      emitFx(this.ctx, { k: 'sfx', name: 'swordSlash' });
      for (const e of world.enemies) {
        if (dist(cx, cy, e.body.x, e.body.y) <= this.juicioRange) {
          emitFx(this.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfde047, n: 3 });
          this.juicioHit(e, this.juicioDamage);
        }
      }
      if (boss && boss.overlaps(cx, cy, this.juicioRange - 30)) boss.damage(this.juicioDamage);
      emitFx(this.ctx, { k: 'juicioSlash', x: cx, y: cy, radius: this.juicioRange });
    }

    if (this.juicioMs <= 0) {
      // Detonación final con bonus de ejecución sobre la vida faltante
      emitFx(this.ctx, { k: 'sfx', name: 'explosion' });
      emitFx(this.ctx, { k: 'shake', ms: 260, intensity: 0.016 });
      emitFx(this.ctx, { k: 'ring', x: cx, y: cy, radius: this.juicioRange * 0.4, color: 0xfde047, alpha: 0.7, scale: 2.8, ms: 320 });
      for (const e of world.enemies) {
        if (dist(cx, cy, e.body.x, e.body.y) <= this.juicioRange + 20) {
          const missing = e.maxHp - e.hp;
          this.juicioHit(e, Math.round(this.juicioDamage * 2.5 + missing * JUICIO_EXECUTE_MISSING_HP_RATIO));
        }
      }
      if (boss && boss.overlaps(cx, cy, this.juicioRange)) boss.damage(Math.round(this.juicioDamage * 2.5));
      if (this.juicioTier3 && this.juicioKilled) {
        addMana(this.ctx.run(), JUICIO_TIER3_MANA_REFUND);
        emitFx(this.ctx, { k: 'toast', msg: `⚡ Juicio Tier III: +${JUICIO_TIER3_MANA_REFUND} de maná devuelto.` });
      }
    }
  }

  // ----------------------------- paso -----------------------------
  step(dt: number): void {
    for (const id of Object.keys(this.cooldowns) as SkillId[]) {
      const cd = this.cooldowns[id] ?? 0;
      if (cd > 0) this.cooldowns[id] = cd - dt;
    }
    this.stepEmbiste(dt);
    this.stepStabs(dt);
    this.stepSierra(dt);
    this.stepTajoCharge(dt);
    this.stepWaves(dt);
    this.stepJuicio(dt);
  }
}
