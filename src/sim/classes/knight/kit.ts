import { BALANCE } from '../../../data/balanceConfig';
import type { SkillId } from '../../../data/skillCatalog';
import type { NetRole, SimFields } from '../../../net/delta';
import { kitClassCtx, type HitInterrupt, type KitEnv, type PlayerKitSim } from '../../player/playerKit';
import type { PlayerMovement, SimPlayer } from '../../player/playerSim';
import type { ClassCtx } from '../types';
import type { ClassSimModule } from '../registry';
import { KnightSim } from './index';
import { isPerfectWindow, lowerShield, raiseShield, shieldBlock } from './shield';
import { swordPrimary } from './sword';

/** Caballero: combo de espada, escudo (clic derecho) y Embiste · Sierra · Tajo · Juicio. */
export class KnightKitSim implements PlayerKitSim {
  readonly classId = 'caballero' as const;
  aim = 0;
  readonly sim: KnightSim;
  readonly ctx: ClassCtx;

  constructor(
    readonly env: KitEnv,
    readonly player: SimPlayer
  ) {
    this.ctx = kitClassCtx(env, player, () => this.aim);
    this.sim = new KnightSim(this.ctx);
  }

  get shieldHeld(): boolean {
    return this.player.state.shieldHeld;
  }

  primary(angle: number): void {
    swordPrimary(this, angle);
  }

  secondaryDown(): void {
    raiseShield(this);
  }

  secondaryUp(): void {
    lowerShield(this);
  }

  skillDown(id: SkillId): void {
    if (id === 'tajo') this.secondaryUp();
    this.sim.tryCast(id);
  }

  skillUp(id: SkillId): void {
    if (id === 'tajo') this.sim.releaseTajo();
  }

  reconcile(held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void {
    if (!held.skills.has('tajo') && this.sim.tajoCharging) this.sim.releaseTajo();
    if (this.shieldHeld && !held.secondary) this.secondaryUp();
  }

  step(dtMs: number): void {
    this.sim.step(dtMs);
  }

  movement(): PlayerMovement {
    return this.sim.movement(this.shieldHeld ? BALANCE.shield.moveSpeedFactor : 1);
  }

  isInvulnerable(): boolean {
    return this.sim.isInvulnerable();
  }

  cancelHeld(): void {
    this.secondaryUp();
  }

  /** v0.19.0: un golpe que quita vida corta la carga del Tajo (sin onda y sin gastar maná). */
  onDamaged(): HitInterrupt {
    return this.sim.interruptCharge() ? 'interrumpido' : null;
  }

  clear(): void {
    this.sim.clear();
    this.secondaryUp();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  /** ¿Sigue en la ventana del bloqueo perfecto? */
  isPerfectWindow(): boolean {
    return isPerfectWindow(this);
  }

  blockFor(srcX?: number, srcY?: number): { pct: number; perfect: boolean } {
    return shieldBlock(this, srcX, srcY);
  }
}

/**
 * v0.14.5: qué viaja del estado del caballero (`kit.sim`). Todo viaja: la vista dibuja la
 * sierra, las ondas, la carga del Tajo y el Juicio, y la HUD lee los enfriamientos. Un campo
 * nuevo en `KnightSim` da error de tipos aquí hasta decidir si viaja.
 */
export const KNIGHT_NET = {
  cooldowns: 'net',
  embisteMs: 'net',
  embisteDirX: 'net',
  embisteDirY: 'net',
  embisteSpeed: 'net',
  embisteHit: 'net',
  embisteHitBoss: 'net',
  embisteDamage: 'net',
  stabsAvailable: 'net',
  stabGraceMs: 'net',
  stabsLeft: 'net',
  stabTickMs: 'net',
  stabAngle: 'net',
  stabDamage: 'net',
  saw: 'net',
  tajoCharging: 'net',
  tajoChargeMs: 'net',
  tajoChargeSfxMs: 'net',
  waves: 'net',
  juicioMs: 'net',
  juicioX: 'net',
  juicioY: 'net',
  juicioTickMs: 'net',
  juicioDamage: 'net',
  juicioRange: 'net',
  juicioTier3: 'net',
  juicioKilled: 'net'
} as const satisfies Record<SimFields<KnightSim>, NetRole>;

/** El caballero en la simulación: su kit y lo que viaja de él. */
export const KNIGHT_CLASS: ClassSimModule<KnightKitSim> = {
  createKit: (env, p) => new KnightKitSim(env, p),
  net: KNIGHT_NET
};
