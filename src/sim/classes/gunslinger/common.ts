import { BALANCE } from '../../../data/balanceConfig';
import { type DeadEyeTarget } from '../../../rules/gunslinger';
import { dist } from '../types';

/** Pistolero: cifras y tipos que comparten el estado y las habilidades. */

export const GS = BALANCE.gunslinger;
/** Paso máximo de una bala por sub-paso (para no atravesar enemigos pequeños). */
export const BULLET_STEP = 12;

export type BulletKind = 'normal' | 'full' | 'fan' | 'half';
/** Id de un enemigo, el jefe, otra moneda (v0.16.1: una mitad que salta de moneda en moneda) o nada. */
export type BulletTarget = number | 'boss' | { coin: number } | null;

export interface SimPlayerBullet {
  id: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  speed: number;
  traveled: number;
  range: number;
  damage: number;
  kind: BulletKind;
  fullLevel: 0 | 1 | 2;
  /** Las mitades de una moneda persiguen a su objetivo. */
  target: BulletTarget;
  /** v0.16.0: rebotes que le quedan en muros, rocas y el borde (solo las balas del Fanning). */
  bounces: number;
  /** v0.24.3: Fanning Tier III: enemigos que aún puede atravesar, y los ya atravesados (un golpe por enemigo). */
  pierceLeft: number;
  pierced: number[];
  /**
   * v0.24.3: Full shot Tier III gastado en un Fanning: cada enemigo que toca la bala recibe una marca
   * que explota a los `embedMs` con este daño (1 explosión).
   */
  markDamage?: number;
  /**
   * v0.24.2: una mitad de moneda hereda el tipo de bala que partió la moneda: 'fan' rebota en los
   * muros, 'full' se incrusta y explota. Sin él (o 'normal'), golpea como una bala normal.
   */
  halfOf?: 'normal' | 'fan' | 'full';
}

export interface SimCoin {
  id: number;
  startX: number;
  startY: number;
  dirX: number;
  dirY: number;
  dist: number;
  ageMs: number;
  lifeMs: number;
  /** Posición visible (donde hay que acertarle). */
  x: number;
  y: number;
  /** Posición en el suelo; se detiene al chocar con una roca o un muro. */
  groundX: number;
  groundY: number;
  stopped: boolean;
}

export interface MarkedTarget extends DeadEyeTarget {
  /** Id del enemigo (null = el jefe). */
  enemyId: number | null;
}

export type PendingAction =
  | { at: number; a: 'stun'; enemyId: number; ms: number }
  | { at: number; a: 'blast'; x: number; y: number; damage: number }
  /**
   * v0.24.1: el Full shot incrustado. Explota a los `embedMs` donde esté el enemigo en que se clavó
   * (o en el punto, si no hay enemigo o ya murió). `hitBoss`: la explosión también daña al jefe.
   */
  | { at: number; a: 'stuck'; enemyId: number | null; x: number; y: number; damage: number; level: 0 | 1 | 2; hitBoss: boolean }
  | { at: number; a: 'fan'; angle: number; damage: number; range: number; mx: number; my: number; pierce: number; markDamage: number }
  /** v0.24.2: `damage` va al pipeline (que suma los multiplicadores); `shown` es el daño que hará. */
  | { at: number; a: 'deadeye'; enemyId: number | null; damage: number; shown: number };

export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
