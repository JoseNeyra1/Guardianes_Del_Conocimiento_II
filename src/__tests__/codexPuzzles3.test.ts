import { describe, expect, it } from 'vitest';
import { ENTITY_BY_ID, entityDimension } from '../data/codexEntities';
import {
  ACTIVE_PUZZLE_KINDS,
  PUZZLE_FORMATS,
  createPuzzleInstance,
  insertTablet,
  placePieceOnAltar,
  validateBalanzas,
  wallSentence,
  type PuzzleRoomState
} from '../rules/puzzleRules';
import { parseWallTemplate } from '../rules/puzzles/muro';
import { addMatchPlayer, createMatch, enterMatchRoom, teleportPlayer, type SimMatch } from '../sim';
import { PROBLEM_PILLAR } from '../sim/room/puzzle';
import { roomNodePositions } from '../sim/room/puzzleLayout';

/** v0.22.2: Balanzas (N:1) y Muro del Cronista (solo con depuración hasta la 0.22.3). */

function inPuzzle(kind: 'BALANZAS' | 'MURO', seed: string) {
  const m: SimMatch = createMatch({ seed, classId: 'caballero' });
  addMatchPlayer(m, 'g:0', 400, 400, 'caballero');
  const room = Object.values(m.dungeon.rooms).find((r) => r.kind === 'PUZZLE')!;
  room.puzzle = createPuzzleInstance(kind, `${seed}-${kind}`);
  enterMatchRoom(m, room.id);
  return { m, room, pz: room.puzzle as PuzzleRoomState, p: m.players[0] };
}

describe('Balanzas (v0.22.2)', () => {
  it('1000 semillas: 2 o 3 altares, 4 a 6 piezas, cada altar con al menos una', () => {
    const altars = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const st = createPuzzleInstance('BALANZAS', `bal-${i}`);
      expect(PUZZLE_FORMATS.BALANZAS.solvable(st)).toBe(true);
      expect(st.pedestals.length).toBeGreaterThanOrEqual(4);
      expect(st.pedestals.length).toBeLessThanOrEqual(6);
      altars.add(st.nodes.length);
      // La pieza va al altar de su categoría (o a ninguno)
      for (const p of st.pedestals) {
        const bin = st.binOf[p.id];
        if (bin === null) continue;
        const e = ENTITY_BY_ID[p.conceptId];
        const value = st.nodes[bin].entityId.slice(4);
        expect(['region', 'zona', 'era'].some((d) => entityDimension(e, d as 'region') === value)).toBe(true);
      }
      expect(st.pedestals.filter((p) => st.binOf[p.id] === null).length).toBe(st.distractors);
    }
    expect([...altars].sort()).toEqual([2, 3]);
  });

  it('validar: bien puesto resuelve; mal puesto suma un error; sin nada no cuenta', () => {
    const st = createPuzzleInstance('BALANZAS', 'bal-valida');
    expect(validateBalanzas(st).mistakeNow).toBe(false);
    expect(st.mistakes).toBe(0);
    const wrong = st.pedestals.find((p) => st.binOf[p.id] !== null)!;
    placePieceOnAltar(st, wrong.id, (st.binOf[wrong.id]! + 1) % st.nodes.length);
    expect(validateBalanzas(st).mistakeNow).toBe(true);
    for (const p of st.pedestals) placePieceOnAltar(st, p.id, st.binOf[p.id]);
    expect(validateBalanzas(st).solvedNow).toBe(true);
    expect(st.chestTier).toBe('RARO');
  });

  it('en la sala: varias reliquias en un mismo altar y validar en el cofre', () => {
    const { m, room, pz, p } = inPuzzle('BALANZAS', 'bal-sala');
    const nodes = roomNodePositions(room);
    for (const st of pz.pedestals) {
      const sp = m.puzzle.pedestals.find((q) => q.id === st.id)!;
      teleportPlayer(p, sp.x, sp.y + 40);
      m.puzzle.interact(room, p, -Math.PI / 2);
      expect(m.puzzle.carriedBy(p.id)).toBe(sp);
      const bin = pz.binOf[st.id];
      if (bin === null) {
        teleportPlayer(p, 600, 560);
        m.puzzle.interact(room, p, Math.PI / 2);
      } else {
        teleportPlayer(p, nodes[bin].x, nodes[bin].y + 50);
        m.puzzle.interact(room, p, -Math.PI / 2);
        expect(st.placedOnNode).toBe(bin);
      }
      expect(m.puzzle.carriedBy(p.id)).toBeNull();
    }
    teleportPlayer(p, 600, 470);
    m.puzzle.interact(room, p, -Math.PI / 2);
    expect(pz.solved).toBe(true);
    expect(pz.mistakes).toBe(0);
  });
});

describe('Muro del Cronista (v0.22.2)', () => {
  it('los huecos se marcan con llaves en el texto', () => {
    expect(parseWallTemplate('Los {Paracas} tejieron el {Manto Ritual}.')).toEqual({
      parts: ['Los ', ' tejieron el ', '.'],
      gaps: ['Paracas', 'Manto Ritual']
    });
    expect(parseWallTemplate('sin cerrar {hueco')).toBeNull();
    expect(parseWallTemplate('vacío {}')).toBeNull();
  });

  it('1000 semillas: 3 a 5 huecos, tablillas de más y todas distintas', () => {
    const gaps = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const st = createPuzzleInstance('MURO', `muro-${i}`);
      expect(PUZZLE_FORMATS.MURO.solvable(st)).toBe(true);
      gaps.add(st.wall!.answers.length);
      expect(st.pedestals.length).toBe(st.wall!.answers.length + st.distractors);
      expect(wallSentence(st)).toContain('[ ___ ]');
    }
    expect([...gaps].sort()).toEqual([3, 4, 5]);
  });

  it('encajar en orden llena la frase; una equivocada cuenta como error', () => {
    const st = createPuzzleInstance('MURO', 'muro-orden');
    const w = st.wall!;
    const bad = st.pedestals.find((p) => p.id !== w.answers[0])!;
    const r = insertTablet(st, bad.id);
    expect(r.mistakeNow).toBe(true);
    expect(w.filled).toBe(0);
    for (const id of w.answers) expect(insertTablet(st, id).accepted).toBe(true);
    expect(st.solved).toBe(true);
    expect(wallSentence(st)).not.toContain('[ ___ ]');
    expect(st.chestTier).toBe('RARO');
  });

  it('en la sala: llevar las tablillas al pilar en orden resuelve', () => {
    const { m, room, pz, p } = inPuzzle('MURO', 'muro-sala');
    for (const id of pz.wall!.answers) {
      const sp = m.puzzle.pedestals.find((q) => q.id === id)!;
      teleportPlayer(p, sp.x, sp.y + 40);
      m.puzzle.interact(room, p, -Math.PI / 2);
      expect(m.puzzle.carriedBy(p.id)).toBe(sp);
      teleportPlayer(p, PROBLEM_PILLAR.x, PROBLEM_PILLAR.y + 60);
      m.puzzle.interact(room, p, -Math.PI / 2);
      expect(m.puzzle.carriedBy(p.id)).toBeNull();
    }
    expect(pz.solved).toBe(true);
    expect(pz.mistakes).toBe(0);
    // Las encajadas ya no están en el suelo
    expect(m.puzzle.pedestals.length).toBe(pz.distractors);
  });
});

it('Balanzas y Muro no salen en las partidas normales todavía', () => {
  expect(ACTIVE_PUZZLE_KINDS).not.toContain('BALANZAS');
  expect(ACTIVE_PUZZLE_KINDS).not.toContain('MURO');
});

it('junto al cofre, [E] agarra la pieza si está más cerca que el cofre (no valida por error)', () => {
  const { m, room, pz, p } = inPuzzle('BALANZAS', 'bal-cofre');
  const sp = m.puzzle.pedestals[0];
  // Se pone la pieza al lado del cofre y el jugador entre ambos, pegado a la pieza
  sp.x = 600 + 80;
  sp.y = 420;
  teleportPlayer(p, 600 + 60, 420);
  m.puzzle.interact(room, p, 0);
  expect(m.puzzle.carriedBy(p.id)).toBe(sp);
  expect(pz.mistakes).toBe(0);
});
