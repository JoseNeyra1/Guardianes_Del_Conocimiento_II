import { describe, expect, it } from 'vitest';
import { DIR_DELTAS, coordKey, generateDungeon, roomDoorSlots, type DungeonMap } from '../rules/dungeonGenerator';
import { CELL_COLS, CELL_ROWS, cellTileOrigin, hasCell, roomFootprint, roomGridCells } from '../rules/roomShape';
import { ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, TILE_SIZE } from '../sim/room/layout';
import { buildRoomTerrain } from '../sim/room/terrain';
import { roomEntryPoint } from '../sim/run/matchFlow';

const SEEDS = Array.from({ length: 60 }, (_, i) => `XL-TEST-${i}`);

/**
 * Puertas del árbol de las salas normales (sin la secreta, que puede cambiar de sitio, ni las
 * que v0.17.0 abre en las celdas extra de las XL: esas tienen su lado XL en `cellDoors`).
 */
function doorGraph(map: DungeonMap): string[] {
  return map.roomList
    .filter((r) => r.kind !== 'SECRET')
    .flatMap((r) =>
      Object.entries(r.doors)
        .filter(([, to]) => map.rooms[to!]?.kind !== 'SECRET')
        .filter(([, to]) => !map.rooms[to!].cellDoors?.some((d) => d.to === r.id))
        .map(([dir, to]) => `${r.kind}:${dir}->${map.rooms[to!].kind}:${map.rooms[to!].distanceFromStart}`)
    )
    .sort();
}

describe('salas XL (v0.8.5)', () => {
  it('solo salas de combate con 2+ puertas; las celdas no se pisan', () => {
    for (const seed of SEEDS) {
      for (const floor of [1, 2, 3, 4]) {
        const map = generateDungeon(seed, { floor, xlChance: 1 });
        const taken = new Map<string, string>();
        for (const r of map.roomList) {
          for (const c of roomGridCells(r)) {
            const k = coordKey(c.gx, c.gy);
            expect(taken.get(k), `${seed} F${floor} ${k}`).toBeUndefined();
            taken.set(k, r.id);
            expect(c.gx).toBeGreaterThanOrEqual(0);
            expect(c.gy).toBeGreaterThanOrEqual(0);
            expect(c.gx).toBeLessThan(map.gridWidth);
            expect(c.gy).toBeLessThan(map.gridHeight);
          }
          if (!r.xl) continue;
          expect(r.kind).toBe('COMBAT');
          expect(Object.keys(r.doors).length).toBeGreaterThanOrEqual(2);
          // Ninguna puerta da a una celda de la propia sala
          for (const dir of Object.keys(r.doors)) {
            const d = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[dir]!;
            expect(hasCell(r, d[0], d[1])).toBe(false);
          }
        }
      }
    }
  });

  it('v0.17: las celdas extra abren puertas a las salas de combate vecinas, simétricas y una por par', () => {
    let extraDoors = 0;
    for (const seed of SEEDS) {
      for (const floor of [1, 2, 3, 4]) {
        const map = generateDungeon(seed, { floor, xlChance: 1 });
        for (const r of map.roomList) {
          const slots = roomDoorSlots(r);
          // Una puerta por sala vecina
          expect(new Set(slots.map((d) => d.to)).size, `${seed} F${floor} ${r.id}`).toBe(slots.length);
          for (const d of slots) {
            expect(hasCell(r, d.dx, d.dy)).toBe(true);
            const info = DIR_DELTAS[d.dir];
            // La celda de enfrente es de la otra sala, y esa tiene la puerta de vuelta
            const gx = r.gx + d.dx + info.dx;
            const gy = r.gy + d.dy + info.dy;
            const nb = map.rooms[d.to];
            const back = roomDoorSlots(nb).find((x) => x.to === r.id);
            expect(back, `${seed} F${floor} ${r.id}->${d.to}`).toBeDefined();
            expect(back!.dir).toBe(info.opp);
            expect(nb.gx + back!.dx).toBe(gx);
            expect(nb.gy + back!.dy).toBe(gy);
          }
          for (const d of r.cellDoors ?? []) {
            extraDoors++;
            // Solo entre salas de combate (o la de inicio): jefe, tesoro, acertijos y santuario no ganan puertas
            expect(['COMBAT', 'START']).toContain(r.kind);
            expect(['COMBAT', 'START']).toContain(map.rooms[d.to].kind);
          }
        }
      }
    }
    expect(extraDoors).toBeGreaterThan(50);
  });

  it('v0.17: la puerta de una celda extra está en esa celda y se entra junto a ella', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const map = generateDungeon(seed, { floor: 2, xlChance: 1 });
      for (const r of map.roomList.filter((x) => x.xl && x.cellDoors?.length)) {
        const terrain = buildRoomTerrain(r, (id) => map.rooms[id]);
        expect(terrain.doors).toHaveLength(roomDoorSlots(r).length);
        for (const d of r.cellDoors!) {
          const o = cellTileOrigin(r, d);
          const x0 = ROOM_INNER_X + o.col * TILE_SIZE;
          const y0 = ROOM_INNER_Y + o.row * TILE_SIZE;
          const door = terrain.doors.find((t) => t.targetRoomId === d.to)!;
          expect(door.dir).toBe(d.dir);
          // La puerta está en el borde de su celda
          expect(door.x).toBeGreaterThanOrEqual(x0 - TILE_SIZE);
          expect(door.x).toBeLessThanOrEqual(x0 + ROOM_INNER_W + TILE_SIZE);
          expect(door.y).toBeGreaterThanOrEqual(y0 - TILE_SIZE);
          expect(door.y).toBeLessThanOrEqual(y0 + ROOM_INNER_H + TILE_SIZE);
          // Quien llega desde esa sala aparece dentro de la misma celda, cerca de la puerta
          const at = roomEntryPoint(r, d.dir, d.to);
          expect(at.x).toBeGreaterThan(x0);
          expect(at.x).toBeLessThan(x0 + ROOM_INNER_W);
          expect(at.y).toBeGreaterThan(y0);
          expect(at.y).toBeLessThan(y0 + ROOM_INNER_H);
          expect(Math.hypot(at.x - door.x, at.y - door.y)).toBeLessThan(160);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('las salas XL no cambian las puertas del árbol ni los tipos de sala del mapa', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const plain = generateDungeon(seed, { floor: 2, xlChance: 0 });
      const xl = generateDungeon(seed, { floor: 2, xlChance: 1 });
      expect(xl.roomList.some((r) => r.xl)).toBe(true);
      expect(doorGraph(xl)).toEqual(doorGraph(plain));
    }
  });

  it('el interior (rocas, pinchos, enemigos, arbustos) cae dentro de las celdas de la sala', () => {
    for (const seed of SEEDS) {
      const map = generateDungeon(seed, { floor: 3, xlChance: 1 });
      for (const r of map.roomList.filter((x) => x.xl)) {
        const tpl = r.combatTemplate!;
        const f = roomFootprint(r);
        const inside = (p: { col: number; row: number }) =>
          hasCell(r, Math.floor(p.col / CELL_COLS) + f.minDx, Math.floor(p.row / CELL_ROWS) + f.minDy);
        for (const p of [...tpl.obstacles, ...tpl.hazards, ...tpl.initialEnemies, ...r.bushes]) {
          expect(inside(p), `${seed} ${r.id} ${p.col},${p.row}`).toBe(true);
        }
      }
    }
  });

  it('misma semilla, mismas salas XL', () => {
    const a = generateDungeon('XL-DET', { floor: 1, xlChance: 1 });
    const b = generateDungeon('XL-DET', { floor: 1, xlChance: 1 });
    expect(a.roomList.map((r) => r.xl)).toEqual(b.roomList.map((r) => r.xl));
  });

  it('frecuencia por defecto ~1 de cada 20 salas y salen las 3 formas', () => {
    let rooms = 0;
    let xl = 0;
    const shapes = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const map = generateDungeon(`XL-FREQ-${i}`, { floor: 1 });
      rooms += map.roomList.length;
      for (const r of map.roomList) {
        if (!r.xl) continue;
        xl++;
        shapes.add(r.xl.shape === '1x2' ? '2x1' : r.xl.shape);
      }
    }
    const ratio = rooms / xl;
    expect(ratio).toBeGreaterThan(14);
    expect(ratio).toBeLessThan(28);
    expect([...shapes].sort()).toEqual(['2x1', '2x2', 'L']);
  });
});
