import type { EnemyKind } from '../../data/roomTemplates';
import { crowBehavior } from './crow';
import { meleeBehavior } from './melee';
import { rangedBehavior } from './ranged';
import type { EnemyBehavior } from './types';
import { wolfBehavior } from './wolf';

/**
 * v0.11.1: registro de COMPORTAMIENTOS de enemigos (simulación). La parte visual de cada tipo
 * (texturas, tintes, destello) está en `src/game/enemies/` (`ENEMY_DEFS`).
 *
 * Para agregar un enemigo nuevo:
 * 1. Añade su nombre a `EnemyKind` y a `ENEMY_TAGS` (`src/data/roomTemplates.ts`).
 * 2. Crea `src/sim/enemies/<nombre>.ts` exportando un `EnemyBehavior` y regístralo aquí.
 * 3. Crea su vista en `src/game/enemies/<nombre>.ts` (`EnemyDef`) y regístrala en ese `index.ts`.
 * 4. Pon su vida en `BALANCE.enemies` y su XP en `BALANCE.xp.enemy` (`balanceConfig.ts`).
 * 5. Genera sus texturas (`textures*.ts`) con las claves de su vista.
 */
export const ENEMY_BEHAVIORS: Record<EnemyKind, EnemyBehavior> = {
  melee: meleeBehavior,
  ranged: rangedBehavior,
  wolf: wolfBehavior,
  crow: crowBehavior
};

export * from './types';
export { enemyBoundsOf, ENEMY_WALL_PAD } from './movement';
