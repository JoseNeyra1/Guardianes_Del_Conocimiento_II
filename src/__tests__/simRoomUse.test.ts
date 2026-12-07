import { describe, expect, it } from 'vitest';
import type { DungeonRoom, RoomKind } from '../rules/dungeonGenerator';
import {
  ATRIL,
  PROBLEM_PILLAR,
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  TRAPDOOR,
  addMatchPlayer,
  createMatch,
  matchInteract,
  refreshPlayerSolids,
  type SimMatch,
  runOf
} from '../sim';
import { clearRoomWithBot, enterAt } from './helpers/matchBot';

/** v0.12.0: las salas se usan en la simulación (cofres, santuario, atril, acertijo, trampilla). */

function newMatch(seed: string): SimMatch {
  const m = createMatch({ seed, classId: 'caballero' });
  addMatchPlayer(m, 'local');
  return m;
}

/** Primera semilla (de una lista fija) cuyo piso 1 tiene una sala de este tipo. */
function matchWith(kind: RoomKind, extra: (r: DungeonRoom) => boolean = () => true): { m: SimMatch; room: DungeonRoom } {
  for (let i = 0; i < 60; i++) {
    const m = newMatch(`salas-${i}`);
    const room = Object.values(m.dungeon.rooms)
      .sort((a, b) => a.id.localeCompare(b.id))
      .find((r) => r.kind === kind && extra(r));
    if (room) return { m, room };
  }
  throw new Error(`sin sala ${kind}`);
}

describe('usar las salas en la simulación (v0.12.0)', () => {
  it('cofre del tesoro: oro, equipo y hoja; una sola vez; mismo botín con la misma semilla', () => {
    const open = () => {
      const { m, room } = matchWith('CHEST');
      enterAt(m, room.id, ROOM_CENTER_X, ROOM_CENTER_Y + 40);
      const gold0 = runOf(m, m.players[0]).gold;
      const use = matchInteract(m, m.players[0]);
      if (use?.kind !== 'chest') throw new Error('se esperaba un cofre');
      expect(use.chest).toBe('treasure');
      expect(room.chestOpened).toBe(true);
      expect(runOf(m, m.players[0]).gold).toBe(gold0 + use.gold);
      expect(runOf(m, m.players[0]).counters.chestsOpened).toBe(1);
      expect(matchInteract(m, m.players[0])).toBeNull();
      expect(m.world.events.some((e) => e.type === 'roomUsed' && e.use.kind === 'chest')).toBe(true);
      return JSON.stringify({ gold: use.gold, item: use.item?.defId ?? null, rarity: use.item?.rarity ?? null, page: use.pageId });
    };
    expect(open()).toBe(open());
  });

  it('santuario: +4 de espada, cura 45 (sin pasar el máximo) y su hoja clave', () => {
    const { m, room } = matchWith('SANCTUARY');
    enterAt(m, room.id, ROOM_CENTER_X, ROOM_CENTER_Y + 40);
    runOf(m, m.players[0]).hp = 10;
    const use = matchInteract(m, m.players[0]);
    if (use?.kind !== 'shrine') throw new Error('se esperaba el santuario');
    expect(runOf(m, m.players[0]).hp).toBe(55);
    expect(runOf(m, m.players[0]).blessings.damage).toBe(4);
    expect(room.sanctuaryUsed).toBe(true);
    if (room.keyPageId) expect(runOf(m, m.players[0]).pagesOwned).toContain(room.keyPageId);
    expect(matchInteract(m, m.players[0])).toBeNull();
  });

  it('atril: entrega las hojas de respaldo que faltan', () => {
    const m = newMatch('atril');
    enterAt(m, m.dungeon.startRoomId, ATRIL.x, ATRIL.y + 50);
    const use = matchInteract(m, m.players[0]);
    if (use?.kind !== 'atril') throw new Error('se esperaba el atril');
    expect(use.pages).toEqual(m.dungeon.startPageIds);
    for (const id of m.dungeon.startPageIds) expect(runOf(m, m.players[0]).pagesOwned).toContain(id);
    const again = matchInteract(m, m.players[0]);
    expect(again?.kind === 'atril' && again.pages).toEqual([]);
  });

  it('acertijo: el pilar da el enunciado; resuelto, el cofre da recurso de forja y oro', () => {
    const { m, room } = matchWith('PUZZLE', (r) => Boolean(r.puzzle));
    enterAt(m, room.id, PROBLEM_PILLAR.x, PROBLEM_PILLAR.y + 50);
    // El pilar frena al jugador (sólido del acertijo en la partida)
    refreshPlayerSolids(m);
    expect(m.world.room.playerSolids.length).toBeGreaterThan(0);
    expect(matchInteract(m, m.players[0])?.kind).toBe('puzzleNote');

    room.puzzle!.solved = true;
    enterAt(m, room.id, ROOM_CENTER_X, ROOM_CENTER_Y + 40);
    const gold0 = runOf(m, m.players[0]).gold;
    const use = matchInteract(m, m.players[0]);
    if (use?.kind !== 'puzzleChest') throw new Error('se esperaba el cofre del acertijo');
    expect(runOf(m, m.players[0]).resources).toHaveLength(1);
    expect(runOf(m, m.players[0]).gold).toBe(gold0 + use.gold);
    expect(runOf(m, m.players[0]).counters.puzzlesSolved).toBe(1);
    expect(room.chestOpened).toBe(true);
  });

  it('un piso entero en Node: limpia cada sala de combate, vence al jefe y baja por la trampilla', () => {
    const m = newMatch('piso-entero');
    const rooms = Object.values(m.dungeon.rooms).sort((a, b) => a.distanceFromStart - b.distanceFromStart || a.id.localeCompare(b.id));
    let chests = 0;
    for (const room of rooms) {
      if (room.kind === 'BOSS') continue;
      enterAt(m, room.id);
      if (room.kind === 'COMBAT') {
        clearRoomWithBot(m, room);
        expect(room.cleared, `sala ${room.id}`).toBe(true);
        expect(m.world.terrain.doorsLocked).toBe(false);
      }
      if ((room.kind === 'CHEST' || room.kind === 'SECRET') && !room.chestOpened) {
        enterAt(m, room.id, ROOM_CENTER_X, ROOM_CENTER_Y + 40);
        if (matchInteract(m, m.players[0])?.kind === 'chest') chests++;
      }
    }
    const boss = m.dungeon.rooms[m.dungeon.bossRoomId];
    enterAt(m, boss.id);
    expect(m.world.boss).not.toBeNull();
    expect(m.world.terrain.doorsLocked).toBe(true);
    const xp0 = runOf(m, m.players[0]).xp + runOf(m, m.players[0]).level * 10_000;
    clearRoomWithBot(m, boss, 600_000);
    expect(boss.cleared).toBe(true);
    expect(m.world.terrain.doorsLocked).toBe(false);
    expect(runOf(m, m.players[0]).xp + runOf(m, m.players[0]).level * 10_000).toBeGreaterThan(xp0);

    enterAt(m, boss.id, TRAPDOOR.x, TRAPDOOR.y + 30);
    expect(matchInteract(m, m.players[0])?.kind).toBe('trapdoor');
    expect(runOf(m, m.players[0]).counters.kills).toBeGreaterThan(0);
    expect(runOf(m, m.players[0]).counters.chestsOpened).toBe(chests);
  });
});
