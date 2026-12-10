import { type SkillId } from '../../../data/skillCatalog';
import { createGunState, fullShotLevel, resetIdle, tickGun, tickMostazero, type DeadEyeShot, type GunState } from '../../../rules/gunslinger';
import { computeSkillStats } from '../../../rules/skills';
import { type ClassCtx, type ClassMovement } from '../types';
import { fx, runPending, targetPos } from './shared';
import { primary, stepBullets } from './revolver';
import { secondaryDown } from './qorilazo';
import { releaseFullShot, startFullShot } from './fullShot';
import { fireFanning } from './fanning';
import { stepCoins, throwCoin } from './coinShot';
import { deadEyePlan, fireDeadEye, startDeadEye, stepDeadEye } from './deadEye';
import { GS, type BulletTarget, type MarkedTarget, type PendingAction, type SimCoin, type SimPlayerBullet } from './common';

export type { BulletKind, BulletTarget, SimPlayerBullet, SimCoin, MarkedTarget } from './common';

/**
 * v0.11.3: el PISTOLERO MOROCHUCO (antes la lógica de `game/classes/GunslingerKit.ts`), sin Phaser.
 *  - Clic / J: revólver de 6 balas; al vaciarse recarga solo (sin frenar al jugador).
 *  - Clic derecho: qorilazo. Empuja según la vida del enemigo (los jefes no se mueven), la punta
 *    además aturde y deshace las balas que toca. No hace daño.
 *  - Q Full shot: v0.24.1 carga la próxima bala (tocar = 1 explosión, mantener = 2); se incrusta y explota.
 *  - R Fanning: al apretar, vacía el tambor en abanico (sin cono previo desde la v0.15.1;
 *    desde la v0.16.0 cada bala sale al azar en un cono más cerrado y rebota).
 *  - F Coin shot: lanza un real; si una bala lo golpea, se parte y las mitades buscan enemigos
 *    (v0.16.1: antes saltan a otra moneda en el aire, y el Full shot hace explotar las monedas).
 *  - X Dead Eye: canaliza, marca hasta 3 objetivos y dispara de 1 a 3 tiros de 2 balas
 *    (v0.16.2: con racha de monedas acertadas, tiros de 1 bala y, con 3, un tiro más gratis).
 *  - Pasiva MOSTAZERO (v0.16.3): tras 3 s sin disparar ni recibir golpes, el revólver se recarga
 *    solo, bala a bala; disparar o recibir un golpe la corta.
 * Las cifras salen de `BALANCE.gunslinger`, de `computeSkillStats` y de `rules/gunslinger.ts`.
 * Lo que antes era un `delayedCall` es una acción pendiente con su hora en `world.timeMs`.
 *
 * v0.14.5: aquí queda solo el ESTADO del pistolero y el despacho (`skillDown`, `step`); cada arma
 * y habilidad vive en su archivo (`revolver.ts`, `qorilazo.ts`, `fullShot.ts`, `fanning.ts`,
 * `coinShot.ts`, `deadEye.ts`) como funciones que reciben este estado.
 */
export class GunslingerSim {
  readonly gun: GunState = createGunState();
  readonly cooldowns = new Map<SkillId, number>();
  readonly coinCooldowns: number[] = new Array(GS.coin.max).fill(0);
  bullets: SimPlayerBullet[] = [];
  coins: SimCoin[] = [];
  /** Acciones con su hora (lo que antes era un `delayedCall`). */
  pending: PendingAction[] = [];

  // Qorilazo
  lassoCooldownMs = 0;
  lassoMs = 0;
  lassoAngle = 0;

  // Full shot
  fullCharging = false;
  /** v0.24.1: bala cargada para el próximo disparo (0 = ninguna; 1 o 2 explosiones). */
  fullLoaded: 0 | 1 | 2 = 0;
  fullChargeMs = 0;
  fullLevelShown: 0 | 1 | 2 = 0;

  // Dead Eye
  deadEyeChanneling = false;
  deadEyeMs = 0;
  marked: MarkedTarget[] = [];
  /**
   * v0.16.2 (A4): monedas acertadas seguidas (0 a `deadEye.streakMax`). Suma cada moneda que una bala
   * parte o hace explotar; una moneda que cae sin que le den la reinicia y el Dead Eye la gasta.
   */
  coinStreak = 0;

  constructor(readonly ctx: ClassCtx) {}

  /** Clic / J: un tiro del revólver. */
  primary(angle: number): void {
    primary(this, angle);
  }

  /** Clic derecho: qorilazo. */
  secondaryDown(): void {
    secondaryDown(this);
  }

  skillDown(id: SkillId): void {
    if (id === 'deadeye') {
      if (this.deadEyeChanneling) fireDeadEye(this);
      else startDeadEye(this);
      return;
    }
    if (this.deadEyeChanneling || this.fullCharging) return;
    if (id === 'fullshot') startFullShot(this);
    else if (id === 'fanning') fireFanning(this);
    else if (id === 'coinshot') throwCoin(this);
  }

  skillUp(id: SkillId): void {
    if (id === 'fullshot' && this.fullCharging) releaseFullShot(this);
  }

  /** Teclas soltadas mientras había un modal abierto. */
  reconcileHeld(skills: ReadonlySet<SkillId>): void {
    if (this.fullCharging && !skills.has('fullshot')) releaseFullShot(this);
  }

  targetPos(t: BulletTarget): { x: number; y: number } | null {
    return targetPos(this, t);
  }

  /** Plan de tiros con `targets` (la vista lo usa para mostrar el daño sobre cada marca). */
  deadEyePlan(targets: readonly MarkedTarget[] = this.marked): DeadEyeShot[] {
    return deadEyePlan(this, targets);
  }

  step(dt: number): void {
    runPending(this);
    for (const [id, cd] of this.cooldowns) if (cd > 0) this.cooldowns.set(id, cd - dt);
    for (let i = 0; i < this.coinCooldowns.length; i++) {
      if (this.coinCooldowns[i] > 0) this.coinCooldowns[i] -= dt;
    }
    if (this.lassoCooldownMs > 0) this.lassoCooldownMs -= dt;
    if (this.lassoMs > 0) this.lassoMs -= dt;
    if (tickGun(this.gun, dt)) fx(this, { k: 'sfx', name: 'reload' });
    this.stepMostazero(dt);

    if (this.fullCharging) {
      const st = computeSkillStats(this.ctx.run(), 'fullshot');
      this.fullChargeMs = Math.min(st.durationMs, this.fullChargeMs + dt);
      const level = fullShotLevel(this.fullChargeMs, st.durationMs);
      if (level > this.fullLevelShown) {
        this.fullLevelShown = level;
        const p = this.ctx.player.body;
        fx(this, { k: 'sfx', name: 'skillCharge' });
        fx(this, { k: 'sparks', x: p.x, y: p.y, color: level === 2 ? 0xfde047 : 0xfb923c, n: 5 });
      }
    }
    stepDeadEye(this, dt);
    stepCoins(this, dt);
    stepBullets(this, dt);
  }

  /**
   * v0.16.3 (A5): pasiva MOSTAZERO. Fuera de combate el revólver se recarga solo, bala a bala. La
   * primera bala lo avisa sobre el jugador y el tambor lleno suena como la recarga.
   */
  private stepMostazero(dt: number): void {
    const added = tickMostazero(this.gun, dt);
    if (added <= 0) return;
    if (this.gun.passiveBullets === added) {
      const p = this.ctx.player.body;
      fx(this, { k: 'floatText', x: p.x, y: p.y - 40, text: 'Mostazero', color: '#fde68a' });
    }
    if (this.gun.ammo >= GS.magazine) fx(this, { k: 'sfx', name: 'reload' });
  }

  /** v0.16.3: un golpe hostil (aunque no quite vida) también corta la recarga pasiva. */
  noteHostileHit(): void {
    resetIdle(this.gun);
  }

  movement(): ClassMovement {
    if (this.deadEyeChanneling) return { mode: 'libre', speedFactor: 0.55 };
    if (this.fullCharging) return { mode: 'libre', speedFactor: 0.65 };
    return { mode: 'libre', speedFactor: 1 };
  }

  /** v0.19.0: corta la carga del Full shot o el Dead Eye; true si había algo que cortar. */
  interruptCharge(): boolean {
    if (!this.fullCharging && !this.deadEyeChanneling) return false;
    this.cancelHeld();
    this.fullChargeMs = 0;
    this.deadEyeMs = 0;
    return true;
  }

  cancelHeld(): void {
    this.fullCharging = false;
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
