import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { ENEMY_TAGS, type EnemyKind } from '../data/roomTemplates';
import { ENEMY_DEFS } from '../game/enemies';
import { xpForEnemyKind } from '../rules/progression';

/** v0.8.0: todo enemigo declarado en EnemyKind debe estar completo en registro y balance. */
const ALL_KINDS = Object.keys(ENEMY_TAGS) as EnemyKind[];

describe('registro de enemigos', () => {
  it('cubre exactamente los tipos de EnemyKind', () => {
    expect(Object.keys(ENEMY_DEFS).sort()).toEqual([...ALL_KINDS].sort());
  });

  it.each(ALL_KINDS)('%s tiene definición, vida y XP coherentes', (kind) => {
    const def = ENEMY_DEFS[kind];
    expect(def.kind).toBe(kind);
    expect(def.textures).toHaveLength(2);
    for (const tex of def.textures) expect(tex).toMatch(/^enemy_/);
    expect(def.bodyRadius).toBeGreaterThan(0);
    expect(typeof def.update).toBe('function');
    expect(BALANCE.enemies[kind].hp).toBeGreaterThan(0);
    expect(xpForEnemyKind(kind)).toBeGreaterThan(0);
  });

  it('mantiene los valores de v0.7.4 (refactor sin cambios de juego)', () => {
    expect(ENEMY_DEFS.melee.bodyRadius).toBe(15);
    expect(ENEMY_DEFS.ranged.bodyRadius).toBe(15);
    expect(ENEMY_DEFS.wolf.bodyRadius).toBe(16);
    expect(ENEMY_DEFS.crow.bodyRadius).toBe(13);
  });

  it('solo el lobo y el cuervo crean cerebro propio', () => {
    expect(ENEMY_DEFS.melee.createBrain).toBeUndefined();
    expect(ENEMY_DEFS.ranged.createBrain).toBeUndefined();
    const wolf = ENEMY_DEFS.wolf.createBrain!([]) as { phase: string; circleSide: number };
    expect(wolf.phase).toBe('STALK');
    expect(wolf.circleSide).toBe(1);
    const crow = ENEMY_DEFS.crow.createBrain!([]) as { phase: string };
    expect(crow.phase).toBe('KEEP_AWAY');
  });
});
