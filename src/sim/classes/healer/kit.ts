import type { SkillId } from '../../../data/skillCatalog';
import type { NetRole, SimFields } from '../../../net/delta';
import { kitClassCtx, type KitEnv, type PlayerKitSim } from '../../player/playerKit';
import type { PlayerMovement, SimPlayer } from '../../player/playerSim';
import { emitFx, type ClassCtx } from '../types';
import type { ClassSimModule } from '../registry';
import { STANCE_SYMBOL } from './common';
import { HealerSim } from './index';
import { stanceColor, staffPrimary, stepBolts } from './staff';

/**
 * v0.23.0: Curandero del Yanantin: báculo dual (clic) y cambio de postura Gracia ☀ / Condena ☾
 * (clic derecho). Las habilidades llegan en las fases 0.23.1–0.23.3.
 */
export class HealerKitSim implements PlayerKitSim {
  readonly classId = 'curandero' as const;
  aim = 0;
  aimDist?: number;
  readonly sim: HealerSim;
  readonly ctx: ClassCtx;

  constructor(
    readonly env: KitEnv,
    readonly player: SimPlayer
  ) {
    this.ctx = kitClassCtx(env, player, () => this.aim);
    this.sim = new HealerSim(this.ctx);
  }

  primary(angle: number): void {
    staffPrimary(this, angle);
  }

  /** Clic derecho: cambia de postura al instante, sin enfriamiento. */
  secondaryDown(): void {
    const s = this.sim.toggleStance();
    const b = this.player.body;
    emitFx(this.ctx, { k: 'sfx', name: 'skillCharge' });
    emitFx(this.ctx, { k: 'ring', x: b.x, y: b.y, radius: 26, color: stanceColor(s), alpha: 0.8, scale: 1.8, ms: 260 });
    emitFx(this.ctx, {
      k: 'floatText',
      x: b.x,
      y: b.y - 40,
      text: s === 'gracia' ? `${STANCE_SYMBOL.gracia} Gracia` : `${STANCE_SYMBOL.condena} Condena`,
      color: s === 'gracia' ? '#fde047' : '#c4b5fd'
    });
  }

  secondaryUp(): void {}

  skillDown(_id: SkillId): void {
    // Las habilidades llegan en las fases 0.23.1–0.23.3
  }

  skillUp(_id: SkillId): void {}

  reconcile(): void {}

  step(dtMs: number): void {
    this.sim.step(dtMs);
    stepBolts(this, dtMs);
  }

  movement(): PlayerMovement {
    return this.sim.movement();
  }

  isInvulnerable(): boolean {
    return false;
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

/** v0.23.0: qué viaja del estado del curandero (`kit.sim`). Un campo nuevo da error aquí. */
export const HEALER_NET = {
  cooldowns: 'net',
  stance: 'net',
  charges: 'net',
  bolts: 'net',
  fireCooldownMs: 'net'
} as const satisfies Record<SimFields<HealerSim>, NetRole>;

/** El curandero en la simulación: su kit y lo que viaja de él. */
export const HEALER_CLASS: ClassSimModule<HealerKitSim> = {
  createKit: (env, p) => new HealerKitSim(env, p),
  net: HEALER_NET
};
