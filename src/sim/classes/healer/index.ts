import type { SkillId } from '../../../data/skillCatalog';
import type { ClassCtx, ClassMovement } from '../types';
import { HL, type HealerBolt, type Stance } from './common';

export type { HealerBolt, Stance } from './common';

/**
 * v0.23.0: el CURANDERO DEL YANANTIN (`mejoras/Ficha_Curandero_0.23.md`). Aquí va solo su ESTADO;
 * el báculo dual (disparo y vuelo de los proyectiles) está en `staff.ts`. Las habilidades (urna,
 * espejos, atado y juicio) llegan en las fases 0.23.1–0.23.3, cada una en su archivo.
 */
export class HealerSim {
  readonly cooldowns: Partial<Record<SkillId, number>> = {};
  /** Postura del báculo (clic derecho la cambia al instante). */
  stance: Stance = 'condena';
  /** Últimos disparos (el más nuevo al final), hasta `HL.charges`. */
  charges: Stance[] = [];
  bolts: HealerBolt[] = [];
  fireCooldownMs = 0;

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

  /** Limpia la sala: los proyectiles en vuelo se van (las cargas y la postura se quedan). */
  clear(): void {
    this.bolts = [];
  }

  cooldownRemaining(id: SkillId): number {
    return Math.max(0, this.cooldowns[id] ?? 0);
  }
}
