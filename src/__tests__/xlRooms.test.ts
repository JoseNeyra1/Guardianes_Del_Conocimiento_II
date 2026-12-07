import { describe, expect, it } from 'vitest';
import { coordKey, generateDungeon, type DungeonMap } from '../rules/dungeonGenerator';
import { CELL_COLS, CELL_ROWS, hasCell, roomFootprint, roomGridCells } from '../rules/roomShape';

const SEEDS = Array.from({ length: 60 }, (_, i) => `XL-TEST-${i}`);

/** Puertas de las salas normales (sin la secreta, que puede cambiar de sitio). */
function doorGraph(map: DungeonMap): string[] {
  return map.roomList
    .filter((r) => r.kind !== 'SECRET')
    .flatMap((r) =>
      Object.entries(r.doors)
        .filter(([, to]) => map.rooms[to!]?.kind !== 'SECRET')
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

  it('las salas XL no cambian las puertas ni los tipos de sala del mapa', () => {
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
