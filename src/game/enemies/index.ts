import type { EnemyKind } from '../../data/roomTemplates';
import { crowEnemy } from './crow';
import { meleeEnemy } from './melee';
import { rangedEnemy } from './ranged';
import type { EnemyDef } from './types';
import { wolfEnemy } from './wolf';

/**
 * v0.8.0: registro de enemigos.
 *
 * Para agregar un enemigo nuevo:
 * 1. Añade su nombre a `EnemyKind` y a `ENEMY_TAGS` (`src/data/roomTemplates.ts`).
 * 2. Crea `src/game/enemies/<nombre>.ts` exportando un `EnemyDef`.
 * 3. Regístralo aquí abajo.
 * 4. Pon su vida en `BALANCE.enemies` y su XP en `BALANCE.xp.enemy` (`balanceConfig.ts`).
 * 5. Genera sus texturas (`textures*.ts`) con las claves de `textures`.
 * TypeScript avisa en los pasos 3 y 4 si falta algo; `enemyRegistry.test.ts` lo revisa también.
 */
export const ENEMY_DEFS: Record<EnemyKind, EnemyDef> = {
  melee: meleeEnemy,
  ranged: rangedEnemy,
  wolf: wolfEnemy,
  crow: crowEnemy
};

export type { ActiveEnemy, EnemyDef, EnemyFrame, EnemyStrikeFn } from './types';
