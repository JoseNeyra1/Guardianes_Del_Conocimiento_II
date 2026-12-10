import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { readDebug } from '../net/matchRunner';
import {
  ACTIVE_PUZZLE_KINDS,
  PUZZLE_FORMATS,
  breakStatue,
  createPuzzleInstance,
  nazcaStep,
  type PuzzleKind,
  type PuzzleRoomState
} from '../rules/puzzleRules';
import { addMatchPlayer, createMatch, enterMatchRoom, runOf, teleportPlayer, type SimMatch } from '../sim';
import { openPuzzleChest } from '../sim/room/roomUse';
import { DOOR_SPOTS, nazcaBoardLayout, nazcaCellAt, nazcaCellCenter, roomNazcaLayout, roomNodePositions } from '../sim/room/puzzleLayout';
import { PUZZLE_CHEST } from '../sim/room/puzzle';

/** v0.22.1: Altar de Sacrificio y Líneas de Nazca (solo con depuración hasta la 0.22.3). */

function inPuzzle(kind: PuzzleKind, seed: string, players = 1): { m: SimMatch; room: ReturnType<typeof roomOf>; pz: PuzzleRoomState } {
  const m = createMatch({ seed, classId: 'caballero' });
  for (let i = 0; i < players; i++) addMatchPlayer(m, `g:${i}`, 400 + i * 60, 400, 'caballero');
  const room = roomOf(m);
  room.puzzle = createPuzzleInstance(kind, `${seed}-${kind}`);
  enterMatchRoom(m, room.id);
  return { m, room, pz: room.puzzle };
}
function roomOf(m: SimMatch) {
  return Object.values(m.dungeon.rooms).find((r) => r.kind === 'PUZZLE')!;
}

describe('Altar de Sacrificio (v0.22.1)', () => {
  it('1000 semillas: con solución, de 3 a 6 estatuas, al menos una en pie y una que romper', () => {
    for (let i = 0; i < 1000; i++) {
      const st = createPuzzleInstance('ALTAR', `altar-${i}`);
      expect(PUZZLE_FORMATS.ALTAR.solvable(st)).toBe(true);
      const keep = st.expectedLit.filter(Boolean).length;
      expect(keep).toBeGreaterThanOrEqual(1);
      expect(st.distractors).toBe(st.nodes.length - keep);
      expect(st.distractors).toBeGreaterThanOrEqual(1);
    }
  });

  it('romper todas las que sobran resuelve en ÉPICO', () => {
    const st = createPuzzleInstance('ALTAR', 'altar-ok');
    const wrong = st.expectedLit.map((keep, i) => (keep ? -1 : i)).filter((i) => i >= 0);
    let last = null;
    for (const i of wrong) last = breakStatue(st, i);
    expect(last!.solvedNow).toBe(true);
    expect(st.solved).toBe(true);
    expect(st.failed).toBe(false);
    expect(st.chestTier).toBe('EPICO');
    // Ya resuelto: no se rompen más
    expect(breakStatue(st, st.expectedLit.indexOf(true)).brokeNow).toBe(false);
  });

  it('una sola oportunidad: romper una que debía quedar abre el cofre en COMÚN', () => {
    const st = createPuzzleInstance('ALTAR', 'altar-mal');
    const res = breakStatue(st, st.expectedLit.indexOf(true));
    expect(res.mistakeNow).toBe(true);
    expect(st.failed).toBe(true);
    expect(st.solved).toBe(true);
    expect(st.chestTier).toBe('COMUN');
  });

  it('en la sala: las estatuas frenan y se rompen con un golpe de arma', () => {
    const { m, room, pz } = inPuzzle('ALTAR', 'altar-sala');
    const pos = roomNodePositions(room);
    expect(m.puzzle.solids(room)).toHaveLength(1 + pz.nodes.length);
    const i = pz.expectedLit.indexOf(false);
    expect(m.puzzle.swordHit(room, pos[i].x, pos[i].y + 30, 46)).toBe(true);
    expect(pz.broken[i]).toBe(true);
    expect(m.puzzle.solids(room)).toHaveLength(pz.nodes.length);
  });

  it('el cofre del altar: más botín si aciertas, menos si fallas', () => {
    const A = BALANCE.economy.altarSacrifice;
    const open = (failed: boolean) => {
      const { m, room, pz } = inPuzzle('ALTAR', 'altar-cofre');
      pz.solved = true;
      pz.failed = failed;
      const run = runOf(m, m.players[0]);
      const before = run.resources.length;
      const use = openPuzzleChest({ world: m.world, run, dungeon: m.dungeon, floor: m.floor, puzzle: m.puzzle, partySize: 1 }, room, failed ? 'COMUN' : 'EPICO');
      if (use.kind !== 'puzzleChest') throw new Error('cofre');
      return { use, got: run.resources.length - before };
    };
    const win = open(false);
    const fail = open(true);
    expect(win.got).toBe(1 + A.winExtraResources);
    expect(fail.got).toBe(1);
    expect(win.use.gold).toBeGreaterThan(fail.use.gold);
  });
});

describe('Líneas de Nazca (v0.22.1)', () => {
  it('1000 semillas: tableros 4×4 y 5×5 con un camino válido que cubre todas las baldosas buenas', () => {
    const sizes = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const st = createPuzzleInstance('NAZCA', `nazca-${i}`);
      expect(st.kind).toBe('NAZCA');
      expect(PUZZLE_FORMATS.NAZCA.solvable(st)).toBe(true);
      const b = st.board!;
      sizes.add(b.size);
      // Hay baldosas prohibidas (distractores) y el camino dobla
      expect(st.distractors).toBeGreaterThan(0);
      expect(b.cells.filter((c) => !c.ok).length).toBe(st.distractors);
    }
    expect([...sizes].sort()).toEqual([4, 5]);
  });

  it('seguir el camino resuelve; la estela solo la traza quien pisó la S', () => {
    const st = createPuzzleInstance('NAZCA', 'nazca-ok');
    const b = st.board!;
    expect(nazcaStep(st, 'a', b.path[1]).kind).toBe('none'); // sin pisar la S no pasa nada
    expect(nazcaStep(st, 'a', b.start).kind).toBe('start');
    expect(nazcaStep(st, 'b', b.path[1]).kind).toBe('none'); // otro jugador no traza la de A
    for (let k = 1; k < b.path.length - 1; k++) expect(nazcaStep(st, 'a', b.path[k]).kind).toBe('advance');
    expect(nazcaStep(st, 'a', b.end).kind).toBe('solved');
    expect(st.mistakes).toBe(0);
    expect(st.chestTier).toBe('EPICO');
  });

  it('errores: baldosa prohibida, cruzar la estela, llegar sin pisar todas', () => {
    const st = createPuzzleInstance('NAZCA', 'nazca-errores', { nodes: 6 });
    const b = st.board!;
    const n = b.size;
    const adj = (c: number) => [c - n, c + n, c % n ? c - 1 : -1, (c + 1) % n ? c + 1 : -1].filter((x) => x >= 0 && x < n * n);
    // 1. prohibida: un vecino de la S que no es parte de la regla (si lo hay)
    const bad = adj(b.start).find((c) => !b.cells[c].ok);
    nazcaStep(st, 'a', b.start);
    if (bad !== undefined) {
      expect(nazcaStep(st, 'a', bad).kind).toBe('mistake');
      expect(st.trail).toEqual([]);
    } else st.mistakes += 1;
    // 2. cruzar la estela: avanzar dos y volver a la anterior
    nazcaStep(st, 'a', b.start);
    nazcaStep(st, 'a', b.path[1]);
    nazcaStep(st, 'a', b.path[2]);
    expect(nazcaStep(st, 'a', b.path[1]).kind).toBe('mistake');
    expect(st.mistakes).toBe(2);
    expect(st.chestTier).toBe('COMUN');
    // 3. salir del tablero o ir en diagonal borra la estela sin contar error
    nazcaStep(st, 'a', b.start);
    expect(nazcaStep(st, 'a', null).kind).toBe('cancel');
    expect(st.mistakes).toBe(2);
  });

  it('llegar a la E sin pisar todas cuenta como error', () => {
    // Se busca una semilla donde la E sea vecina de una baldosa del camino que no es la anterior
    for (let i = 0; i < 400; i++) {
      const st = createPuzzleInstance('NAZCA', `nazca-corto-${i}`);
      const b = st.board!;
      const n = b.size;
      const k = b.path.findIndex((c, idx) => idx < b.path.length - 2 && [c - n, c + n, c % n ? c - 1 : -1, (c + 1) % n ? c + 1 : -1].includes(b.end));
      if (k < 0) continue;
      nazcaStep(st, 'a', b.start);
      for (let j = 1; j <= k; j++) nazcaStep(st, 'a', b.path[j]);
      const r = nazcaStep(st, 'a', b.end);
      expect(r.kind).toBe('mistake');
      expect(st.solved).toBe(false);
      return;
    }
    throw new Error('no se halló un tablero para la prueba');
  });

  it('el tablero va al lado contrario de la puerta este/oeste y no pisa el cofre ni las puertas', () => {
    for (const size of [4, 5]) {
      for (const doors of [['E'], ['W'], ['N'], ['S']] as const) {
        const l = nazcaBoardLayout(size, doors);
        const span = size * l.tile;
        expect(l.x0).toBeGreaterThan(184);
        expect(l.x0 + span).toBeLessThan(1016);
        expect(nazcaCellAt(l, PUZZLE_CHEST.x, PUZZLE_CHEST.y)).toBeNull();
        expect(nazcaCellAt(l, DOOR_SPOTS[doors[0]].x, DOOR_SPOTS[doors[0]].y)).toBeNull();
      }
    }
  });

  it('en la sala: caminar por el camino resuelve el acertijo', () => {
    const { m, room, pz } = inPuzzle('NAZCA', 'nazca-sala');
    const l = roomNazcaLayout(room)!;
    const p = m.players[0];
    for (const cell of pz.board!.path) {
      const c = nazcaCellCenter(l, cell);
      teleportPlayer(p, c.x, c.y);
      m.puzzle.step(room, p);
    }
    expect(pz.solved).toBe(true);
    expect(pz.mistakes).toBe(0);
  });
});

describe('formatos activos y depuración (v0.22.1)', () => {
  it('Altar y Nazca no salen en las partidas normales todavía', () => {
    expect(ACTIVE_PUZZLE_KINDS).not.toContain('ALTAR');
    expect(ACTIVE_PUZZLE_KINDS).not.toContain('NAZCA');
  });

  it('la orden puzzleRoom acepta los formatos del registro', () => {
    expect(readDebug({ op: 'puzzleRoom', kind: 'NAZCA' })).toEqual({ op: 'puzzleRoom', kind: 'NAZCA' });
    expect(readDebug({ op: 'puzzleRoom' })).toEqual({ op: 'puzzleRoom' });
    expect(readDebug({ op: 'puzzleRoom', kind: 'NADA' })).toBeNull();
  });
});
