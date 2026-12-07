import Phaser from 'phaser';
import {
  JUICIO_EXECUTE_MISSING_HP_RATIO,
  JUICIO_TIER3_MANA_REFUND,
  SKILL_BY_ID,
  TAJO_FULL_CHARGE_DAMAGE_MULT,
  TAJO_FULL_CHARGE_MANA_MULT,
  TAJO_MIN_CHARGE_MS,
  type SkillId
} from '../data/skillCatalog';
import { addMana, hasMana, isManaFull, trySpendMana } from '../rules/mana';
import { computeSkillStats } from '../rules/skills';
import { LOCAL_PLAYER } from '../scenes/rooms/types';
import { gameEvents } from './gameEvents';
import type { BossSystem } from './BossSystem';
import type { ActiveEnemy, EnemySystem } from './EnemySystem';
import { ROOM_BOUNDS } from './roomGeometry';
import { playerGhost } from './playerSprite';
import { runCtx } from './runContext';
import { sfx } from './soundFx';

/** Lo que el sistema de habilidades necesita de la escena de juego. */
export interface SkillHost {
  scene: Phaser.Scene;
  player: Phaser.Physics.Arcade.Sprite;
  enemies: EnemySystem;
  boss: BossSystem;
  isBossRoom(): boolean;
  aimAngle(): number;
  toast(msg: string): void;
  sparks(x: number, y: number, color: number, n: number): void;
  onBossDefeated(): void;
}

interface Wave {
  sprite: Phaser.GameObjects.Image;
  dirX: number;
  dirY: number;
  traveled: number;
  range: number;
  speed: number;
  damage: number;
  pierce: boolean;
  destroyBullets: boolean;
  stunMs: number;
  hit: Set<ActiveEnemy>;
  hitBoss: boolean;
}

/** Bordes de la sala actual (v0.8.5: las salas XL son más grandes). */
const minX = () => ROOM_BOUNDS.x + 16;
const maxX = () => ROOM_BOUNDS.x + ROOM_BOUNDS.w - 16;
const minY = () => ROOM_BOUNDS.y + 16;
const maxY = () => ROOM_BOUNDS.y + ROOM_BOUNDS.h - 16;

/**
 * Las 4 habilidades de `habilidades.md` en el motor:
 *  Q Embiste Lineal · R Sierra Remota · F Tajo de Onda Cargada (mantener) · X Juicio de Sobrecarga.
 * Toda cifra sale de `computeSkillStats` (tier por afinidad del Códice + nivel).
 */
export class SkillSystem {
  private host: SkillHost;
  private cooldowns: Partial<Record<SkillId, number>> = { embiste: 0, sierra: 0, tajo: 0, juicio: 0 };

  // Embiste
  private embisteMs = 0;
  private embisteDir = { x: 1, y: 0 };
  private embisteSpeed = 900;
  private embisteHit = new Set<ActiveEnemy>();
  private embisteHitBoss = false;
  private embisteDamage = 0;
  private embisteTier3 = false;
  private embisteFreeCharge = false;
  private embisteWasFree = false;

  // Sierra
  private saw: Phaser.GameObjects.Image | null = null;
  private sawState: 'OUT' | 'SPIN' | 'RETURN' = 'OUT';
  private sawDir = { x: 1, y: 0 };
  private sawTraveled = 0;
  private sawRange = 0;
  private sawSpinMs = 0;
  private sawTickMs = 0;
  private sawDamage = 0;
  private sawTier3 = false;
  private sawReturnHit = new Set<ActiveEnemy>();

  // Tajo
  private tajoCharging = false;
  private tajoChargeMs = 0;
  private tajoGfx: Phaser.GameObjects.Graphics | null = null;
  private tajoChargeSfxMs = 0;
  private waves: Wave[] = [];

  // Juicio
  private juicioMs = 0;
  private juicioCenter = { x: 0, y: 0 };
  private juicioTickMs = 0;
  private juicioDamage = 0;
  private juicioRange = 0;
  private juicioTier3 = false;
  private juicioKilled = false;
  private juicioGfx: Phaser.GameObjects.Graphics | null = null;

  constructor(host: SkillHost) {
    this.host = host;
  }

  // ----------------------------- consultas para PlayScene -----------------------------
  cooldownRemaining(id: SkillId): number {
    return Math.max(0, this.cooldowns[id] ?? 0);
  }

  /** El arma está lanzada (Sierra): no hay ataque básico. */
  isSwordAway(): boolean {
    return this.saw !== null;
  }

  /** La habilidad controla el movimiento del jugador (embiste, carga o definitiva). */
  isLockingMovement(): boolean {
    return this.embisteMs > 0 || this.tajoCharging || this.juicioMs > 0;
  }

  isEmbisteActive(): boolean {
    return this.embisteMs > 0;
  }

  embisteVelocity(): { x: number; y: number } {
    return { x: this.embisteDir.x * this.embisteSpeed, y: this.embisteDir.y * this.embisteSpeed };
  }

  /** Inmunidad mientras dura la definitiva. */
  isInvulnerable(): boolean {
    return this.juicioMs > 0;
  }

  isChargingTajo(): boolean {
    return this.tajoCharging;
  }

  tajoChargeRatio(): number {
    const st = computeSkillStats(runCtx.run, 'tajo');
    return Phaser.Math.Clamp(this.tajoChargeMs / Math.max(1, st.durationMs), 0, 1);
  }

  /** Limpia todo al cambiar de sala. */
  clear(): void {
    this.embisteMs = 0;
    this.saw?.destroy();
    this.saw = null;
    this.tajoCharging = false;
    this.tajoGfx?.destroy();
    this.tajoGfx = null;
    for (const w of this.waves) w.sprite.destroy();
    this.waves = [];
    this.juicioMs = 0;
    this.juicioGfx?.destroy();
    this.juicioGfx = null;
  }

  // ----------------------------- lanzamiento -----------------------------
  private failCast(reason: 'locked' | 'cooldown' | 'mana', id: SkillId): void {
    const def = SKILL_BY_ID[id];
    if (reason === 'locked') {
      this.host.toast(`🔒 ${def.name} aún no está desbloqueada (niveles 3 · 5 · 8 · 10).`);
    } else if (reason === 'mana') {
      sfx.noMana();
      this.host.toast(
        def.requiresFullMana
          ? `⚡ ${def.name} necesita la barra de maná LLENA.`
          : `💧 Maná insuficiente para ${def.name}.`
      );
    }
  }

  private preCheck(id: SkillId): boolean {
    const run = runCtx.run;
    if (!run.skillsUnlocked.includes(id)) {
      this.failCast('locked', id);
      return false;
    }
    if ((this.cooldowns[id] ?? 0) > 0) return false;
    if (this.isLockingMovement()) return false;
    return true;
  }

  tryCast(id: SkillId): void {
    if (id === 'tajo') {
      this.startTajoCharge();
      return;
    }
    if (!this.preCheck(id)) return;
    const run = runCtx.run;
    const st = computeSkillStats(run, id);

    if (id === 'embiste') {
      const free = this.embisteFreeCharge;
      if (!free && !trySpendMana(run, st.manaCost)) return this.failCast('mana', id);
      this.embisteFreeCharge = false;
      this.embisteWasFree = free;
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
    gameEvents.emit('skill-cast', { by: LOCAL_PLAYER, id, tier: st.tier, level: run.level });
  }

  // ----------------------------- EMBISTE -----------------------------
  private castEmbiste(damage: number, range: number, tier3: boolean): void {
    const a = this.host.aimAngle();
    this.embisteDir = { x: Math.cos(a), y: Math.sin(a) };
    this.embisteMs = (range / this.embisteSpeed) * 1000;
    this.embisteHit.clear();
    this.embisteHitBoss = false;
    this.embisteDamage = damage;
    this.embisteTier3 = tier3;
    this.host.sparks(this.host.player.x, this.host.player.y, 0xfbbf24, 8);
  }

  private updateEmbiste(delta: number): void {
    if (this.embisteMs <= 0) return;
    this.embisteMs -= delta;
    const p = this.host.player;

    // Estela
    if (Math.random() < 0.6) {
      const ghost = playerGhost(this.host.scene, p)
        .setAlpha(0.5)
        .setTintFill(0xfbbf24)
        .setDepth(9);
      this.host.scene.tweens.add({ targets: ghost, alpha: 0, duration: 200, onComplete: () => ghost.destroy() });
    }

    for (const e of [...this.host.enemies.activeEnemies]) {
      if (this.embisteHit.has(e)) continue;
      if (Phaser.Math.Distance.Between(p.x, p.y, e.sprite.x, e.sprite.y) <= 50) {
        this.embisteHit.add(e);
        this.host.sparks(e.sprite.x, e.sprite.y, 0xfde68a, 6);
        const killed = this.host.enemies.damageEnemy(e, this.embisteDamage, p.x, p.y, 430);
        if (killed && this.embisteTier3 && !this.embisteWasFree) {
          this.embisteFreeCharge = true;
          this.cooldowns.embiste = 0;
          this.host.toast('💨 ¡Embiste Tier III! Reinicio gratis disponible [Q].');
        }
      }
    }
    if (this.host.isBossRoom() && !this.embisteHitBoss && this.host.boss.bossOverlaps(p.x, p.y, 30)) {
      this.embisteHitBoss = true;
      this.host.boss.damageBossDirect(this.embisteDamage, (m) => this.host.toast(m), () => this.host.onBossDefeated());
    }

    if (this.embisteMs <= 0) {
      // Estocada final: pequeño golpe en área al terminar
      const fx = p.x + this.embisteDir.x * 30;
      const fy = p.y + this.embisteDir.y * 30;
      const ring = this.host.scene.add.circle(fx, fy, 14, 0xfbbf24, 0.6).setDepth(12);
      this.host.scene.tweens.add({ targets: ring, scale: 3.4, alpha: 0, duration: 220, onComplete: () => ring.destroy() });
      for (const e of [...this.host.enemies.activeEnemies]) {
        if (this.embisteHit.has(e)) continue;
        if (Phaser.Math.Distance.Between(fx, fy, e.sprite.x, e.sprite.y) <= 64) {
          this.host.enemies.damageEnemy(e, Math.round(this.embisteDamage * 0.6), p.x, p.y, 380);
        }
      }
      (p.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      if (this.embisteFreeCharge) this.cooldowns.embiste = 0;
    }
  }

  // ----------------------------- SIERRA -----------------------------
  private castSierra(damage: number, range: number, durationMs: number, tier3: boolean): void {
    const p = this.host.player;
    const a = this.host.aimAngle();
    this.sawDir = { x: Math.cos(a), y: Math.sin(a) };
    this.saw = this.host.scene.add.image(p.x, p.y, 'sword_pixel').setDepth(12).setScale(1.3);
    this.sawState = 'OUT';
    this.sawTraveled = 0;
    this.sawRange = range;
    this.sawSpinMs = durationMs;
    this.sawTickMs = 0;
    this.sawDamage = damage;
    this.sawTier3 = tier3;
    this.sawReturnHit.clear();
  }

  private sawTick(radius: number): void {
    if (!this.saw) return;
    for (const e of [...this.host.enemies.activeEnemies]) {
      if (Phaser.Math.Distance.Between(this.saw.x, this.saw.y, e.sprite.x, e.sprite.y) <= radius) {
        this.host.sparks(e.sprite.x, e.sprite.y, 0x5eead4, 3);
        this.host.enemies.damageEnemy(e, this.sawDamage, this.saw.x, this.saw.y, 0);
      }
    }
    if (this.host.isBossRoom() && this.host.boss.bossOverlaps(this.saw.x, this.saw.y, radius - 20)) {
      this.host.boss.damageBossDirect(this.sawDamage, (m) => this.host.toast(m), () => this.host.onBossDefeated());
    }
  }

  private updateSierra(delta: number): void {
    if (!this.saw) return;
    const s = this.saw;
    s.rotation += delta * 0.03;
    const p = this.host.player;

    if (this.sawState === 'OUT') {
      const step = (700 * delta) / 1000;
      s.x += this.sawDir.x * step;
      s.y += this.sawDir.y * step;
      this.sawTraveled += step;
      const hitEnemy = this.host.enemies.activeEnemies.some(
        (e) => Phaser.Math.Distance.Between(s.x, s.y, e.sprite.x, e.sprite.y) <= 34
      );
      const hitBoss = this.host.isBossRoom() && this.host.boss.bossOverlaps(s.x, s.y, 10);
      const hitWall = s.x <= minX() || s.x >= maxX() || s.y <= minY() || s.y >= maxY();
      if (hitEnemy || hitBoss || hitWall || this.sawTraveled >= this.sawRange) {
        s.x = Phaser.Math.Clamp(s.x, minX(), maxX());
        s.y = Phaser.Math.Clamp(s.y, minY(), maxY());
        this.sawState = 'SPIN';
        this.sawTickMs = 0;
      }
    } else if (this.sawState === 'SPIN') {
      this.sawSpinMs -= delta;
      this.sawTickMs -= delta;
      // Ralentiza a los enemigos dentro del giro
      for (const e of this.host.enemies.activeEnemies) {
        if (Phaser.Math.Distance.Between(s.x, s.y, e.sprite.x, e.sprite.y) <= 70) {
          const b = e.sprite.body as Phaser.Physics.Arcade.Body;
          b.velocity.scale(0.35);
        }
      }
      if (this.sawTickMs <= 0) {
        this.sawTickMs = 250;
        this.sawTick(66);
      }
      if (this.sawSpinMs <= 0) {
        this.sawState = 'RETURN';
      }
    } else {
      const a = Phaser.Math.Angle.Between(s.x, s.y, p.x, p.y);
      const step = (820 * delta) / 1000;
      s.x += Math.cos(a) * step;
      s.y += Math.sin(a) * step;
      if (this.sawTier3) {
        // Tier III: al volver atrae a los enemigos y los golpea en el camino
        for (const e of [...this.host.enemies.activeEnemies]) {
          if (this.sawReturnHit.has(e)) continue;
          if (Phaser.Math.Distance.Between(s.x, s.y, e.sprite.x, e.sprite.y) <= 60) {
            this.sawReturnHit.add(e);
            this.host.enemies.pullEnemyTowards(e, p.x, p.y, 380);
            this.host.enemies.damageEnemy(e, this.sawDamage * 2, s.x, s.y, 0);
          }
        }
      }
      if (Phaser.Math.Distance.Between(s.x, s.y, p.x, p.y) <= 28) {
        s.destroy();
        this.saw = null;
        sfx.puzzleStepOk();
      }
    }
  }

  // ----------------------------- TAJO -----------------------------
  private startTajoCharge(): void {
    if (this.tajoCharging) return;
    if (!this.preCheck('tajo')) return;
    const st = computeSkillStats(runCtx.run, 'tajo');
    if (!hasMana(runCtx.run, st.manaCost)) return this.failCast('mana', 'tajo');
    this.tajoCharging = true;
    this.tajoChargeMs = 0;
    this.tajoChargeSfxMs = 0;
    this.tajoGfx = this.host.scene.add.graphics().setDepth(12);
    (this.host.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
  }

  /** Soltar [F]: lanza la onda si se cargó lo mínimo. */
  releaseTajo(): void {
    if (!this.tajoCharging) return;
    this.tajoCharging = false;
    this.tajoGfx?.destroy();
    this.tajoGfx = null;
    if (this.tajoChargeMs < TAJO_MIN_CHARGE_MS) return;

    const run = runCtx.run;
    const st = computeSkillStats(run, 'tajo');
    let ratio = this.tajoChargeRatio();
    let cost = st.manaCost * (1 + (TAJO_FULL_CHARGE_MANA_MULT - 1) * ratio);
    if (!hasMana(run, cost)) {
      // Con poco maná la carga se limita a lo que puedes pagar
      ratio = Phaser.Math.Clamp((run.mana / st.manaCost - 1) / (TAJO_FULL_CHARGE_MANA_MULT - 1), 0, 1);
      cost = st.manaCost * (1 + (TAJO_FULL_CHARGE_MANA_MULT - 1) * ratio);
    }
    if (!trySpendMana(run, cost)) return this.failCast('mana', 'tajo');

    const dmg = Math.round(st.damage * (1 + (TAJO_FULL_CHARGE_DAMAGE_MULT - 1) * ratio));
    const a = this.host.aimAngle();
    this.spawnWave(this.host.player.x, this.host.player.y, a, {
      damage: dmg,
      range: st.range,
      speed: 760,
      // Siempre atraviesa enemigos y recorre todo su alcance; el Tier III además destruye proyectiles
      pierce: true,
      destroyBullets: st.hasTier3,
      stunMs: 650,
      scale: 1 + ratio * 0.6
    });
    this.cooldowns.tajo = SKILL_BY_ID.tajo.cooldownMs;
    this.host.scene.cameras.main.shake(120, 0.006);
    gameEvents.emit('skill-cast', {
      by: LOCAL_PLAYER,
      id: 'tajo',
      tier: st.tier,
      level: run.level,
      charge: Math.round(ratio * 100)
    });
  }

  private updateTajoCharge(delta: number): void {
    if (!this.tajoCharging || !this.tajoGfx) return;
    const st = computeSkillStats(runCtx.run, 'tajo');
    this.tajoChargeMs = Math.min(st.durationMs, this.tajoChargeMs + delta);
    this.tajoChargeSfxMs -= delta;
    if (this.tajoChargeSfxMs <= 0 && this.tajoChargeMs < st.durationMs) {
      this.tajoChargeSfxMs = 180;
      sfx.skillCharge();
    }
    const r = this.tajoChargeRatio();
    const p = this.host.player;
    this.tajoGfx.clear();
    this.tajoGfx.lineStyle(3, r >= 1 ? 0xfde047 : 0x38bdf8, 0.9);
    this.tajoGfx.strokeCircle(p.x, p.y, 20 + 22 * r);
    const a = this.host.aimAngle();
    this.tajoGfx.lineStyle(2, 0x7dd3fc, 0.5);
    this.tajoGfx.lineBetween(p.x, p.y, p.x + Math.cos(a) * (60 + 80 * r), p.y + Math.sin(a) * (60 + 80 * r));
  }

  /** Onda a ras del suelo (Tajo y atributo ONDA_FINAL de la espada maestra). */
  spawnWave(
    x: number,
    y: number,
    angle: number,
    opts: { damage: number; range: number; speed: number; pierce: boolean; destroyBullets: boolean; stunMs: number; scale?: number }
  ): void {
    const sprite = this.host.scene.add
      .image(x, y, 'fx_wave')
      .setRotation(angle)
      .setDepth(12)
      .setScale(opts.scale ?? 1)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.waves.push({
      sprite,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      traveled: 0,
      range: opts.range,
      speed: opts.speed,
      damage: opts.damage,
      pierce: opts.pierce,
      destroyBullets: opts.destroyBullets,
      stunMs: opts.stunMs,
      hit: new Set(),
      hitBoss: false
    });
  }

  private updateWaves(delta: number): void {
    // v0.6.0: sin copiar; las bajas usan filter() (arreglo nuevo), así que recorrer el original es seguro.
    for (const w of this.waves) {
      const step = (w.speed * delta) / 1000;
      w.sprite.x += w.dirX * step;
      w.sprite.y += w.dirY * step;
      w.traveled += step;
      let consumed = false;

      for (const e of this.host.enemies.activeEnemies) {
        if (w.hit.has(e)) continue;
        if (Phaser.Math.Distance.Between(w.sprite.x, w.sprite.y, e.sprite.x, e.sprite.y) <= 40) {
          w.hit.add(e);
          this.host.sparks(e.sprite.x, e.sprite.y, 0x7dd3fc, 6);
          const killed = this.host.enemies.damageEnemy(e, w.damage, w.sprite.x - w.dirX * 40, w.sprite.y - w.dirY * 40, 360);
          if (!killed && w.stunMs > 0) this.host.enemies.stunEnemy(e, w.stunMs);
          if (!w.pierce) {
            consumed = true;
            break;
          }
        }
      }
      if (!consumed && !w.hitBoss && this.host.isBossRoom() && this.host.boss.bossOverlaps(w.sprite.x, w.sprite.y, 12)) {
        w.hitBoss = true;
        this.host.boss.damageBossDirect(w.damage, (m) => this.host.toast(m), () => this.host.onBossDefeated());
        if (!w.pierce) consumed = true;
      }
      if (w.destroyBullets) {
        this.host.enemies.destroyBulletsInCircle(w.sprite.x, w.sprite.y, 34);
        for (const b of this.host.boss.bulletsGroup.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
          if (b.active && Phaser.Math.Distance.Between(w.sprite.x, w.sprite.y, b.x, b.y) <= 34) b.disableBody(true, true);
        }
      }
      const outOfRoom =
        w.sprite.x < minX() || w.sprite.x > maxX() || w.sprite.y < minY() || w.sprite.y > maxY();
      if (consumed || outOfRoom || w.traveled >= w.range) {
        this.waves = this.waves.filter((x) => x !== w);
        // Al final del recorrido la onda se desvanece (ya no hace daño)
        const s = w.sprite;
        this.host.scene.tweens.add({
          targets: s,
          alpha: 0,
          scaleX: s.scaleX * 1.25,
          duration: 180,
          onComplete: () => s.destroy()
        });
      }
    }
  }

  // ----------------------------- JUICIO -----------------------------
  private castJuicio(damage: number, range: number, durationMs: number, tier3: boolean): void {
    const p = this.host.player;
    // Si la Sierra está en el campo, la definitiva detona allí
    this.juicioCenter = this.saw ? { x: this.saw.x, y: this.saw.y } : { x: p.x, y: p.y };
    this.juicioMs = durationMs;
    this.juicioTickMs = 0;
    this.juicioDamage = damage;
    this.juicioRange = range;
    this.juicioTier3 = tier3;
    this.juicioKilled = false;
    this.juicioGfx = this.host.scene.add.graphics().setDepth(12);
    (p.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    this.host.scene.cameras.main.flash(160, 250, 204, 21);
    this.host.toast('⚡ ¡JUICIO DE SOBRECARGA! Eres inmune mientras dura.');
  }

  private juicioHit(e: ActiveEnemy, dmg: number): void {
    const killed = this.host.enemies.damageEnemy(e, dmg, this.juicioCenter.x, this.juicioCenter.y, 0);
    if (killed) this.juicioKilled = true;
  }

  private updateJuicio(delta: number): void {
    if (this.juicioMs <= 0 || !this.juicioGfx) return;
    this.juicioMs -= delta;
    this.juicioTickMs -= delta;
    const c = this.juicioCenter;
    const pull = this.juicioRange * 1.7;

    this.juicioGfx.clear();
    this.juicioGfx.fillStyle(0xfacc15, 0.12);
    this.juicioGfx.fillCircle(c.x, c.y, this.juicioRange);
    this.juicioGfx.lineStyle(3, 0xfde047, 0.85);
    this.juicioGfx.strokeCircle(c.x, c.y, this.juicioRange + Math.sin(this.host.scene.time.now * 0.02) * 6);

    for (const e of this.host.enemies.activeEnemies) {
      const d = Phaser.Math.Distance.Between(c.x, c.y, e.sprite.x, e.sprite.y);
      if (d <= pull && d > 26) this.host.enemies.pullEnemyTowards(e, c.x, c.y, 240);
    }

    if (this.juicioTickMs <= 0 && this.juicioMs > 0) {
      this.juicioTickMs = 200;
      sfx.swordSlash();
      for (const e of [...this.host.enemies.activeEnemies]) {
        if (Phaser.Math.Distance.Between(c.x, c.y, e.sprite.x, e.sprite.y) <= this.juicioRange) {
          this.host.sparks(e.sprite.x, e.sprite.y, 0xfde047, 3);
          this.juicioHit(e, this.juicioDamage);
        }
      }
      if (this.host.isBossRoom() && this.host.boss.bossOverlaps(c.x, c.y, this.juicioRange - 30)) {
        this.host.boss.damageBossDirect(this.juicioDamage, (m) => this.host.toast(m), () => this.host.onBossDefeated());
      }
      // Cortes visuales
      const a = Math.random() * Math.PI * 2;
      const slash = this.host.scene.add.graphics().setDepth(13);
      slash.lineStyle(4, 0xfef08a, 0.95);
      slash.lineBetween(
        c.x + Math.cos(a) * this.juicioRange * 0.8,
        c.y + Math.sin(a) * this.juicioRange * 0.8,
        c.x - Math.cos(a) * this.juicioRange * 0.8,
        c.y - Math.sin(a) * this.juicioRange * 0.8
      );
      this.host.scene.tweens.add({ targets: slash, alpha: 0, duration: 160, onComplete: () => slash.destroy() });
    }

    if (this.juicioMs <= 0) {
      // Detonación final con bonus de ejecución sobre la vida faltante
      sfx.explosion();
      this.host.scene.cameras.main.shake(260, 0.016);
      const ring = this.host.scene.add.circle(c.x, c.y, this.juicioRange * 0.4, 0xfde047, 0.7).setDepth(13);
      this.host.scene.tweens.add({ targets: ring, scale: 2.8, alpha: 0, duration: 320, onComplete: () => ring.destroy() });
      for (const e of [...this.host.enemies.activeEnemies]) {
        if (Phaser.Math.Distance.Between(c.x, c.y, e.sprite.x, e.sprite.y) <= this.juicioRange + 20) {
          const missing = e.maxHp - e.hp;
          this.juicioHit(e, Math.round(this.juicioDamage * 2.5 + missing * JUICIO_EXECUTE_MISSING_HP_RATIO));
        }
      }
      if (this.host.isBossRoom() && this.host.boss.bossOverlaps(c.x, c.y, this.juicioRange)) {
        this.host.boss.damageBossDirect(
          Math.round(this.juicioDamage * 2.5),
          (m) => this.host.toast(m),
          () => this.host.onBossDefeated()
        );
      }
      if (this.juicioTier3 && this.juicioKilled) {
        addMana(runCtx.run, JUICIO_TIER3_MANA_REFUND);
        this.host.toast(`⚡ Juicio Tier III: +${JUICIO_TIER3_MANA_REFUND} de maná devuelto.`);
      }
      this.juicioGfx.destroy();
      this.juicioGfx = null;
    }
  }

  // ----------------------------- bucle -----------------------------
  update(delta: number): void {
    for (const id of Object.keys(this.cooldowns) as SkillId[]) {
      const cd = this.cooldowns[id] ?? 0;
      if (cd > 0) this.cooldowns[id] = cd - delta;
    }
    this.updateEmbiste(delta);
    this.updateSierra(delta);
    this.updateTajoCharge(delta);
    this.updateWaves(delta);
    this.updateJuicio(delta);
  }
}
