import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { STATUS_TAG } from '../rules/status';
import {
  advanceTime,
  boundsFromBox,
  createWorld,
  damageEnemy,
  destroyEnemyBulletsInCircle,
  fireEnemyBullet,
  spawnEnemy,
  stepEnemies,
  stunEnemy,
  type EnemyTarget,
  type SimEvent,
  type SimWorld
} from '../sim';

/** v0.11.1: los enemigos corren enteros en la simulación (Node, sin Phaser). */
const ROOM = boundsFromBox(184, 176, 832, 448);

function world(seed = 'enemigos', solids = [] as { x: number; y: number; w: number; h: number }[]): SimWorld {
  return createWorld({ seed, bounds: ROOM, solids });
}

function run(w: SimWorld, target: EnemyTarget, ms: number): SimEvent[] {
  const all: SimEvent[] = [];
  for (let t = 0; t < ms; t += w.stepMs) {
    stepEnemies(w, [target], w.stepMs);
    advanceTime(w);
    all.push(...w.events);
    w.events.length = 0;
  }
  return all;
}

const player = (x: number, y: number, dodging = false): EnemyTarget => ({ id: 'p1', x, y, hitR: 13, dodging });

describe('enemigos en la simulación', () => {
  it('aparecen dentro de la sala con su vida y radio', () => {
    const w = world();
    const e = spawnEnemy(w, 0, 0, 'wolf');
    expect(e.body.x).toBe(ROOM.minX + 22);
    expect(e.body.y).toBe(ROOM.minY + 22);
    expect(e.hp).toBe(BALANCE.enemies.wolf.hp);
    expect(e.body.r).toBe(16);
    expect(w.enemies).toEqual([e]);
    expect(w.events).toContainEqual({ type: 'enemySpawned', id: e.id });
  });

  it('el cuerpo a cuerpo persigue, se carga y golpea al jugador', () => {
    const w = world();
    const e = spawnEnemy(w, 400, 400, 'melee');
    const events = run(w, player(600, 400), 3000);
    const strike = events.find((ev) => ev.type === 'enemyStrike');
    expect(strike).toMatchObject({ type: 'enemyStrike', id: e.id, damage: BALANCE.enemies.melee.contactDamage });
    expect(e.body.x).toBeGreaterThan(500);
  });

  it('el de distancia dispara balas que alcanzan al jugador', () => {
    const w = world();
    spawnEnemy(w, 400, 400, 'ranged');
    const events = run(w, player(620, 400), 4000);
    const hit = events.find((ev) => ev.type === 'bulletHitPlayer');
    expect(hit).toMatchObject({ damage: BALANCE.enemies.ranged.bulletDamage });
  });

  it('en dash las balas atraviesan al jugador', () => {
    const w = world();
    fireEnemyBullet(w, 400, 400, 0, { damage: 12 });
    const events = run(w, player(500, 400, true), 1000);
    expect(events.some((ev) => ev.type === 'bulletHitPlayer')).toBe(false);
  });

  it('las balas mueren contra una roca', () => {
    const w = world('x', [{ x: 450, y: 350, w: 64, h: 100 }]);
    fireEnemyBullet(w, 400, 400, 0);
    run(w, player(700, 400), 1000);
    expect(w.enemyBullets).toHaveLength(0);
  });

  it('los enemigos no atraviesan las rocas', () => {
    const rock = { x: 480, y: 300, w: 64, h: 200 };
    const w = world('x', [rock]);
    const e = spawnEnemy(w, 400, 400, 'melee');
    run(w, player(700, 400), 1500);
    const inside = e.body.x > rock.x - e.body.r && e.body.x < rock.x + rock.w + e.body.r && e.body.y > rock.y && e.body.y < rock.y + rock.h;
    expect(inside).toBe(false);
  });

  it('no se enciman entre ellos', () => {
    const w = world();
    const a = spawnEnemy(w, 500, 400, 'melee');
    const b = spawnEnemy(w, 502, 400, 'melee');
    run(w, player(800, 400), 500);
    expect(Math.hypot(a.body.x - b.body.x, a.body.y - b.body.y)).toBeGreaterThanOrEqual(a.body.r + b.body.r - 1);
  });

  it('daño, empuje y muerte con evento', () => {
    const w = world();
    const e = spawnEnemy(w, 500, 400, 'melee');
    expect(damageEnemy(w, e, 10, 480, 400, 290)).toBe(false);
    expect(e.hp).toBe(BALANCE.enemies.melee.hp - 10);
    expect(e.body.vx).toBeGreaterThan(0);
    expect(e.status.has(STATUS_TAG.knockback)).toBe(true);
    expect(damageEnemy(w, e, 999, 480, 400)).toBe(true);
    expect(w.enemies).toHaveLength(0);
    expect(w.events).toContainEqual({ type: 'enemyKilled', id: e.id, kind: 'melee', x: e.body.x, y: e.body.y });
    // muerto no recibe más daño
    expect(damageEnemy(w, e, 10, 0, 0)).toBe(false);
  });

  it('aturdido no se mueve ni ataca', () => {
    const w = world();
    const e = spawnEnemy(w, 560, 400, 'melee');
    stunEnemy(e, 1000);
    const events = run(w, player(600, 400), 900);
    expect(e.body.x).toBe(560);
    expect(events.some((ev) => ev.type === 'enemyStrike')).toBe(false);
  });

  it('el lobo aúlla (telegrafía) antes de embestir', () => {
    const w = world('lobo');
    spawnEnemy(w, 300, 400, 'wolf');

    const events = run(w, player(ROOM.minX + 30, 400), 8000);
    expect(events.some((ev) => ev.type === 'enemyCue' && ev.cue === 'howl')).toBe(true);
  });

  it('destroyEnemyBulletsInCircle', () => {
    const w = world();
    fireEnemyBullet(w, 400, 400, 0);
    fireEnemyBullet(w, 700, 400, 0);
    expect(destroyEnemyBulletsInCircle(w, 400, 400, 20)).toBe(1);
    expect(w.enemyBullets).toHaveLength(1);
  });

  it('determinista: misma semilla, misma pelea', () => {
    const fight = () => {
      const w = world('repetible', [{ x: 560, y: 360, w: 64, h: 64 }]);
      for (const k of ['melee', 'ranged', 'wolf', 'wolf', 'crow'] as const) spawnEnemy(w, 300 + w.rng.combat.int(0, 400), 250 + w.rng.combat.int(0, 300), k);
      const events = run(w, player(600, 300), 6000);
      return { events, pos: w.enemies.map((e) => [e.body.x, e.body.y, e.hp]) };
    };
    expect(fight()).toEqual(fight());
  });
});
