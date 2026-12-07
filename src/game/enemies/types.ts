import type Phaser from 'phaser';
import type { EnemyKind } from '../../data/roomTemplates';
import type { DamageModifier } from '../../rules/damage';
import type { StatusSet } from '../../rules/status';

/**
 * v0.8.0: contrato de un tipo de enemigo.
 * Cada enemigo vive en su propio archivo de `src/game/enemies/` y se registra en `index.ts`.
 * Este módulo y las definiciones NO importan Phaser en tiempo de ejecución (solo tipos),
 * así se pueden revisar en los tests de Vitest.
 */

export interface ActiveEnemy {
  sprite: Phaser.Physics.Arcade.Sprite;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  attackCooldownMs: number;
  windupMs: number;
  lungeDirX: number;
  lungeDirY: number;
  lungeActiveMs: number;
  /**
   * v0.8.9: estados activos (aturdido, empujado…). Se pregunta por etiqueta:
   * `status.has(STATUS_TAG.stunned)`. Antes eran los campos `stunMs` y `knockbackMs`.
   */
  status: StatusSet;
  hitThisSwing: boolean;
  /** Ya golpeó al jugador en esta embestida (lobo). */
  chargeHitDone: boolean;
  hpBar: Phaser.GameObjects.Graphics;
  /** v0.6.0: vida con la que se dibujó la barra (solo se redibuja si cambia). */
  hpBarDrawnHp?: number;
  /** v0.6.0: muerto o retirado; reemplaza las búsquedas `includes()` por frame. */
  dead?: boolean;
  /** v0.8.0: estado de IA propio del tipo (lo crea y lo lee solo su definición). */
  brain?: unknown;
}

/** Golpe de contacto de un enemigo: daño y origen (para el arco del escudo). */
export type EnemyStrikeFn = (damage: number, fromX: number, fromY: number) => void;

export interface EnemyProjectileOpts {
  speed?: number;
  damage?: number;
  texture?: string;
}

/**
 * Datos del frame que `EnemySystem` pasa a cada enemigo.
 * Es UN objeto reutilizado (se reescribe por enemigo): no guardes referencias a él.
 */
export interface EnemyFrame {
  body: Phaser.Physics.Arcade.Body;
  dist: number;
  angleToPlayer: number;
  /** 0/1: alterna la textura de caminar cada 180 ms. */
  animFrame: number;
  deltaMs: number;
  /** `scene.time.now` (para parpadeos). */
  now: number;
  playerX: number;
  playerY: number;
  onStrikePlayer: EnemyStrikeFn;
  fireProjectile(fromX: number, fromY: number, angle: number, opts?: EnemyProjectileOpts): void;
}

export interface EnemyDef {
  kind: EnemyKind;
  /** [quieto, caminando]: claves de textura generadas en `textures*.ts`. */
  textures: readonly [string, string];
  /** Color del destello al morir. */
  burstColor: number;
  /** Radio del cuerpo circular de colisión. */
  bodyRadius: number;

  /** Crea el `brain` al aparecer. `alive` = enemigos ya activos en la sala. */
  createBrain?(alive: readonly ActiveEnemy[]): unknown;
  /** Una vez por frame, antes de mover a nadie (p. ej. la manada de lobos). */
  prepareFrame?(alive: readonly ActiveEnemy[]): void;
  /** IA del frame (no se llama si está aturdido o empujado). */
  update(e: ActiveEnemy, f: EnemyFrame): void;

  /** v0.8.8: modificadores del daño que recibe (p. ej. el cuervo en descanso recibe ×1.5). */
  damageModifiers?(e: ActiveEnemy, out: DamageModifier[]): void;
  /** true = un golpe normal no lo empuja (p. ej. lobo embistiendo). */
  ignoresKnockback?(e: ActiveEnemy): boolean;
  /** true = no girar el sprite hacia el jugador este frame. */
  locksFacing?(e: ActiveEnemy): boolean;
  /** Al ser aturdido: cancelar ataques propios del tipo. */
  onStunned?(e: ActiveEnemy): void;
  /** Tras confinarlo a la sala. Devuelve true si se estrelló (el sistema sacude la cámara). */
  onCollision?(e: ActiveEnemy, body: Phaser.Physics.Arcade.Body, hitWall: boolean): boolean;
}
