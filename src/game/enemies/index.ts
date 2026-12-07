import type { EnemyKind } from '../../data/roomTemplates';
import { crowEnemy } from './crow';
import { meleeEnemy } from './melee';
import { rangedEnemy } from './ranged';
import type { EnemyDef } from './types';
import { wolfEnemy } from './wolf';

/**
 * v0.8.0 / v0.11.1: registro de la VISTA de cada enemigo (texturas, tintes, destello).
 * El comportamiento está en `src/sim/enemies/` (`ENEMY_BEHAVIORS`); ver allí cómo agregar uno.
 */
export const ENEMY_DEFS: Record<EnemyKind, EnemyDef> = {
  melee: meleeEnemy,
  ranged: rangedEnemy,
  wolf: wolfEnemy,
  crow: crowEnemy
};

export type { ActiveEnemy, EnemyDef, EnemyLook, EnemyStrikeFn } from './types';
