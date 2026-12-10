import { BALANCE } from '../../../data/balanceConfig';

/** Curandero: cifras y tipos que comparten el estado, el báculo y (desde la 0.23.1) las habilidades. */

export const HL = BALANCE.healer;
/** Paso máximo de un proyectil por sub-paso (para no atravesar enemigos pequeños). */
export const BOLT_STEP = 12;

/** Postura del báculo: Gracia ☀ cura aliados, Condena ☾ daña enemigos. */
export type Stance = 'gracia' | 'condena';

export const STANCE_SYMBOL: Record<Stance, string> = { gracia: '☀', condena: '☾' };

export interface HealerBolt {
  id: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  traveled: number;
  stance: Stance;
  damage: number;
}
