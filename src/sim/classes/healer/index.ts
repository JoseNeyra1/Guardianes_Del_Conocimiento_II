import type { SkillId } from '../../../data/skillCatalog';
import type { ClassCtx, ClassMovement } from '../types';
import { HL, type HealerBolt, type SimMirror, type SimUrn, type Stance } from './common';

export type { HealerBolt, SimMirror, SimUrn, Stance } from './common';

/**
 * v0.23.0: el CURANDERO DEL YANANTIN (`mejoras/Ficha_Curandero_0.23.md`). Aquí va solo su ESTADO;
 * el báculo dual (disparo y vuelo de los proyectiles) está en `staff.ts`. Las habilidades van
 * cada una en su archivo: v0.23.1 la urna (`urna.ts`) y los espejos (`espejos.ts`); el atado y el
 * juicio llegan en la 0.23.2.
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
  }

  cooldownRemaining(id: SkillId): number {
    if (id === 'espejos') {
      if (this.mirrorCharges.some((c) => c <= 0)) return 0;
      return Math.min(...this.mirrorCharges);
    }
    return Math.max(0, this.cooldowns[id] ?? 0);
  }
}
