import { describe, expect, it, vi } from 'vitest';
import { ROOM_KIND_STYLE } from '../data/roomKindStyle';
import type { DungeonRoom, RoomKind } from '../rules/dungeonGenerator';
import { ROOM_HANDLERS } from '../scenes/rooms';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  SIM_ROOMS,
  addMatchPlayer,
  createMatch,
  currentRoom,
  enterMatchRoom,
  matchInCombat,
  matchInteract,
  roomLayout,
  runOf
} from '../sim';


vi.mock('../game/soundFx', () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock('../ui/codexModal', () => ({ toggleCodex: () => {} }));

/**
 * v0.14.2: la simulación decide cada tipo de sala por su registro (`SIM_ROOMS`), no con
 * `room.kind === ...` sueltos. Estos tests fijan que el registro esté completo y que dé lo mismo
 * que las reglas de antes.
 */

const ALL_KINDS: RoomKind[] = ['START', 'COMBAT', 'CHEST', 'PUZZLE', 'SANCTUARY', 'SECRET', 'BOSS'];

function makeRoom(kind: RoomKind, over: Partial<DungeonRoom> = {}): DungeonRoom {
  return {
    id: `r-${kind}`,
    gx: 4,
    gy: 4,
    kind,
    minimapIcon: 'NONE' as DungeonRoom['minimapIcon'],
    distanceFromStart: 1,
    doors: {},
    visited: true,
    discovered: true,
    cleared: false,
    chestOpened: false,
    chestRewardTier: 'COMUN',
    sanctuaryUsed: false,
    secretHidden: false,
    bushes: [],
    ...over
  };
}

describe('registro de salas de la simulación (v0.14.2)', () => {
  it('cada tipo de sala tiene su lógica, su vista y su estilo', () => {
    for (const kind of ALL_KINDS) {
      expect(SIM_ROOMS[kind], kind).toBeDefined();
      expect(typeof SIM_ROOMS[kind].enter, kind).toBe('function');
      expect(ROOM_HANDLERS[kind], kind).toBeDefined();
      expect(ROOM_KIND_STYLE[kind], kind).toBeDefined();
    }
    expect(Object.keys(SIM_ROOMS).sort()).toEqual([...ALL_KINDS].sort());
  });

  it('"hay combate" es lo de antes: combate o jefe sin limpiar', () => {
    for (const kind of ALL_KINDS) {
      for (const cleared of [false, true]) {
        const before = (kind === 'COMBAT' || kind === 'BOSS') && !cleared;
        expect(SIM_ROOMS[kind].inCombat(makeRoom(kind, { cleared })), `${kind} cleared=${cleared}`).toBe(before);
      }
    }
  });

  it('las rocas y pinchos salen de donde salían', () => {
    const layout = { id: 'x', name: 'x', description: 'x', torches: [], obstacles: [{ col: 1, row: 1 }], hazards: [{ col: 2, row: 2 }] } as unknown as NonNullable<DungeonRoom['bossArena']> & NonNullable<DungeonRoom['specialInterior']>;
    const tpl = { ...layout, initialEnemies: [] } as unknown as DungeonRoom['combatTemplate'];
    expect(roomLayout(makeRoom('COMBAT', { combatTemplate: tpl }))).toEqual({ obstacles: layout.obstacles, hazards: layout.hazards });
    expect(roomLayout(makeRoom('COMBAT'))).toBeNull();
    expect(roomLayout(makeRoom('BOSS', { bossArena: layout }))).toBe(layout);
    for (const kind of ['CHEST', 'SECRET', 'SANCTUARY'] as const) {
      expect(roomLayout(makeRoom(kind, { specialInterior: layout }))).toBe(layout);
    }
    expect(roomLayout(makeRoom('START', { specialInterior: layout }))).toBeNull();
    expect(roomLayout(makeRoom('PUZZLE', { specialInterior: layout }))).toBeNull();
  });

  it('entrar a cada sala del piso: puertas cerradas solo con combate, y la secreta deja de estar oculta', () => {
    const m = createMatch({ seed: 'registro', classId: 'caballero' });
    addMatchPlayer(m, 'g:a', ROOM_CENTER_X, ROOM_CENTER_Y);
    const seen = new Set<RoomKind>();
    for (const room of Object.values(m.dungeon.rooms)) {
      enterMatchRoom(m, room.id);
      expect(currentRoom(m)).toBe(room);
      seen.add(room.kind);
      expect(m.world.terrain.doorsLocked, room.kind).toBe(matchInCombat(m));
      if (room.kind === 'SECRET') expect(room.secretHidden).toBe(false);
      if (room.kind === 'BOSS') expect(m.world.boss).not.toBeNull();
      if (room.kind === 'COMBAT' && room.combatTemplate?.initialEnemies.length) expect(m.world.enemies.length).toBeGreaterThan(0);
    }
    expect(seen.has('START')).toBe(true);
    expect(seen.has('BOSS')).toBe(true);
  });

  it('[E] en el tesoro abre el cofre una vez y avisa con roomUsed', () => {
    const m = createMatch({ seed: 'registro', classId: 'caballero' });
    const p = addMatchPlayer(m, 'g:a', ROOM_CENTER_X, ROOM_CENTER_Y);
    const room = Object.values(m.dungeon.rooms).find((r) => r.kind === 'CHEST');
    if (!room) return;
    enterMatchRoom(m, room.id);
    const gold = runOf(m, p).gold;
    const use = matchInteract(m, p);
    expect(use?.kind).toBe('chest');
    expect(room.chestOpened).toBe(true);
    expect(runOf(m, p).gold).toBeGreaterThanOrEqual(gold);
    expect(m.world.events.some((e) => e.type === 'roomUsed')).toBe(true);
    expect(matchInteract(m, p)).toBeNull();
  });
});
