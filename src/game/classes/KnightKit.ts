import { BALANCE } from '../../data/balanceConfig';
import type { SkillId } from '../../data/skillCatalog';
import type { ClassKit, ClassKitHost, ClassKitHud, KitMovement } from './types';

/**
 * v0.9.0: el caballero como kit. No cambia nada de su juego: envuelve la espada
 * (`PlayerCombat`), el escudo (`PlayerShield`) y sus 4 habilidades (`SkillSystem`).
 * v0.11.3: las habilidades corren en la simulación (`KnightSim`); el kit las pasa por los pasos
 * fijos (`step`) y las dibuja (`render`).
 */
export class KnightKit implements ClassKit {
  readonly classId = 'caballero' as const;

  constructor(private readonly host: ClassKitHost) {}

  primary(angle: number): void {
    this.host.combat.swordAttack(angle);
  }

  secondaryDown(): void {
    this.host.shield.raise();
  }

  secondaryUp(): void {
    this.host.shield.lower();
  }

  skillDown(id: SkillId): void {
    if (id === 'tajo') this.host.shield.lower();
    this.host.skillSystem.tryCast(id);
  }

  skillUp(id: SkillId): void {
    if (id === 'tajo') this.host.skillSystem.releaseTajo();
  }

  update(held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void {
    const skills = this.host.skillSystem;
    if (!held.skills.has('tajo') && skills.isChargingTajo()) skills.releaseTajo();
    if (this.host.shield.held && !held.secondary) this.host.shield.lower();
  }

  step(dtMs: number): void {
    this.host.skillSystem.step(dtMs);
  }

  render(delta: number): void {
    this.host.skillSystem.render(delta);
    this.host.shield.draw();
  }

  movement(): KitMovement {
    return this.host.skillSystem.sim.movement(this.host.shield.held ? BALANCE.shield.moveSpeedFactor : 1);
  }

  cancelHeld(): void {
    this.host.shield.lower();
  }

  clear(): void {
    this.host.skillSystem.clear();
    this.host.shield.lower();
  }

  cooldownRemaining(id: SkillId): number {
    return this.host.skillSystem.cooldownRemaining(id);
  }

  hud(): ClassKitHud {
    const skills = this.host.skillSystem;
    return {
      charge: skills.isChargingTajo() ? { slot: 2, ratio: skills.tajoChargeRatio() } : null,
      ammo: null,
      slotBadges: [null, null, null, null]
    };
  }

  showsEquippedSword(): boolean {
    return !this.host.skillSystem.isSwordAway();
  }
}
