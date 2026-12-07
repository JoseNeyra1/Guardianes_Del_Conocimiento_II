import type { EnemyKind } from '../../data/roomTemplates';
import type { SimEnemy } from '../../sim/enemies/types';

/**
 * v0.11.1: VISTA de un tipo de enemigo. El estado y la IA están en `src/sim/enemies/`; aquí solo
 * se decide cómo se ve según la `pose` que deja la simulación.
 */

/** El enemigo es el estado de la simulación (se conserva el nombre de siempre). */
export type ActiveEnemy = SimEnemy;

/** Golpe de contacto de un enemigo: daño y origen (para el arco del escudo). */
export type EnemyStrikeFn = (damage: number, fromX: number, fromY: number) => void;

/** Cómo dibujarlo este cuadro: textura y tinte (null = sin tinte). */
export interface EnemyLook {
  texture: string;
  tint: number | null;
}

export interface EnemyDef {
  kind: EnemyKind;
  /** [quieto, caminando]: claves de textura generadas en `textures*.ts`. */
  textures: readonly [string, string];
  /** Color del destello al morir. */
  burstColor: number;
  /**
   * Escribe en `out` la textura y el tinte según la pose.
   * `animFrame` alterna 0/1 cada 180 ms; `now` es el reloj de la escena (parpadeos).
   */
  look(e: SimEnemy, animFrame: number, now: number, out: EnemyLook): void;
}
