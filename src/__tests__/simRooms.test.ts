import { describe, expect, it } from 'vitest';
import type { BushRuntimeState, DungeonRoom, RoomKind } from '../rules/dungeonGenerator';
import { createPuzzleInstance } from '../rules/puzzleRules';
import { roomNodePositions } from '../sim/room/puzzleLayout';
import {
  DOOR_SIZE,
  GRID_COLS,
  GRID_ROWS,
  PROBLEM_PILLAR,
  PROBLEM_PILLAR_RECT,
  PuzzleSim,
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  TRAPDOOR,
  ATRIL,
  addTerrainLayout,
  ROCK_E,
  ROCK_N,
  ROCK_S,
  ROCK_W,
  rockBodyInTile,
  rockTiles,
  applyTerrain,
  buildRoomTerrain,
  createPlayer,
  createWorld,
  doorReached,
  revealSecretDoor,
  roomInteractionAt,
  secretWallNear,
  setBushes,
  setDoorsLocked,
  stepCombatRoom,
  stepHazards,
  teleportPlayer,
  tileToWorld,
  type SimEvent,
  type SimWorld
} from '../sim';

/** v0.11.4: terreno, salas y acertijos corren en la simulación (Node, sin Phaser). */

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

const KINDS: Record<string, { kind: RoomKind; secretHidden: boolean }> = {
  'r-a': { kind: 'COMBAT', secretHidden: false },
  'r-s': { kind: 'SECRET', secretHidden: true }
};

function worldWith(room: DungeonRoom): SimWorld {
  const w = createWorld({ seed: 'salas' });
  applyTerrain(w, buildRoomTerrain(room, (id) => KINDS[id]));
  return w;
}

const ofType = <T extends SimEvent['type']>(w: SimWorld, t: T) => w.events.filter((e) => e.type === t) as Extract<SimEvent, { type: T }>[];

describe('terreno de la sala (v0.11.4)', () => {
  it('una sala de una celda: muros alrededor menos las puertas', () => {
    const room = makeRoom('COMBAT', { doors: { N: 'r-a', E: 'r-s' } });
    const w = worldWith(room);
    expect(w.terrain.doors).toHaveLength(2);
    expect(w.terrain.walls).toHaveLength(2 * (GRID_COLS + 2) + 2 * GRID_ROWS - 2);
    // Abierta: la puerta normal no frena; el muro agrietado de la secreta sí
    expect(w.room.solids).toHaveLength(w.terrain.walls.length + 1);
  });

  it('cerrar las puertas las vuelve sólidas y no se puede cruzar', () => {
    const room = makeRoom('COMBAT', { doors: { N: 'r-a' } });
    const w = worldWith(room);
    const door = w.terrain.doors[0];
    expect(doorReached(w, door.x, door.y)).toBe(door);
    setDoorsLocked(w, true);
    expect(doorReached(w, door.x, door.y)).toBeNull();
    expect(w.room.solids).toContainEqual({ x: door.x - DOOR_SIZE / 2, y: door.y - DOOR_SIZE / 2, w: DOOR_SIZE, h: DOOR_SIZE });
    setDoorsLocked(w, false);
    expect(w.room.solids).toHaveLength(w.terrain.walls.length);
  });

  it('el muro agrietado se ve con [E] y se derriba con una bomba', () => {
    const room = makeRoom('COMBAT', { doors: { W: 'r-s' } });
    const w = worldWith(room);
    const wall = w.terrain.doors[0];
    expect(wall.hiddenSecret).toBe(true);
    expect(doorReached(w, wall.x, wall.y)).toBeNull();
    expect(secretWallNear(w, wall.x + 50, wall.y)).toBe(wall);
    expect(revealSecretDoor(w, wall)).toBe(true);
    expect(doorReached(w, wall.x, wall.y)).toBe(wall);
    expect(w.room.solids).toHaveLength(w.terrain.walls.length);
  });

  it('las rocas frenan y los pinchos hacen daño salvo en dash', () => {
    const room = makeRoom('COMBAT');
    const w = worldWith(room);
    addTerrainLayout(w.terrain, { obstacles: [{ col: 2, row: 2 }], hazards: [{ col: 6, row: 3 }] });
    applyTerrain(w, w.terrain);
    expect(w.room.solids).toHaveLength(w.terrain.walls.length + 1);
    const spike = tileToWorld(6, 3);
    const p = createPlayer(w, 'local', spike.x, spike.y);
    p.state.dashActiveMs = 100;
    stepHazards(w, p);
    expect(ofType(w, 'hazardTouched')).toHaveLength(0);
    p.state.dashActiveMs = 0;
    stepHazards(w, p);
    expect(ofType(w, 'hazardTouched')).toEqual([{ type: 'hazardTouched', playerId: 'local', damage: 10 }]);
  });

  it('rocas juntas (v0.15.1): cada una sabe sus vecinas y no queda hueco entre ellas', () => {
    // Una L: (3,3) con vecina abajo (3,4), y (3,4) con vecina a la derecha (4,4)
    const tiles = rockTiles([{ col: 3, row: 3 }, { col: 3, row: 4 }, { col: 4, row: 4 }, { col: 8, row: 1 }]);
    expect(tiles.map((t) => t.mask)).toEqual([ROCK_S, ROCK_N | ROCK_E, ROCK_W, 0]);
    // Suelta: igual que antes. Con vecinas: llega al borde de la baldosa de ese lado.
    expect(rockBodyInTile(0)).toEqual({ offX: 2, offY: 4, w: 60, h: 52 });
    expect(rockBodyInTile(ROCK_S)).toEqual({ offX: 2, offY: 4, w: 60, h: 60 });
    expect(rockBodyInTile(ROCK_N | ROCK_E)).toEqual({ offX: 2, offY: 0, w: 62, h: 56 });

    const w = worldWith(makeRoom('COMBAT'));
    addTerrainLayout(w.terrain, { obstacles: [{ col: 3, row: 3 }, { col: 3, row: 4 }, { col: 4, row: 4 }], hazards: [] });
    const [top, mid, right] = w.terrain.rocks;
    expect(top.y + top.h).toBe(mid.y); // vertical: pegadas
    expect(mid.x + mid.w).toBe(right.x); // horizontal: pegadas
  });
});

describe('lógica de las salas (v0.11.4)', () => {
  it('la sala de combate se limpia cuando no queda amenaza', () => {
    const room = makeRoom('COMBAT', { doors: { N: 'r-a' } });
    const w = worldWith(room);
    setDoorsLocked(w, true);
    const bush: BushRuntimeState = { id: 'b1', col: 3, row: 3, maxSpawns: 1, spawnedCount: 0, depleted: false, intervalMs: 1000, elapsedMs: 0, spawnKind: 'rata' as BushRuntimeState['spawnKind'] };
    setBushes(w, [bush], false);
    expect(stepCombatRoom(w, room)).toBe(false);
    bush.depleted = true;
    expect(stepCombatRoom(w, room)).toBe(true);
    expect(room.cleared).toBe(true);
    expect(w.terrain.doorsLocked).toBe(false);
    expect(ofType(w, 'roomCleared')).toHaveLength(1);
    expect(stepCombatRoom(w, room)).toBe(false);
  });

  it('qué alcanza [E] en cada tipo de sala', () => {
    expect(roomInteractionAt(makeRoom('START'), ATRIL.x, ATRIL.y + 40)).toBe('atril');
    expect(roomInteractionAt(makeRoom('START'), ATRIL.x + 200, ATRIL.y)).toBeNull();
    expect(roomInteractionAt(makeRoom('CHEST'), ROOM_CENTER_X, ROOM_CENTER_Y)).toBe('freeChest');
    expect(roomInteractionAt(makeRoom('CHEST', { chestOpened: true }), ROOM_CENTER_X, ROOM_CENTER_Y)).toBeNull();
    expect(roomInteractionAt(makeRoom('SANCTUARY', { sanctuaryUsed: true }), ROOM_CENTER_X, ROOM_CENTER_Y)).toBeNull();
    expect(roomInteractionAt(makeRoom('BOSS'), TRAPDOOR.x, TRAPDOOR.y)).toBeNull();
    expect(roomInteractionAt(makeRoom('BOSS', { cleared: true }), TRAPDOOR.x, TRAPDOOR.y)).toBe('trapdoor');
    const combat = makeRoom('COMBAT', { cleared: true, rewardChest: { opened: false } });
    expect(roomInteractionAt(combat, ROOM_CENTER_X, ROOM_CENTER_Y)).toBe('rewardChest');
  });
});

function puzzleSetup(kind: 'INTERRUPTORES' | 'ANTORCHAS' | 'PEDESTALES') {
  const room = makeRoom('PUZZLE', { doors: { S: 'r-x' }, puzzle: createPuzzleInstance(kind, `prueba-${kind}`, { nodes: 4 }) });
  const w = worldWith(room);
  const sim = new PuzzleSim(() => w);
  sim.build(room);
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 150);
  return { room, w, sim, p, puzzle: room.puzzle! };
}

describe('acertijos en la simulación (v0.11.4)', () => {
  it('el pilar del problema frena y se lee con [E]', () => {
    const { room, sim, p } = puzzleSetup('INTERRUPTORES');
    expect(sim.solids(room)).toEqual([PROBLEM_PILLAR_RECT]);
    teleportPlayer(p, PROBLEM_PILLAR.x, PROBLEM_PILLAR.y + 50);
    expect(sim.interact(room, p)).toEqual({ kind: 'note' });
  });

  it('INTERRUPTORES: pisar los botones en orden resuelve y abre el cofre', () => {
    const { room, w, sim, p, puzzle } = puzzleSetup('INTERRUPTORES');
    for (const idx of puzzle.expectedSequence) {
      const pos = roomNodePositions(room)[idx];
      teleportPlayer(p, pos.x, pos.y);
      for (let i = 0; i < 40; i++) {
        sim.tick(16);
        sim.step(room, p);
      }
    }
    expect(puzzle.solved).toBe(true);
    expect(puzzle.mistakes).toBe(0);
    expect(ofType(w, 'roomFx').some((e) => e.fx.k === 'sfx' && e.fx.name === 'puzzleSolved')).toBe(true);
    teleportPlayer(p, ROOM_CENTER_X, ROOM_CENTER_Y + 60);
    expect(sim.interact(room, p)).toEqual({ kind: 'chest', tier: 'EPICO' });
    expect(room.chestOpened).toBe(true);
  });

  it('ANTORCHAS: las antorchas se prenden con la espada', () => {
    const { room, sim, puzzle } = puzzleSetup('ANTORCHAS');
    const before = puzzle.lit[0];
    const v = sim.version;
    const pos = roomNodePositions(room)[0];
    expect(sim.swordHit(room, pos.x, pos.y, 46)).toBe(true);
    expect(puzzle.lit[0]).toBe(!before);
    expect(sim.version).toBeGreaterThan(v);
  });

  it('PEDESTALES: agarrar, llevar y encajar un pedestal', () => {
    const { room, sim, p, puzzle } = puzzleSetup('PEDESTALES');
    expect(sim.solids(room)).toHaveLength(1 + sim.pedestals.length);
    const ped = sim.pedestals[0];
    teleportPlayer(p, ped.x, ped.y + 40);
    sim.interact(room, p);
    expect(sim.carriedBy(p.id)).toBe(ped);
    expect(sim.solids(room)).toHaveLength(sim.pedestals.length);

    const slot = 2;
    const base = roomNodePositions(room)[slot];
    teleportPlayer(p, base.x + 30, base.y + 30);
    sim.step(room, p, 16);
    expect(ped.x).toBe(p.body.x);
    sim.interact(room, p);
    expect(sim.carriedBy(p.id)).toBeNull();
    expect({ x: ped.x, y: ped.y }).toEqual(base);
    expect(puzzle.pedestals.find((q) => q.id === ped.id)!.placedOnNode).toBe(slot);
    // El jugador quedó apartado del pedestal
    expect(Math.hypot(p.body.x - ped.x, p.body.y - ped.y)).toBeGreaterThanOrEqual(37.9);
  });

  it('PEDESTALES: soltar en el suelo deja el pedestal en un sitio libre dentro de la sala', () => {
    const { room, sim, p, puzzle } = puzzleSetup('PEDESTALES');
    const ped = sim.pedestals[1];
    teleportPlayer(p, ped.x, ped.y + 40);
    sim.interact(room, p);
    teleportPlayer(p, ROOM_CENTER_X + 150, ROOM_CENTER_Y);
    expect(sim.findNearestNode(room, p.body.x, p.body.y, 84)).toBeNull();
    sim.interact(room, p, 0);
    const st = puzzle.pedestals.find((q) => q.id === ped.id)!;
    expect(st.placedOnNode).toBeNull();
    expect({ x: st.floorX, y: st.floorY }).toEqual({ x: ped.x, y: ped.y });
    for (const o of sim.pedestals) if (o !== ped) expect(Math.hypot(o.x - ped.x, o.y - ped.y)).toBeGreaterThanOrEqual(44);
  });
});
