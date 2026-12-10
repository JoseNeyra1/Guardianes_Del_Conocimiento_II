import { describe, expect, it } from 'vitest';
import { MatchRunner } from '../net/matchRunner';
import { createPuzzleInstance } from '../rules/puzzleRules';
import { equippedByOther } from '../rules/runState';
import { getEquipped } from '../rules/equipment';
import {
  addMatchPlayer,
  classOf,
  createFlow,
  createMatch,
  enterMatchRoom,
  removeMatchPlayer,
  runOf,
  spawnEnemy,
  statsOf,
  stepMatch,
  stepMatchFlow,
  teleportPlayer,
  type SimMatch
} from '../sim';

/**
 * v0.13.5: SALIDAS del cooperativo. Quien se va a mitad de partida se lleva a su héroe; quien
 * se desconecta queda fuera del juego mientras se le espera; el daño entre jugadores no existe.
 */

function duo(seed = 'salida'): SimMatch {
  const m = createMatch({ seed, classId: 'caballero' });
  addMatchPlayer(m, 'g:a', 400, 400, 'caballero');
  addMatchPlayer(m, 'g:b', 700, 400, 'pistolero');
  return m;
}

const combatRoom = (m: SimMatch) =>
  Object.values(m.dungeon.rooms)
    .filter((r) => r.kind === 'COMBAT')
    .sort((a, b) => a.id.localeCompare(b.id))[0];

describe('cooperativo: salidas, reconexión y PvP apagado (v0.13.5)', () => {
  it('si se va el primero, su héroe sale y el otro conserva su run y su clase', () => {
    const m = duo();
    const [a, b] = m.players;
    const sword = getEquipped(runOf(m, a), 'sword')!;
    expect(equippedByOther(Object.values(m.runs), runOf(m, b), sword.uid)).toBe(true);
    expect(removeMatchPlayer(m, a.id)).toBe(true);
    expect(m.players).toEqual([b]);
    expect(m.world.players).toEqual([b]);
    expect(m.runs[a.id]).toBeUndefined();
    expect(m.kits[a.id]).toBeUndefined();
    // v0.14.0: el que se queda conserva su run y su clase (no hay "primer jugador" que heredar)
    expect(classOf(m, b)).toBe('pistolero');
    expect(m.world.events.some((ev) => ev.type === 'playerLeft' && ev.playerId === a.id)).toBe(true);
    // Lo que llevaba puesto queda libre en la mochila común
    expect(equippedByOther(Object.values(m.runs), runOf(m, b), sword.uid)).toBe(false);
    // Al último no se le quita
    expect(removeMatchPlayer(m, b.id)).toBe(false);
  });

  it('si el que se va cargaba un pilar, lo suelta', () => {
    const m = duo('pilar');
    const room = Object.values(m.dungeon.rooms).find((r) => r.kind === 'PUZZLE')!;
    room.puzzle = createPuzzleInstance('PEDESTALES', 'salida-pares');
    enterMatchRoom(m, room.id);
    const b = m.players[1];
    const ped = m.puzzle.pedestals[0];
    teleportPlayer(b, ped.x, ped.y + 40);
    m.puzzle.interact(room, b);
    expect(ped.carriedBy).toBe(b.id);
    removeMatchPlayer(m, b.id);
    expect(ped.carriedBy).toBeNull();
  });

  it('el desconectado queda fuera del juego: los enemigos van por el otro', () => {
    const m = duo('fuera');
    enterMatchRoom(m, combatRoom(m).id);
    m.world.enemies.length = 0;
    const [a, b] = m.players;
    teleportPlayer(a, 250, 250);
    teleportPlayer(b, 800, 450);
    b.away = true;
    const e = spawnEnemy(m.world, 780, 450, 'melee');
    const d0 = Math.hypot(e.body.x - a.body.x, e.body.y - a.body.y);
    const hits = [];
    for (let i = 0; i < 90; i++) hits.push(...stepMatch(m, []).filter((ev) => ev.type === 'playerHit'));
    expect(hits.every((h) => h.type === 'playerHit' && h.playerId === a.id)).toBe(true);
    expect(runOf(m, b).hp).toBe(statsOf(m, b).maxHp);
    expect(Math.hypot(e.body.x - a.body.x, e.body.y - a.body.y)).toBeLessThan(d0);
  });

  it('caído uno y desconectado el otro: cayó el grupo (run nueva)', () => {
    const m = duo('grupo');
    const flow = createFlow();
    enterMatchRoom(m, combatRoom(m).id);
    m.world.enemies.length = 0;
    const [a, b] = m.players;
    b.away = true;
    m.world.events.push({ type: 'enemyStrike', id: 1, damage: 9999, fromX: a.body.x, fromY: a.body.y });
    const evs = stepMatchFlow(m, flow, []);
    expect(evs.some((ev) => ev.type === 'partyWiped')).toBe(true);
  });

  it('si el grupo se va y el que queda estaba caído, renace como solo en la sala de inicio', () => {
    const m = duo('solo');
    const flow = createFlow();
    enterMatchRoom(m, combatRoom(m).id);
    m.world.enemies.length = 0;
    const [a, b] = m.players;
    m.world.events.push({ type: 'enemyStrike', id: 1, damage: 9999, fromX: b.body.x, fromY: b.body.y });
    stepMatchFlow(m, flow, []);
    expect(b.downed).toBe(true);
    removeMatchPlayer(m, a.id);
    stepMatchFlow(m, flow, []);
    expect(b.downed).toBe(false);
    expect(m.roomId).toBe(m.dungeon.startRoomId);
    expect(runOf(m, b).hp).toBe(statsOf(m, b).maxHp);
  });

  it('MatchRunner: desconectarse marca al héroe, volver lo devuelve; irse lo quita y avisa', () => {
    const r = new MatchRunner({ seed: 'r', classId: 'caballero', playerId: 'g:a', players: [{ id: 'g:a', classId: 'caballero' }, { id: 'g:b', classId: 'pistolero' }] });
    const b = r.match.players[1];
    r.disconnected('g:b');
    expect(b.away).toBe(true);
    expect(r.paused).toBe(false);
    r.reconnected('g:b');
    expect(b.away).toBe(false);
    expect(r.removePlayer('g:a')).toBe(true);
    expect(r.has('g:a')).toBe(false);
    expect(r.solo).toBe(true);
    expect(r.tick().some((ev) => ev.type === 'playerLeft' && ev.playerId === 'g:a')).toBe(true);
    // Solo: desconectarse vuelve a pausar
    r.disconnected('g:b');
    expect(r.paused).toBe(true);
  });

  it('el PvP existe como interruptor y está apagado', () => {
    expect(duo().pvp).toBe(false);
  });
});
