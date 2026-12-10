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
  /** v0.23.3 Tier III: la postura del 1.er disparo que la cargó (null: todavía vacía). */
  overcharge: Stance | null;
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

/** v0.23.2: un vínculo del Atado de Cera [R] (con un aliado o un enemigo). */
export interface HealerLink {
  kind: 'ally' | 'enemy';
  /** Id del jugador (aliado) o del enemigo. */
  id: string | number;
  /** Curación acumulada que aún no llega a 1 (aliado). */
  healAcc: number;
  /** Vida del enemigo en el último paso y la perdida que aún no suelta orbe. */
  lastHp: number;
  lostAcc: number;
  tier: number;
}

/** v0.23.2: orbe de curación que suelta el enemigo atado. */
export interface SimOrb {
  id: number;
  x: number;
  y: number;
  ms: number;
}

/** v0.23.2: el área de la Ira del Supay (juicio ☾☾☾). */
export interface SupayZone {
  id: number;
  x: number;
  y: number;
  radius: number;
  ms: number;
  tickMs: number;
  damage: number;
}

/** v0.23.3: lo que deja la urna sobrecargada (aura ☀☀ que cura o charco de azufre ☾☾ que daña). */
export interface HealerZone {
  id: number;
  kind: 'aura' | 'azufre';
  x: number;
  y: number;
  radius: number;
  ms: number;
  tickMs: number;
  /** Curación o daño por golpe. */
  amount: number;
}

/** v0.23.3: efecto de 1 s de un espejo en Tier III (cono con 1 espejo, haz con 2 alineados). */
export interface MirrorFlow {
  id: number;
  mirrorId: number;
  kind: 'cono' | 'haz';
  stance: Stance;
  x: number;
  y: number;
  angle: number;
  range: number;
  ms: number;
  tickMs: number;
  /** Curación fraccionaria acumulada (el cono cura 1,5). */
  healAcc: number;
}
