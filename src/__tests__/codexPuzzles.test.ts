import { describe, expect, it } from 'vitest';
import { CODEX_ENTITIES, ENTITY_BY_ID } from '../data/codexEntities';
import type { Direction } from '../rules/dungeonGenerator';
import {
  ALL_PUZZLE_KINDS,
  MAX_NODES,
  MIN_NODES,
  PUZZLE_FORMATS,
  createPuzzleInstance,
  validateBooleanTorches,
  toggleBooleanTorch,
  type PuzzleKind
} from '../rules/puzzleRules';
import { addMatchPlayer, createMatch, runOf } from '../sim';
import { openPuzzleChest } from '../sim/room/roomUse';
import { DOOR_SPOTS, pedestalStartSpots, puzzleNodePositions } from '../sim/room/puzzleLayout';
import { PROBLEM_PILLAR, PUZZLE_CHEST } from '../sim/room/puzzle';

/** v0.22.0: Códice modular — formatos del registro, nodos 3–6, distractores y relleno. */

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('salas de acertijo del Códice modular (v0.22.0)', () => {
  for (const kind of (['INTERRUPTORES', 'ANTORCHAS', 'PEDESTALES', 'ALTAR'] as PuzzleKind[])) {
    it(`${kind}: 1000 semillas, todas con solución y de 3 a 6 nodos`, () => {
      const def = PUZZLE_FORMATS[kind];
      const sizes = new Set<number>();
      for (let i = 0; i < 1000; i++) {
        const st = createPuzzleInstance(kind, `semilla-${kind}-${i}`);
        expect(st.kind).toBe(kind);
        expect(st.fallback).toBe(false);
        expect(st.nodes.length).toBeGreaterThanOrEqual(MIN_NODES);
        expect(st.nodes.length).toBeLessThanOrEqual(MAX_NODES);
        expect(new Set(st.nodes.map((n) => n.entityId)).size).toBe(st.nodes.length);
        expect(def.solvable(st)).toBe(true);
        sizes.add(st.nodes.length);
      }
      expect(sizes.size).toBe(MAX_NODES - MIN_NODES + 1);
    });
  }

  it('INTERRUPTORES: la secuencia esperada va por periodos y nunca empata', () => {
    for (let i = 0; i < 300; i++) {
      const st = createPuzzleInstance('INTERRUPTORES', `orden-${i}`);
      const orders = st.expectedSequence.map((idx) => ENTITY_BY_ID[st.nodes[idx].entityId].order);
      const asc = orders.every((o, k) => k === 0 || o > orders[k - 1]);
      const desc = orders.every((o, k) => k === 0 || o < orders[k - 1]);
      expect(asc || desc).toBe(true);
    }
  });

  it('ANTORCHAS: hay que encender al menos una y dejar al menos una apagada', () => {
    for (let i = 0; i < 300; i++) {
      const st = createPuzzleInstance('ANTORCHAS', `antorcha-${i}`);
      const on = st.expectedLit.filter(Boolean).length;
      expect(on).toBeGreaterThanOrEqual(1);
      expect(on).toBeLessThan(st.nodes.length);
      expect(st.distractors).toBe(st.nodes.length - on);
      // Encender las correctas y validar resuelve
      st.expectedLit.forEach((v, idx) => v && toggleBooleanTorch(st, idx));
      expect(validateBooleanTorches(st).solvedNow).toBe(true);
    }
  });

  it('PEDESTALES: siempre hay reliquias de más (distractores) y una por base', () => {
    for (let i = 0; i < 300; i++) {
      const st = createPuzzleInstance('PEDESTALES', `reliquia-${i}`);
      expect(st.pedestals.length).toBeGreaterThan(st.nodes.length);
      expect(st.distractors).toBe(st.pedestals.length - st.nodes.length);
      for (const node of st.nodes) expect(st.pedestals.filter((p) => p.conceptId === node.entityId)).toHaveLength(1);
    }
  });

  it('avisar y rellenar: con pocas fichas baja de nodos, rellena o cambia a Interruptores', () => {
    const two = CODEX_ENTITIES.filter((e) => e.id === 'chavin' || e.id === 'inca');
    // Con 2 fichas no alcanza: rellena con el resto del Códice
    const filled = createPuzzleInstance('PEDESTALES', 'poco', { pool: two, nodes: 6 });
    expect(filled.fallback).toBe(true);
    expect(PUZZLE_FORMATS[filled.kind].solvable(filled)).toBe(true);
    // Sin relleno posible, baja al formato básico de 3 (que con 2 fichas tampoco alcanza → error claro)
    expect(() => createPuzzleInstance('ANTORCHAS', 'nada', { pool: two, fill: [] })).toThrow();
    // Con 3 fichas de periodos distintos, Interruptores de 3 sin relleno
    const three = CODEX_ENTITIES.filter((e) => ['caral', 'chavin', 'inca'].includes(e.id));
    const basic = createPuzzleInstance('INTERRUPTORES', 'tres', { pool: three, fill: [], nodes: 6 });
    expect(basic.nodes).toHaveLength(3);
    expect(basic.fallback).toBe(false);
  });

  it('la misma semilla arma la misma sala (servidor y vista coinciden)', () => {
    for (const kind of ALL_PUZZLE_KINDS as PuzzleKind[]) {
      expect(createPuzzleInstance(kind, 'igual')).toEqual(createPuzzleInstance(kind, 'igual'));
    }
  });
});

describe('posiciones de los nodos (v0.22.0)', () => {
  // Las salas de acertijo son callejones: una sola puerta
  const doorSets: Direction[][] = [[], ['N'], ['S'], ['E'], ['W']];
  for (let n = MIN_NODES; n <= MAX_NODES; n++) {
    it(`${n} nodos: lejos de puertas, pilar, cofre y entre sí`, () => {
      for (const doors of doorSets) {
        const pts = puzzleNodePositions(n, doors);
        expect(pts).toHaveLength(n);
        for (let i = 0; i < n; i++) {
          for (const d of doors) expect(dist(pts[i], DOOR_SPOTS[d])).toBeGreaterThanOrEqual(105);
          expect(dist(pts[i], PROBLEM_PILLAR)).toBeGreaterThanOrEqual(95);
          expect(dist(pts[i], PUZZLE_CHEST)).toBeGreaterThanOrEqual(120);
          for (let j = 0; j < i; j++) expect(dist(pts[i], pts[j])).toBeGreaterThanOrEqual(110);
        }
        // v0.22.2: las 8 piezas caben lejos de los nodos, el cofre y entre sí (sin la fila de reserva)
        const peds = pedestalStartSpots(pts, doors, 8);
        expect(peds).toHaveLength(8);
        for (const q of peds) {
          for (const node of pts) expect(dist(q, node)).toBeGreaterThanOrEqual(70);
          expect(dist(q, PUZZLE_CHEST)).toBeGreaterThanOrEqual(100);
        }
      }
    });
  }
});

describe('cooperativo: el cofre del acertijo da el doble (v0.22.0)', () => {
  it('solo: 1 recurso; en grupo: 2 recursos y el doble de oro', () => {
    const solo = createMatch({ seed: 'cofre', classId: 'caballero' });
    addMatchPlayer(solo, 'g:0', 400, 400, 'caballero');
    const duo = createMatch({ seed: 'cofre', classId: 'caballero' });
    addMatchPlayer(duo, 'g:0', 400, 400, 'caballero');
    addMatchPlayer(duo, 'g:1', 480, 400, 'pistolero');
    const roomOf = (m: typeof solo) => Object.values(m.dungeon.rooms).find((r) => r.kind === 'PUZZLE')!;
    const ctx = (m: typeof solo) => ({
      world: m.world,
      run: runOf(m, m.players[0]),
      dungeon: m.dungeon,
      floor: m.floor,
      puzzle: m.puzzle,
      partySize: m.players.length
    });
    const r1 = runOf(solo, solo.players[0]).resources.length;
    const a = openPuzzleChest(ctx(solo), roomOf(solo), 'EPICO');
    const r2 = runOf(duo, duo.players[0]).resources.length;
    const b = openPuzzleChest(ctx(duo), roomOf(duo), 'EPICO');
    expect(runOf(solo, solo.players[0]).resources.length - r1).toBe(1);
    expect(runOf(duo, duo.players[0]).resources.length - r2).toBe(2);
    if (a.kind !== 'puzzleChest' || b.kind !== 'puzzleChest') throw new Error('cofre');
    expect(b.gold).toBe(a.gold * 2);
    expect(b.resources).toBe(2);
  });
});
