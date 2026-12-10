import type { SkillId } from '../../../data/skillCatalog';
import type { ClassCtx, ClassMovement } from '../types';
import { HL, type HealerBolt, type HealerLink, type SimMirror, type SimOrb, type SimUrn, type Stance, type SupayZone, type HealerZone, type MirrorFlow } from './common';

export type { HealerBolt, HealerLink, HealerZone, MirrorFlow, SimMirror, SimOrb, SimUrn, Stance, SupayZone } from './common';

/**
 * v0.23.0: el CURANDERO DEL YANANTIN (`mejoras/Ficha_Curandero_0.23.md`). Aquí va solo su ESTADO;
 * el báculo dual (disparo y vuelo de los proyectiles) está en `staff.ts`. Las habilidades van
 * cada una en su archivo: v0.23.1 la urna (`urna.ts`) y los espejos (`espejos.ts`); v0.23.2 el
 * atado (`atado.ts`) y el juicio del altar (`altar.ts`).
 */
export class HealerSim {
  readonly cooldowns: Partial<Record<SkillId, number>> = {};
  /** Postura del báculo (clic derecho la cambia al instante). */
  stance: Stance = 'condena';
  /** Últimos disparos (el más nuevo al final), hasta `HL.charges`. */
  charges: Stance[] = [];
  bolts: HealerBolt[] = [];
  fireCooldownMs = 0;
  /** v0.23.1: [Q] la urna puesta (una a la vez). */
  urns: SimUrn[] = [];
  /** v0.23.1: [F] espejos activos (hasta 2), la recarga de cada carga y si se mantiene F. */
  mirrors: SimMirror[] = [];
  readonly mirrorCharges: number[] = new Array(HL.espejos.charges).fill(0);
  mirrorHolding = false;
  mirrorHoldMs = 0;
  /** v0.23.2: [R] vínculos del atado (1; 2 en Tier III) y los orbes que soltó el enemigo atado. */
  links: HealerLink[] = [];
  orbs: SimOrb[] = [];
  /** v0.23.2: [X] el área de la Ira del Supay mientras dura. */
  supay: SupayZone[] = [];
  /** v0.23.3 Tier III: lo que deja la urna sobrecargada y los conos/haces de los espejos. */
  zones: HealerZone[] = [];
  flows: MirrorFlow[] = [];

  constructor(readonly ctx: ClassCtx) {}

  toggleStance(): Stance {
    this.stance = this.stance === 'gracia' ? 'condena' : 'gracia';
    return this.stance;
  }

  pushCharge(s: Stance): void {
    this.charges.push(s);
    if (this.charges.length > HL.charges) this.charges.splice(0, this.charges.length - HL.charges);
  }

  step(dt: number): void {
    if (this.fireCooldownMs > 0) this.fireCooldownMs = Math.max(0, this.fireCooldownMs - dt);
    for (const id in this.cooldowns) {
      const k = id as SkillId;
      this.cooldowns[k] = Math.max(0, (this.cooldowns[k] ?? 0) - dt);
    }
  }

  movement(): ClassMovement {
    return { mode: 'libre', speedFactor: 1 };
  }

  /** Limpia la sala: proyectiles, urna y espejos se van (las cargas y la postura se quedan). */
  clear(): void {
    this.bolts = [];
    this.urns = [];
    this.mirrors = [];
    this.mirrorHolding = false;
    this.links = [];
    this.orbs = [];
    this.supay = [];
    this.zones = [];
    this.flows = [];
  }

  cooldownRemaining(id: SkillId): number {
    if (id === 'espejos') {
      if (this.mirrorCharges.some((c) => c <= 0)) return 0;
      return Math.min(...this.mirrorCharges);
    }
    return Math.max(0, this.cooldowns[id] ?? 0);
  }
}
