import { describe, expect, it, vi } from 'vitest';
import { ROOM_HANDLERS, LOCAL_PLAYER, roomHasPendingReward, type RoomCtx } from '../scenes/rooms';
import { generateDungeon, type DungeonRoom, type RoomKind } from '../rules/dungeonGenerator';
import { createRunState } from '../rules/runState';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../game/roomGeometry';
import { PuzzleSim, createPlayer, createWorld, useRoom, type RoomUse } from '../sim';

vi.mock('../game/soundFx', () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock('../ui/codexModal', () => ({ toggleCodex: () => {} }));

const ALL_KINDS: RoomKind[] = ['START', 'COMBAT', 'CHEST', 'PUZZLE', 'SANCTUARY', 'SECRET', 'BOSS'];

/**
 * ctx falso: sin Phaser, el jugador está donde diga `pos`, en la sala `room`.
 * v0.12.0: [E] lo resuelve la simulación (`useRoom`), como en el juego.
 */
function fakeCtx(pos: { x: number; y: number }, room: DungeonRoom) {
  const dungeon = generateDungeon('ROOM-REGISTRY', { floor: 1 });
  const run = createRunState();
  const calls = { chests: [] as string[], uses: [] as RoomUse[], toasts: [] as string[] };
  const world = createWorld({ seed: 'ROOM-REGISTRY' });
  const player = createPlayer(world, LOCAL_PLAYER, pos.x, pos.y);
  const puzzle = new PuzzleSim(() => world);
  const ctx = {
    scene: { children: { getByName: () => null } },
    dungeon,
    floor: 1,
    run,
    playerPos: () => pos,
    addDecor: () => {},
    doorTo: () => undefined,
    showToast: (m: string) => calls.toasts.push(m),
    setDoorsLocked: () => {},
    spawnPixelSparks: () => {},
    spawnDecorativeCornerPots: () => {},
    spawnInteriorProps: () => {},
    refreshStats: () => {},
    syncHud: () => {},
    interact: () => {
      const use = useRoom({ world, run, dungeon, floor: 1, puzzle }, room, player);
      if (use) calls.uses.push(use);
      return use;
    },
    showChestLoot: (use: { chest: string }) => calls.chests.push(use.chest),
    clearHintFor: () => {},
    takeFloorOneGuide: () => false,
    later: () => {}
  } as unknown as RoomCtx;
  return { ctx, calls, dungeon, run };
}

function roomOf(kind: RoomKind): DungeonRoom {
  return { id: 'r', kind, chestRewardTier: 'COMUN', doors: {} } as unknown as DungeonRoom;
}

const CENTER = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y };
const FAR = { x: ROOM_CENTER_X + 300, y: ROOM_CENTER_Y };

describe('registro de salas (v0.8.2–0.8.3)', () => {
  it('cubre todos los RoomKind', () => {
    expect(Object.keys(ROOM_HANDLERS).sort()).toEqual([...ALL_KINDS].sort());
  });

  it('cada sala real del generador tiene título', () => {
    const { ctx, dungeon } = fakeCtx(CENTER, roomOf('START'));
    for (const room of dungeon.roomList) {
      const h = ROOM_HANDLERS[room.kind].header(room, ctx);
      expect(h.title.length).toBeGreaterThan(0);
    }
  });

  it.each([
    ['CHEST', 'treasure'],
    ['SECRET', 'secret']
  ] as const)('%s abre el cofre solo una vez y solo de cerca', (kind, chestKind) => {
    const room = roomOf(kind);
    const far = fakeCtx(FAR, room);
    ROOM_HANDLERS[kind].onInteract!(room, far.ctx, LOCAL_PLAYER);
    expect(room.chestOpened).toBeFalsy();

    const near = fakeCtx(CENTER, room);
    ROOM_HANDLERS[kind].onInteract!(room, near.ctx, LOCAL_PLAYER);
    ROOM_HANDLERS[kind].onInteract!(room, near.ctx, LOCAL_PLAYER);
    expect(room.chestOpened).toBe(true);
    expect(near.calls.chests).toEqual([chestKind]);
  });

  it('solo COMBAT y BOSS sin limpiar cuentan como combate (sin regenerar maná)', () => {
    for (const kind of ALL_KINDS) {
      const room = roomOf(kind);
      const expected = kind === 'COMBAT' || kind === 'BOSS';
      expect(Boolean(ROOM_HANDLERS[kind].isCombat?.(room)), kind).toBe(expected);
      room.cleared = true;
      expect(Boolean(ROOM_HANDLERS[kind].isCombat?.(room)), `${kind} limpia`).toBe(false);
    }
  });

  it('recompensa pendiente: santuario sin usar, cofre de combate cerrado, cofre normal cerrado', () => {
    const sanct = roomOf('SANCTUARY');
    expect(roomHasPendingReward(sanct)).toBe(true);
    sanct.sanctuaryUsed = true;
    expect(roomHasPendingReward(sanct)).toBe(false);

    const combat = roomOf('COMBAT');
    combat.rewardChest = { opened: false } as DungeonRoom['rewardChest'];
    expect(roomHasPendingReward(combat)).toBe(true);
    combat.rewardChest!.opened = true;
    expect(roomHasPendingReward(combat)).toBe(false);

    const chest = roomOf('CHEST');
    expect(roomHasPendingReward(chest)).toBe(true);
    chest.chestOpened = true;
    expect(roomHasPendingReward(chest)).toBe(false);
  });

  it('el santuario bendice una sola vez', () => {
    const room = roomOf('SANCTUARY');
    const { ctx, calls, run } = fakeCtx(CENTER, room);
    const before = run.blessings.damage;
    run.hp = 10;
    ROOM_HANDLERS.SANCTUARY.onInteract!(room, ctx, LOCAL_PLAYER);
    ROOM_HANDLERS.SANCTUARY.onInteract!(room, ctx, LOCAL_PLAYER);
    expect(room.sanctuaryUsed).toBe(true);
    expect(run.blessings.damage).toBe(before + 4);
    expect(calls.uses.map((u) => u.kind)).toEqual(['shrine']);
    expect(run.hp).toBe(55);
  });
});
