import type { SkillId } from '../../data/skillCatalog';
import type { KnightKitSim } from '../../sim/classes/knight/kit';
import { SkillSystem } from '../SkillSystem';
import type { ClassKit, ClassKitHost, ClassKitHud } from './types';

/**
 * v0.9.0: el caballero como kit: espada, escudo y sus 4 habilidades.
 * v0.12.5: la espada, el escudo y las habilidades son del kit de la partida (`KnightKitSim`);
 * aquí se dibujan (sierra, ondas, carga del Tajo, área del Juicio y el arco del escudo).
 */
export class KnightKit implements ClassKit {
  readonly classId = 'caballero' as const;
  private readonly skills: SkillSystem;
  private readonly sim: KnightKitSim;

  constructor(private readonly host: ClassKitHost) {
    this.sim = host.simKit as KnightKitSim;
    this.skills = new SkillSystem({ scene: host.scene, player: host.sprite, sim: this.sim.sim, aimAngle: () => host.aimAngle() });
  }

  render(delta: number): void {
    this.skills.render(delta);
    this.host.shield.draw();
  }

  clear(): void {
    this.skills.clear();
    this.host.shield.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  hud(): ClassKitHud {
    const skills = this.skills;
    return {
      charge: skills.isChargingTajo() ? { slot: 2, ratio: skills.tajoChargeRatio() } : null,
      ammo: null,
      slotBadges: [null, null, null, null]
    };
  }

  showsEquippedSword(): boolean {
    return !this.skills.isSwordAway();
  }
}
