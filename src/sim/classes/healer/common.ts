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
  /** v0.23.1: fracción de la curación de Gracia (1; 0,7 en el abanico de un espejo). */
  power: number;
  /** v0.23.1: salió de un espejo: ya no cruza espejos. */
  mirrored: boolean;
}

/** v0.23.1: la urna de ofrenda [Q]: postura con que se puso, radio y lo que le queda. */
export interface SimUrn {
  id: number;
  x: number;
  y: number;
  stance: Stance;
  radius: number;
  ms: number;
  /** Tiempo acumulado hacia el próximo pulso de curación (Gracia). */
  pulseMs: number;
  tier: number;
}

/** v0.23.1: un espejo de agua [F]. `angle`: hacia dónde mira su cara de adelante. */
export interface SimMirror {
  id: number;
  x: number;
  y: number;
  angle: number;
  ms: number;
  tier: number;
}
