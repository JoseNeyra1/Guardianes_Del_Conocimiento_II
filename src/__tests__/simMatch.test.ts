import { describe, expect, it } from 'vitest';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import { makeBot } from './helpers/matchBot';
import {
  addMatchPlayer,
  createMatch,
  emptyCommand,
  enterMatchRoom,
  startFloor,
  stepMatch,
  type SimEvent,
  type SimMatch,
  runOf
} from '../sim';

/** v0.11.6: una partida completa corre en Node (sin Phaser ni navegador). */

/** Primera sala de combate (en orden de id) que tenga enemigos de entrada. */
function firstCombatRoom(m: SimMatch): DungeonRoom {
  const rooms = Object.values(m.dungeon.rooms)
    .filter((r) => r.kind === 'COMBAT' && (r.combatTemplate?.initialEnemies.length ?? 0) > 0)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!rooms[0]) throw new Error('sin sala de combate');
  return rooms[0];
}

/** Juega una sala de combate con el bot hasta que se limpia (o se acaba el tiempo). */
function playCombatRoom(seed: string) {
  const m = createMatch({ seed, classId: 'caballero' });
  const p = addMatchPlayer(m, 'local');
  const room = firstCombatRoom(m);
  enterMatchRoom(m, room.id);
  const enemiesAtStart = m.world.enemies.length;
  const doorsLockedAtStart = m.world.terrain.doorsLocked;
  const next = makeBot(m);
  const events: SimEvent[] = [];
  const maxSteps = (180 * 1000) / m.world.stepMs; // 3 minutos de juego
  let steps = 0;
  while (!room.cleared && steps < maxSteps) {
    events.push(...stepMatch(m, [next()]));
    steps++;
  }
  return { m, p, room, events, steps, enemiesAtStart, doorsLockedAtStart };
}

describe('partida completa en Node (v0.11.6)', () => {
  it('un bot limpia una sala de combate: bajas, XP, botín y puertas abiertas', () => {
    const { m, room, events, enemiesAtStart, doorsLockedAtStart } = playCombatRoom('sala-node');
    expect(enemiesAtStart).toBeGreaterThan(0);
    expect(doorsLockedAtStart).toBe(true);
    expect(room.cleared).toBe(true);
    expect(m.world.enemies).toHaveLength(0);
    expect(m.world.terrain.doorsLocked).toBe(false);
    expect(events.some((e) => e.type === 'roomCleared')).toBe(true);

    const kills = events.filter((e) => e.type === 'enemyKilled').length;
    expect(kills).toBeGreaterThanOrEqual(enemiesAtStart);
    // La run de la partida lleva la cuenta (antes era el `runCtx` global del navegador)
    expect(runOf(m, m.players[0]).counters.kills).toBe(kills);
    expect(runOf(m, m.players[0]).xp + (runOf(m, m.players[0]).level - 1)).toBeGreaterThan(0);
    // El oro y el maná del botín se recogen con la misma regla que en el navegador
    const gold = events.filter((e) => e.type === 'pickupCollected' && e.kind === 'gold').reduce((s, e) => s + (e.type === 'pickupCollected' ? e.amount : 0), 0);
    expect(runOf(m, m.players[0]).gold).toBeGreaterThanOrEqual(gold);
  });

  it('es determinista: misma semilla, misma partida', () => {
    const trace = (seed: string) => {
      const r = playCombatRoom(seed);
      return [r.steps, runOf(r.m, r.m.players[0]).counters.kills, runOf(r.m, r.m.players[0]).xp, runOf(r.m, r.m.players[0]).gold, runOf(r.m, r.m.players[0]).mana, runOf(r.m, r.m.players[0]).hp, Math.round(r.p.body.x), Math.round(r.p.body.y), r.events.length].join(',');
    };
    expect(trace('det-1')).toBe(trace('det-1'));
  });

  it('el daño de los enemigos baja la vida de la run; al caer renace con la vida llena', () => {
    const m = createMatch({ seed: 'golpes', classId: 'caballero' });
    addMatchPlayer(m, 'local');
    enterMatchRoom(m, firstCombatRoom(m).id);
    const hp0 = runOf(m, m.players[0]).hp;
    let downed = false;
    // Quieto en el centro: los enemigos se acercan y golpean
    for (let i = 0; i < 4000 && !downed; i++) {
      const deaths = runOf(m, m.players[0]).counters.deaths;
      stepMatch(m, [emptyCommand(i + 1)]);
      if (runOf(m, m.players[0]).counters.deaths > deaths) downed = true;
    }
    expect(downed || runOf(m, m.players[0]).hp < hp0).toBe(true);
    if (downed) expect(runOf(m, m.players[0]).hp).toBeGreaterThan(0);
  });

  it('cada piso es un mundo nuevo con su mapa; la run sigue', () => {
    const m = createMatch({ seed: 'pisos', classId: 'pistolero' });
    const p = addMatchPlayer(m, 'local');
    runOf(m, m.players[0]).gold = 77;
    const w1 = m.world;
    const map1 = m.dungeon;
    startFloor(m, 2);
    expect(m.world).not.toBe(w1);
    expect(m.dungeon).not.toBe(map1);
    expect(runOf(m, m.players[0]).floor).toBe(2);
    expect(runOf(m, m.players[0]).gold).toBe(77);
    expect(m.world.players).toContain(p);
  });
});
