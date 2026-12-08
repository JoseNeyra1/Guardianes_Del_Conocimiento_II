import type { SkillId } from '../../../data/skillCatalog';
import type { NetRole, SimFields } from '../../../net/delta';
import { kitClassCtx, type KitEnv, type PlayerKitSim } from '../../player/playerKit';
import type { PlayerMovement, SimPlayer } from '../../player/playerSim';
import type { ClassCtx } from '../types';
import type { ClassSimModule } from '../registry';
import { champiPrimary } from './champi';
import { WarriorSim } from './index';

/**
 * v0.18.0: Guerrero inca: combo de champi. El mazazo en línea (clic derecho) llega en la 0.18.1 y
 * Provocar · Giro · Castigo · Salto en las fases siguientes.
 */
export class WarriorKitSim implements PlayerKitSim {
  readonly classId = 'guerrero' as const;
  aim = 0;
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
    champiPrimary(this, angle);
  }

  secondaryDown(): void {
    // 0.18.1: mazazo en línea
  }

  secondaryUp(): void {}

  skillDown(_id: SkillId): void {
    // 0.18.2–0.18.5: Provocar, Giro, Castigo y Salto
  }

  skillUp(_id: SkillId): void {}

  reconcile(): void {}

  step(dtMs: number): void {
    this.sim.step(dtMs);
  }

  movement(): PlayerMovement {
    return this.sim.movement();
  }

  isInvulnerable(): boolean {
    return this.sim.isInvulnerable();
  }

  cancelHeld(): void {}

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
  cooldowns: 'net'
} as const satisfies Record<SimFields<WarriorSim>, NetRole>;

/** El guerrero en la simulación: su kit y lo que viaja de él. */
export const WARRIOR_CLASS: ClassSimModule<WarriorKitSim> = {
  createKit: (env, p) => new WarriorKitSim(env, p),
  net: WARRIOR_NET
};
