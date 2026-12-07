import { describe, expect, it } from 'vitest';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import {
  REVIVE_HP_FRACTION,
  addMatchPlayer,
  applyMatchAction,
  createFlow,
  createMatch,
  emptyCommand,
  enterMatchRoom,
  goToRoom,
  runOf,
  spawnEnemy,
  spawnPickup,
  statsOf,
  stepMatch,
  stepMatchFlow,
  teleportPlayer,
  type MatchFlow,
  type SimEvent,
  type SimMatch,
  type SimPlayer
} from '../sim';

/**
 * v0.13.2: CAER Y REVIVIR en cooperativo. El caído mira (sin cuerpo para los enemigos) hasta
 * que el grupo pasa a otra sala y ahí revive con la mitad de la vida. Si caen todos, run nueva
 * desde 0. Solo, como siempre: renaces en la sala de inicio con la vida llena.
 */

function combatRoom(m: SimMatch): DungeonRoom {
  return Object.values(m.dungeon.rooms)
    .filter((r) => r.kind === 'COMBAT')
    .sort((a, b) => a.id.localeCompare(b.id))[0];
}

function setup(seed = 'caer', players = 2) {
  const m = createMatch({ seed, classId: 'caballero' });
  const ps: SimPlayer[] = [];
  const classes = ['caballero', 'pistolero', 'caballero'] as const;
  for (let i = 0; i < players; i++) ps.push(addMatchPlayer(m, `g:${i}`, 400 + i * 300, 400, classes[i]));
  const flow = createFlow();
  const room = combatRoom(m);
  enterMatchRoom(m, room.id);
  m.world.enemies.length = 0;
  return { m, flow, ps, room };
}

/** Un golpe enorme junto a un jugador (le llega al más cercano). */
function strike(m: SimMatch, flow: MatchFlow, p: SimPlayer, damage = 9999): SimEvent[] {
  m.world.events.push({ type: 'enemyStrike', id: 999, damage, fromX: p.body.x + 1, fromY: p.body.y });
  return stepMatchFlow(m, flow, []);
}

describe('cooperativo: caer y revivir (v0.13.2)', () => {
  it('el que cae queda caído con 0 de vida, quieto, y el grupo sigue en la sala', () => {
    const { m, flow, ps, room } = setup();
    const [a, b] = ps;
    const evs = strike(m, flow, b);
    expect(evs.some((ev) => ev.type === 'playerDowned' && ev.playerId === b.id)).toBe(true);
    expect(b.downed).toBe(true);
    expect(runOf(m, b).hp).toBe(0);
    expect(a.downed).toBe(false);
    expect(m.roomId).toBe(room.id);
    // Sus comandos no lo mueven
    const x = b.body.x;
    for (let i = 1; i <= 30; i++) stepMatchFlow(m, flow, [undefined, { ...emptyCommand(i), moveX: 1 }]);
    expect(b.body.x).toBe(x);
    // Otro golpe junto a él le llega al vivo más cercano, no al caído
    const again = strike(m, flow, b, 5).filter((ev) => ev.type === 'playerHit');
    expect(again.every((ev) => ev.type === 'playerHit' && ev.playerId === a.id)).toBe(true);
    expect(runOf(m, b).hp).toBe(0);
  });

  it('los enemigos van por el vivo y el caído no recoge ni usa pociones', () => {
    const { m, flow, ps } = setup('fantasma');
    const [a, b] = ps;
    strike(m, flow, b);
    teleportPlayer(a, 200, 200);
    teleportPlayer(b, 800, 450);
    const e = spawnEnemy(m.world, 760, 450, 'melee');
    const d0 = Math.hypot(e.body.x - a.body.x, e.body.y - a.body.y);
    for (let i = 0; i < 60; i++) stepMatch(m, []);
    expect(Math.hypot(e.body.x - a.body.x, e.body.y - a.body.y)).toBeLessThan(d0);
    m.world.enemies.length = 0;
    spawnPickup(m.world, 'gold', 10, b.body.x, b.body.y);
    const gold = runOf(m, a).gold;
    for (let i = 0; i < 60; i++) stepMatch(m, []);
    expect(runOf(m, a).gold).toBe(gold);
    expect(applyMatchAction(m, b, { type: 'potion' })).toEqual({ ok: false, reason: 'DOWNED' });
  });

  it('al pasar el grupo a otra sala, el caído revive con la mitad de la vida', () => {
    const { m, flow, ps, room } = setup('revivir');
    const b = ps[1];
    strike(m, flow, b);
    goToRoom(m, flow, Object.values(room.doors)[0]!, null);
    const evs = m.world.events;
    expect(b.downed).toBe(false);
    const half = Math.ceil(statsOf(m, b).maxHp * REVIVE_HP_FRACTION);
    expect(runOf(m, b).hp).toBe(half);
    expect(evs.some((ev) => ev.type === 'playerRevived' && ev.playerId === b.id && ev.hp === half)).toBe(true);
  });

  it('si caen todos, run nueva desde 0: otra semilla, piso 1, campamento y vida llena', () => {
    const { m, flow, ps } = setup('todos', 3);
    m.floor = 2;
    runOf(m, ps[0]).gold = 120;
    runOf(m, ps[1]).xp = 40;
    strike(m, flow, ps[0]);
    strike(m, flow, ps[1]);
    expect(m.seed).toBe('todos');
    const evs = strike(m, flow, ps[2]);
    expect(evs.some((ev) => ev.type === 'partyWiped' && ev.seed === 'todos·1')).toBe(true);
    expect(evs.some((ev) => ev.type === 'campEntered' && ev.floor === 1)).toBe(true);
    expect(m.seed).toBe('todos·1');
    expect(m.floor).toBe(1);
    expect(m.roomId).toBeNull();
    expect(flow.wipes).toBe(1);
    for (const p of ps) {
      expect(p.downed).toBe(false);
      expect(runOf(m, p).hp).toBe(statsOf(m, p).maxHp);
      expect(runOf(m, p).level).toBe(1);
    }
    expect(runOf(m, ps[0]).gold).toBeLessThan(120);
    expect(runOf(m, ps[1]).xp).toBe(0);
    expect(runOf(m, ps[1]).classId).toBe('pistolero');
  });

  it('solo, caer sigue como siempre: a la sala de inicio con la vida llena', () => {
    const { m, flow, ps } = setup('solo', 1);
    const [a] = ps;
    const evs = strike(m, flow, a);
    expect(evs.some((ev) => ev.type === 'playerDowned')).toBe(true);
    expect(evs.some((ev) => ev.type === 'partyWiped')).toBe(false);
    expect(a.downed).toBe(false);
    expect(m.roomId).toBe(m.dungeon.startRoomId);
    expect(runOf(m, a).hp).toBe(statsOf(m, a).maxHp);
  });
});
