import { describe, expect, it } from 'vitest';
import { createPuzzleInstance } from '../rules/puzzleRules';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import {
  addMatchPlayer,
  coopExtraSpawns,
  createMatch,
  enterMatchRoom,
  extraEnemyCount,
  getRomanSlotWorldPos,
  runOf,
  statsOf,
  stepMatch,
  teleportPlayer,
  type SimMatch
} from '../sim';
import { ROMAN_SLOTS } from '../data/codexData';

/**
 * v0.13.4: ESCALADO Y ACERTIJOS del cooperativo. Más jugadores = más enemigos (sin más vida);
 * cualquiera resuelve los acertijos (cada uno carga su pilar); el jefe alcanza a todos.
 */

function withPlayers(seed: string, n: number): SimMatch {
  const m = createMatch({ seed, classId: 'caballero' });
  for (let i = 0; i < n; i++) addMatchPlayer(m, `g:${i}`, 400 + i * 80, 400, i % 2 === 0 ? 'caballero' : 'pistolero');
  return m;
}

function combatRooms(m: SimMatch): DungeonRoom[] {
  return Object.values(m.dungeon.rooms)
    .filter((r) => r.kind === 'COMBAT' && (r.combatTemplate?.initialEnemies.length ?? 0) > 0)
    .sort((a, b) => a.id.localeCompare(b.id));
}

describe('cooperativo: escalado, acertijos y jefe (v0.13.4)', () => {
  it('la tabla de enemigos extra: nada solo, más con cada jugador', () => {
    expect(extraEnemyCount(3, 1)).toBe(0);
    expect(extraEnemyCount(2, 2)).toBe(1);
    expect(extraEnemyCount(3, 2)).toBe(2);
    expect(extraEnemyCount(2, 3)).toBe(2);
    expect(extraEnemyCount(2, 4)).toBe(3);
    expect(extraEnemyCount(0, 4)).toBe(0);
  });

  it('con más jugadores aparecen más enemigos, en baldosas libres y lejos de las puertas', () => {
    for (const n of [1, 2, 3, 4]) {
      const m = withPlayers('escala', n);
      for (const room of combatRooms(m).slice(0, 4)) {
        enterMatchRoom(m, room.id);
        const base = room.combatTemplate!.initialEnemies.length;
        expect(m.world.enemies.length).toBeGreaterThanOrEqual(base + (n > 1 ? 1 : 0));
        expect(m.world.enemies.length).toBeLessThanOrEqual(base + extraEnemyCount(base, n));
        const extras = m.world.enemies.slice(base);
        for (const e of extras) {
          for (const d of m.world.terrain.doors) expect(Math.hypot(d.x - e.body.x, d.y - e.body.y)).toBeGreaterThanOrEqual(200);
          for (const rock of m.world.terrain.rocks) {
            const inside = e.body.x > rock.x && e.body.x < rock.x + rock.w && e.body.y > rock.y && e.body.y < rock.y + rock.h;
            expect(inside).toBe(false);
          }
          // Misma vida que los de la plantilla del mismo tipo
          const twin = m.world.enemies.find((o) => o.kind === e.kind && !extras.includes(o));
          if (twin) expect(e.hp).toBe(twin.hp);
        }
      }
    }
  });

  it('los extra salen igual con la misma semilla (servidor y tests ven lo mismo)', () => {
    const a = withPlayers('mismo', 3);
    const b = withPlayers('mismo', 3);
    const room = combatRooms(a)[0];
    enterMatchRoom(a, room.id);
    enterMatchRoom(b, room.id);
    const pos = (m: SimMatch) => m.world.enemies.map((e) => [e.kind, e.body.x, e.body.y]);
    expect(pos(a)).toEqual(pos(b));
    const spawns = coopExtraSpawns(a.world, room.id, room.combatTemplate!.initialEnemies, 3);
    expect(spawns.length).toBe(extraEnemyCount(room.combatTemplate!.initialEnemies.length, 3));
  });

  it('acertijo de pares: cada uno carga su pilar y no le quita el suyo al otro', () => {
    const m = withPlayers('pares', 2);
    const room = Object.values(m.dungeon.rooms).find((r) => r.kind === 'PUZZLE')!;
    room.puzzle = createPuzzleInstance('PARES', 'coop-pares');
    enterMatchRoom(m, room.id);
    const [a, b] = m.players;
    const [pa, pb] = m.puzzle.pedestals;
    teleportPlayer(a, pa.x, pa.y + 40);
    teleportPlayer(b, pb.x, pb.y + 40);
    m.puzzle.interact(room, a);
    m.puzzle.interact(room, b);
    expect(m.puzzle.carriedBy(a.id)).toBe(pa);
    expect(m.puzzle.carriedBy(b.id)).toBe(pb);
    // Cada pilar sigue a quien lo lleva
    teleportPlayer(a, 300, 300);
    teleportPlayer(b, 700, 450);
    stepMatch(m, []);
    expect(Math.abs(pa.x - a.body.x)).toBeLessThan(2);
    expect(Math.abs(pb.x - b.body.x)).toBeLessThan(2);
    // A encaja el suyo en una base; B sigue con el suyo en las manos
    const slot = ROMAN_SLOTS[0];
    const base = getRomanSlotWorldPos(slot);
    teleportPlayer(a, base.x + 20, base.y + 20);
    m.puzzle.interact(room, a);
    expect(m.puzzle.carriedBy(a.id)).toBeNull();
    expect(room.puzzle!.pedestals.find((q) => q.id === pa.id)!.placedOnSlot).toBe(slot);
    expect(m.puzzle.carriedBy(b.id)).toBe(pb);
  });

  it('si el que carga un pilar cae, lo suelta donde está', () => {
    const m = withPlayers('suelta', 2);
    const room = Object.values(m.dungeon.rooms).find((r) => r.kind === 'PUZZLE')!;
    room.puzzle = createPuzzleInstance('PARES', 'coop-suelta');
    enterMatchRoom(m, room.id);
    const [a, b] = m.players;
    const ped = m.puzzle.pedestals[0];
    teleportPlayer(b, ped.x, ped.y + 40);
    m.puzzle.interact(room, b);
    expect(m.puzzle.carriedBy(b.id)).toBe(ped);
    teleportPlayer(a, 150, 150);
    m.world.events.push({ type: 'enemyStrike', id: 1, damage: 9999, fromX: b.body.x, fromY: b.body.y });
    stepMatch(m, []);
    expect(b.downed).toBe(true);
    expect(ped.carriedBy).toBeNull();
    expect(m.puzzle.carriedBy(b.id)).toBeNull();
  });

  it('las zonas del jefe golpean a todos los que están dentro (no solo a su objetivo)', () => {
    const m = withPlayers('jefe', 3);
    const bossId = Object.keys(m.dungeon.rooms).find((k) => m.dungeon.rooms[k].kind === 'BOSS')!;
    enterMatchRoom(m, bossId);
    const [a, b, c] = m.players;
    teleportPlayer(a, 400, 400);
    teleportPlayer(b, 430, 410);
    teleportPlayer(c, 900, 200);
    const boss = m.world.boss!;
    boss.hazards.push({ shape: 'circle', x: 415, y: 405, r: 60, w: 0, h: 0, delayMs: 0, lingerMs: 0, damage: 7, detonated: false, color: 0xef4444 });
    const hits = stepMatch(m, []).filter((ev) => ev.type === 'playerHit');
    const ids = hits.map((h) => (h.type === 'playerHit' ? h.playerId : ''));
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
    expect(ids).not.toContain(c.id);
    expect(runOf(m, c).hp).toBe(statsOf(m, c).maxHp);
  });
});
