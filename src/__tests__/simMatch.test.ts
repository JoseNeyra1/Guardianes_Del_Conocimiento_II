import { describe, expect, it } from 'vitest';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import {
  BTN,
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  addMatchPlayer,
  createMatch,
  emptyCommand,
  enterMatchRoom,
  startFloor,
  stepMatch,
  type PlayerCommand,
  type SimEvent,
  type SimMatch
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

/**
 * Bot sencillo: camina hacia el enemigo más cercano (o hacia el centro si no hay ninguno, a esperar
 * los arbustos) y tajea cuando lo tiene cerca. Si se atasca contra una roca, rodea un rato.
 */
function bot(m: SimMatch) {
  let seq = 0;
  let stuckMs = 0;
  let sidestepMs = 0;
  let lastX = 0;
  let lastY = 0;
  return (): PlayerCommand => {
    const p = m.players[0];
    const cmd = emptyCommand(++seq);
    let tx = ROOM_CENTER_X;
    let ty = ROOM_CENTER_Y;
    let best = Infinity;
    for (const e of m.world.enemies) {
      const d = Math.hypot(e.body.x - p.body.x, e.body.y - p.body.y);
      if (d < best) {
        best = d;
        tx = e.body.x;
        ty = e.body.y;
      }
    }
    const dx = tx - p.body.x;
    const dy = ty - p.body.y;
    cmd.aim = Math.atan2(dy, dx);
    if (best < 62) {
      cmd.pressed = BTN.attack;
    } else {
      const moved = Math.hypot(p.body.x - lastX, p.body.y - lastY);
      stuckMs = moved < 0.4 ? stuckMs + m.world.stepMs : 0;
      if (stuckMs > 250) {
        sidestepMs = 600;
        stuckMs = 0;
      }
      if (sidestepMs > 0) {
        sidestepMs -= m.world.stepMs;
        // Rodea en perpendicular a la dirección del objetivo
        cmd.moveX = Math.sign(-dy) || 1;
        cmd.moveY = Math.sign(dx) || 1;
      } else {
        cmd.moveX = Math.abs(dx) > 6 ? Math.sign(dx) : 0;
        cmd.moveY = Math.abs(dy) > 6 ? Math.sign(dy) : 0;
      }
    }
    lastX = p.body.x;
    lastY = p.body.y;
    return cmd;
  };
}

/** Juega una sala de combate con el bot hasta que se limpia (o se acaba el tiempo). */
function playCombatRoom(seed: string) {
  const m = createMatch({ seed, classId: 'caballero' });
  const p = addMatchPlayer(m, 'local');
  const room = firstCombatRoom(m);
  enterMatchRoom(m, room.id);
  const enemiesAtStart = m.world.enemies.length;
  const doorsLockedAtStart = m.world.terrain.doorsLocked;
  const next = bot(m);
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
    expect(m.run.counters.kills).toBe(kills);
    expect(m.run.xp + (m.run.level - 1)).toBeGreaterThan(0);
    // El oro y el maná del botín se recogen con la misma regla que en el navegador
    const gold = events.filter((e) => e.type === 'pickupCollected' && e.kind === 'gold').reduce((s, e) => s + (e.type === 'pickupCollected' ? e.amount : 0), 0);
    expect(m.run.gold).toBeGreaterThanOrEqual(gold);
  });

  it('es determinista: misma semilla, misma partida', () => {
    const trace = (seed: string) => {
      const r = playCombatRoom(seed);
      return [r.steps, r.m.run.counters.kills, r.m.run.xp, r.m.run.gold, r.m.run.mana, r.m.run.hp, Math.round(r.p.body.x), Math.round(r.p.body.y), r.events.length].join(',');
    };
    expect(trace('det-1')).toBe(trace('det-1'));
  });

  it('el daño de los enemigos baja la vida de la run; al caer renace con la vida llena', () => {
    const m = createMatch({ seed: 'golpes', classId: 'caballero' });
    addMatchPlayer(m, 'local');
    enterMatchRoom(m, firstCombatRoom(m).id);
    const hp0 = m.run.hp;
    let downed = false;
    // Quieto en el centro: los enemigos se acercan y golpean
    for (let i = 0; i < 4000 && !downed; i++) {
      const deaths = m.run.counters.deaths;
      stepMatch(m, [emptyCommand(i + 1)]);
      if (m.run.counters.deaths > deaths) downed = true;
    }
    expect(downed || m.run.hp < hp0).toBe(true);
    if (downed) expect(m.run.hp).toBeGreaterThan(0);
  });

  it('cada piso es un mundo nuevo con su mapa; la run sigue', () => {
    const m = createMatch({ seed: 'pisos', classId: 'pistolero' });
    const p = addMatchPlayer(m, 'local');
    m.run.gold = 77;
    const w1 = m.world;
    const map1 = m.dungeon;
    startFloor(m, 2);
    expect(m.world).not.toBe(w1);
    expect(m.dungeon).not.toBe(map1);
    expect(m.run.floor).toBe(2);
    expect(m.run.gold).toBe(77);
    expect(m.world.players).toContain(p);
  });
});
