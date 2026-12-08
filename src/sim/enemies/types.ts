import type { EnemyKind } from '../../data/roomTemplates';
import type { DamageModifier } from '../../rules/damage';
import type { SeededRng } from '../../rules/prng';
import type { StatusSet } from '../../rules/status';
import type { Bounds, SimBody } from '../physics';

/**
 * v0.11.1: ESTADO de un enemigo en la simulación (sin Phaser). La vista (`EnemySystem`) solo
 * lo lee: posición, `pose` para elegir textura y tinte, `facingLeft` y la vida.
 */

/** Qué está haciendo, para dibujarlo. Cada tipo usa algunas. */
export type EnemyPose = 'walk' | 'windup' | 'aim' | 'telegraph' | 'charge' | 'recover' | 'rest';

export interface SimEnemy {
  id: number;
  kind: EnemyKind;
  /** Cuerpo circular: posición, radio y velocidad (px/s). */
  body: SimBody;
  /** Posición al empezar el último paso (la vista interpola entre esta y la actual). */
  prevX: number;
  prevY: number;
  hp: number;
  maxHp: number;
  attackCooldownMs: number;
  windupMs: number;
  lungeDirX: number;
  lungeDirY: number;
  lungeActiveMs: number;
  /** Estados activos (aturdido, empujado…); se pregunta por etiqueta. */
  status: StatusSet;
  hitThisSwing: boolean;
  /** Ya golpeó al jugador en esta embestida (lobo). */
  chargeHitDone: boolean;
  /** Muerto o retirado. */
  dead: boolean;
  /** Estado de IA propio del tipo (lo crea y lo lee solo su comportamiento). */
  brain?: unknown;
  pose: EnemyPose;
  facingLeft: boolean;
  /** v0.18.2: jugador que lo provocó (vale mientras tenga el estado provocado; '' = nadie). */
  tauntedBy: string;
}

export interface SimEnemyBullet {
  id: number;
  body: SimBody;
  prevX: number;
  prevY: number;
  damage: number;
  look: 'enemy' | 'crow' | 'boss';
  /** v0.11.5: tinte de la bala (las del jefe llevan el color de su perfil). */
  tint?: number;
}

export interface EnemyProjectileOpts {
  speed?: number;
  damage?: number;
  look?: SimEnemyBullet['look'];
  /** v0.11.5: radio (las del jefe son de 8). */
  radius?: number;
  tint?: number;
}

/**
 * Datos del paso para un enemigo. Es UN objeto reutilizado (se reescribe por enemigo):
 * no guardes referencias a él.
 */
export interface EnemyStepCtx {
  dist: number;
  angleToPlayer: number;
  dtMs: number;
  playerX: number;
  playerY: number;
  /** Donde puede estar el centro de un enemigo (dentro de las paredes). */
  bounds: Bounds;
  rng: SeededRng;
  strike(e: SimEnemy, damage: number): void;
  fire(e: SimEnemy, angle: number, opts?: EnemyProjectileOpts): void;
  cue(e: SimEnemy, cue: 'howl' | 'caw' | 'crash'): void;
}

/** Comportamiento de un tipo de enemigo (antes `EnemyDef`, sin la parte visual). */
export interface EnemyBehavior {
  kind: EnemyKind;
  /** Radio del cuerpo circular de colisión. */
  bodyRadius: number;
  /** Crea el `brain` al aparecer. `alive` = enemigos ya activos en la sala. */
  createBrain?(alive: readonly SimEnemy[], rng: SeededRng): unknown;
  /** Una vez por paso, antes de mover a nadie (p. ej. la manada de lobos). */
  prepareStep?(alive: readonly SimEnemy[]): void;
  /** IA del paso: fija la velocidad y la pose (no se llama si está aturdido o empujado). */
  update(e: SimEnemy, f: EnemyStepCtx): void;
  /** Modificadores del daño que recibe (p. ej. el cuervo en descanso recibe ×1.5). */
  damageModifiers?(e: SimEnemy, out: DamageModifier[]): void;
  /** true = un golpe normal no lo empuja (p. ej. lobo embistiendo). */
  ignoresKnockback?(e: SimEnemy): boolean;
  /** true = no girar hacia el jugador este paso. */
  locksFacing?(e: SimEnemy): boolean;
  /** Al ser aturdido: cancelar ataques propios del tipo. */
  onStunned?(e: SimEnemy): void;
  /** Tras moverlo. `blocked` = chocó con un muro, roca o borde. true = se estrelló. */
  onCollision?(e: SimEnemy, blocked: boolean): boolean;
}
