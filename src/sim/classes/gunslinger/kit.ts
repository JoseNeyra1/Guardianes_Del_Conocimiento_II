import type { SkillId } from '../../../data/skillCatalog';
import type { NetRole, SimFields } from '../../../net/delta';
import { kitClassCtx, type HitInterrupt, type KitEnv, type PlayerKitSim } from '../../player/playerKit';
import type { PlayerMovement, SimPlayer } from '../../player/playerSim';
import type { ClassSimModule } from '../registry';
import { GunslingerSim } from './index';

/** Pistolero: revólver, qorilazo y Full shot · Fanning · Coin shot · Dead Eye. */
export class GunslingerKitSim implements PlayerKitSim {
  readonly classId = 'pistolero' as const;
  aim = 0;
  readonly sim: GunslingerSim;

  constructor(env: KitEnv, player: SimPlayer) {
    this.sim = new GunslingerSim(kitClassCtx(env, player, () => this.aim));
  }

  primary(angle: number): void {
    this.sim.primary(angle);
  }

  secondaryDown(): void {
    this.sim.secondaryDown();
  }

  secondaryUp(): void {
    // El latigazo es instantáneo: no hay nada que soltar
  }

  skillDown(id: SkillId): void {
    this.sim.skillDown(id);
  }

  skillUp(id: SkillId): void {
    this.sim.skillUp(id);
  }

  reconcile(held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void {
    this.sim.reconcileHeld(held.skills);
  }

  step(dtMs: number): void {
    this.sim.step(dtMs);
  }

  movement(): PlayerMovement {
    return this.sim.movement();
  }

  isInvulnerable(): boolean {
    return false;
  }

  cancelHeld(): void {
    this.sim.cancelHeld();
  }

  clear(): void {
    this.sim.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  blockFor(): { pct: number; perfect: boolean } {
    return { pct: 0, perfect: false };
  }

  onHostileHit(): void {
    this.sim.noteHostileHit();
  }

  /** v0.19.0: un golpe que quita vida corta la carga del Full shot y el Dead Eye (sin disparar ni gastar). */
  onDamaged(): HitInterrupt {
    return this.sim.interruptCharge() ? 'interrumpido' : null;
  }
}

/**
 * v0.14.5: qué viaja del estado del pistolero (`kit.sim`). Las balas, monedas, el lazo, las
 * cargas y las marcas los dibuja la vista; el tambor, los enfriamientos y la racha de monedas
 * (v0.16.2) van a la HUD. Las
 * acciones pendientes y el nivel de carga ya avisado también viajan: si el anfitrión cambia, la
 * copia sigue donde iba. Un campo nuevo en `GunslingerSim` da error de tipos aquí.
 */
export const GUNSLINGER_NET = {
  gun: 'net',
  cooldowns: 'net',
  coinCooldowns: 'net',
  bullets: 'net',
  coins: 'net',
  pending: 'net',
  lassoCooldownMs: 'net',
  lassoMs: 'net',
  lassoAngle: 'net',
  fullCharging: 'net',
  fullLoaded: 'net',
  fullCharges: 'net',
  fullChargeMs: 'net',
  fullLevelShown: 'net',
  deadEyeChanneling: 'net',
  deadEyeMs: 'net',
  marked: 'net'
} as const satisfies Record<SimFields<GunslingerSim>, NetRole>;

/** El pistolero en la simulación: su kit y lo que viaja de él. */
export const GUNSLINGER_CLASS: ClassSimModule<GunslingerKitSim> = {
  createKit: (env, p) => new GunslingerKitSim(env, p),
  net: GUNSLINGER_NET
};
