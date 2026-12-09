import type { SkillId } from '../../../data/skillCatalog';
import type { NetRole, SimFields } from '../../../net/delta';
import { kitClassCtx, type HitInterrupt, type KitEnv, type PlayerKitSim } from '../../player/playerKit';
import type { PlayerMovement, SimPlayer } from '../../player/playerSim';
import type { ClassCtx } from '../types';
import type { ClassSimModule } from '../registry';
import { champiPrimary } from './champi';
import { castProvocar, stepFury } from './provocar';
import { startSlam, stepSlam } from './slam';
import { castGiro, stepSpin } from './spin';
import { castCastigo } from './castigo';
import { computeSkillStats } from '../../../rules/skills';
import { holdStoredDamage } from '../../player/storedDamage';
import { castSalto, saltoMovement, stepCracks, stepSalto } from './salto';
import { WarriorSim } from './index';

/**
 * v0.18.0: Guerrero inca: combo de champi. v0.18.1: mazazo en línea (clic derecho). Provocar ·
 * v0.18.2: Provocar y furia. v0.18.3: Giro. v0.18.4: Castigo. v0.18.5: Salto del Inti (definitiva).
 */
export class WarriorKitSim implements PlayerKitSim {
  readonly classId = 'guerrero' as const;
  aim = 0;
  aimDist?: number;
  readonly sim: WarriorSim;
  readonly ctx: ClassCtx;

  constructor(
    readonly env: KitEnv,
    readonly player: SimPlayer
  ) {
    this.ctx = kitClassCtx(env, player, () => this.aim);
    this.sim = new WarriorSim(this.ctx);
  }

  primary(angle: number): void {
    // Durante el mazazo en línea y el giro no hay ataque básico
    if (this.sim.isLockingMovement()) return;
    champiPrimary(this, angle);
  }

  secondaryDown(): void {
    startSlam(this);
  }

  secondaryUp(): void {}

  skillDown(id: SkillId): void {
    if (id === 'provocar') castProvocar(this);
    else if (id === 'giro') castGiro(this);
    else if (id === 'castigo') castCastigo(this);
    else if (id === 'salto') castSalto(this);
  }

  skillUp(_id: SkillId): void {}

  reconcile(): void {}

  step(dtMs: number): void {
    this.sim.step(dtMs);
    stepSlam(this, dtMs);
    stepSpin(this, dtMs);
    stepSalto(this, dtMs);
    stepCracks(this, dtMs);
    stepFury(this, dtMs);
    // v0.20.1 Castigo Tier III (rencor): lo acumulado no baja con el tiempo
    const p = this.player.state;
    if (p.storedDamage > 0 && computeSkillStats(this.ctx.run(), 'castigo').hasTier3) holdStoredDamage(p);
  }

  movement(): PlayerMovement {
    if (this.sim.saltoAir) return saltoMovement(this);
    return this.sim.movement();
  }

  isInvulnerable(): boolean {
    return this.sim.isInvulnerable();
  }

  cancelHeld(): void {}

  /** v0.19.0: armadura de casteo: el golpe no corta la preparación del mazazo en línea ni del giro. */
  onDamaged(): HitInterrupt {
    return this.sim.hasCastArmor() ? 'armadura' : null;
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
}

/** v0.18.0: qué viaja del estado del guerrero (`kit.sim`). Un campo nuevo da error aquí. */
export const WARRIOR_NET = {
  cooldowns: 'net',
  slamWindupMs: 'net',
  slamStrikeMs: 'net',
  slamCooldownMs: 'net',
  slamAngle: 'net',
  spinWindupMs: 'net',
  spinStrikeMs: 'net',
  spinRadius: 'net',
  spinDamage: 'net',
  spinHitsLeft: 'net',
  spinTier3: 'net',
  saltoTier3: 'net',
  cracks: 'net',
  saltoAir: 'net',
  saltoMs: 'net',
  saltoStepMs: 'net',
  saltoFromX: 'net',
  saltoFromY: 'net',
  saltoToX: 'net',
  saltoToY: 'net',
  saltoDamage: 'net',
  saltoStunMs: 'net',
  furyMs: 'net',
  furyHit: 'net'
} as const satisfies Record<SimFields<WarriorSim>, NetRole>;

/** El guerrero en la simulación: su kit y lo que viaja de él. */
export const WARRIOR_CLASS: ClassSimModule<WarriorKitSim> = {
  createKit: (env, p) => new WarriorKitSim(env, p),
  net: WARRIOR_NET
};
