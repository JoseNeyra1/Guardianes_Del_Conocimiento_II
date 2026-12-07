import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { ENEMY_TAGS, type EnemyKind } from '../data/roomTemplates';
import { ENEMY_DEFS } from '../game/enemies';
import { xpForEnemyKind } from '../rules/progression';
import { SeededRng } from '../rules/prng';
import { ENEMY_BEHAVIORS } from '../sim/enemies';

/** v0.8.0 / v0.11.1: todo enemigo de EnemyKind debe estar completo en vista, comportamiento y balance. */
const ALL_KINDS = Object.keys(ENEMY_TAGS) as EnemyKind[];

describe('registro de enemigos', () => {
  it('vista y comportamiento cubren exactamente los tipos de EnemyKind', () => {
    expect(Object.keys(ENEMY_DEFS).sort()).toEqual([...ALL_KINDS].sort());
    expect(Object.keys(ENEMY_BEHAVIORS).sort()).toEqual([...ALL_KINDS].sort());
  });

  it.each(ALL_KINDS)('%s tiene vista, comportamiento, vida y XP coherentes', (kind) => {
    const def = ENEMY_DEFS[kind];
    const beh = ENEMY_BEHAVIORS[kind];
    expect(def.kind).toBe(kind);
    expect(beh.kind).toBe(kind);
    expect(def.textures).toHaveLength(2);
    for (const tex of def.textures) expect(tex).toMatch(/^enemy_/);
    expect(beh.bodyRadius).toBeGreaterThan(0);
    expect(typeof beh.update).toBe('function');
    expect(typeof def.look).toBe('function');
    expect(BALANCE.enemies[kind].hp).toBeGreaterThan(0);
    expect(xpForEnemyKind(kind)).toBeGreaterThan(0);
  });

  it('mantiene los valores de v0.7.4 (refactor sin cambios de juego)', () => {
    expect(ENEMY_BEHAVIORS.melee.bodyRadius).toBe(15);
    expect(ENEMY_BEHAVIORS.ranged.bodyRadius).toBe(15);
    expect(ENEMY_BEHAVIORS.wolf.bodyRadius).toBe(16);
    expect(ENEMY_BEHAVIORS.crow.bodyRadius).toBe(13);
  });

  it('solo el lobo y el cuervo crean cerebro propio', () => {
    const rng = new SeededRng('x');
    expect(ENEMY_BEHAVIORS.melee.createBrain).toBeUndefined();
    expect(ENEMY_BEHAVIORS.ranged.createBrain).toBeUndefined();
    const wolf = ENEMY_BEHAVIORS.wolf.createBrain!([], rng) as { phase: string; circleSide: number };
    expect(wolf.phase).toBe('STALK');
    expect(wolf.circleSide).toBe(1);
    const crow = ENEMY_BEHAVIORS.crow.createBrain!([], rng) as { phase: string };
    expect(crow.phase).toBe('KEEP_AWAY');
  });
});
