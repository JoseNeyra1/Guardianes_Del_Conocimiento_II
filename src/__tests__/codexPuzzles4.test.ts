import { describe, expect, it } from 'vitest';
import { CODEX_ENTITIES } from '../data/codexEntities';
import {
  ACTIVE_PUZZLE_KINDS,
  ALL_PUZZLE_KINDS,
  PUZZLE_FORMATS,
  checkBeam,
  createPuzzleInstance,
  rotateMirror,
  traceBeam,
  turnRing,
  validateBeam,
  validateIntihuatana,
  type PuzzleKind,
  type PuzzleRoomState
} from '../rules/puzzleRules';
import { generateDungeon } from '../rules/dungeonGenerator';
import { addMatchPlayer, createMatch, enterMatchRoom, teleportPlayer, type SimMatch } from '../sim';
import { PUZZLE_CHEST } from '../sim/room/puzzle';
import { intiLeverPositions, nazcaCellCenter, roomBeamLayout } from '../sim/room/puzzleLayout';

/** v0.22.3: Haces de luz, Ruedas del Intihuatana y los 9 formatos en las partidas normales. */

function inPuzzle(kind: 'HACES' | 'INTIHUATANA', seed: string) {
  const m: SimMatch = createMatch({ seed, classId: 'caballero' });
  addMatchPlayer(m, 'g:0', 400, 400, 'caballero');
  const room = Object.values(m.dungeon.rooms).find((r) => r.kind === 'PUZZLE')!;
  room.puzzle = createPuzzleInstance(kind, `${seed}-${kind}`);
  enterMatchRoom(m, room.id);
  return { m, room, pz: room.puzzle as PuzzleRoomState, p: m.players[0] };
}

/** Gira los espejos del camino hasta dejarlos como en la solución. */
const wrongMirrors = (pz: PuzzleRoomState) =>
  pz.beam!.cells.map((c, i) => i).filter((i) => pz.beam!.solution[i] !== null && pz.beam!.cells[i].mirror !== pz.beam!.solution[i]);

describe('Haces de luz (v0.22.3)', () => {
  it('1000 semillas: tablero 5×5 o 6×6 con solución, que no empieza resuelto', () => {
    const sizes = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const st = createPuzzleInstance('HACES', `haz-${i}`);
      expect(st.kind).toBe('HACES');
      expect(st.fallback).toBe(false);
      expect(PUZZLE_FORMATS.HACES.solvable(st)).toBe(true);
      const b = st.beam!;
      sizes.add(b.size);
      expect(checkBeam(b).ok).toBe(false);
      expect(b.cells.filter((c) => c.t === 'prism' && c.ok).length).toBeGreaterThanOrEqual(2);
      expect(b.cells.filter((c) => c.t === 'prism' && !c.ok).length).toBeGreaterThanOrEqual(1);
      expect(b.cells.filter((c) => c.t === 'block').length).toBeGreaterThanOrEqual(1);
      expect(b.solution.filter((m) => m !== null).length).toBeGreaterThanOrEqual(2);
      expect(wrongMirrors(st).length).toBeGreaterThan(0);
    }
    expect([...sizes].sort()).toEqual([5, 6]);
  });

  it('un espejo gira 90° y el haz cambia; validar mal suma un error, bien lo resuelve', () => {
    const st = createPuzzleInstance('HACES', 'haz-reglas');
    const [first] = wrongMirrors(st);
    const before = st.beam!.cells[first].mirror;
    expect(rotateMirror(st, first)).toBe(true);
    expect(st.beam!.cells[first].mirror).not.toBe(before);
    expect(rotateMirror(st, st.beam!.cells.findIndex((c) => c.t !== 'mirror'))).toBe(false);
    rotateMirror(st, first);

    expect(validateBeam(st).mistakeNow).toBe(true);
    expect(st.mistakes).toBe(1);
    for (const i of wrongMirrors(st)) rotateMirror(st, i);
    const t = traceBeam(st.beam!);
    expect(t.reached).toBe(true);
    expect(validateBeam(st).solvedNow).toBe(true);
    expect(st.chestTier).toBe('RARO');
    expect(rotateMirror(st, first)).toBe(false);
  });

  it('en la sala: [E] gira el espejo de al lado y el cofre valida', () => {
    const { m, room, pz, p } = inPuzzle('HACES', 'haz-sala');
    const l = roomBeamLayout(room)!;
    for (const i of wrongMirrors(pz)) {
      const c = nazcaCellCenter(l, i);
      teleportPlayer(p, c.x, c.y);
      m.puzzle.interact(room, p, 0);
    }
    expect(wrongMirrors(pz)).toEqual([]);
    teleportPlayer(p, PUZZLE_CHEST.x, PUZZLE_CHEST.y + 50);
    m.puzzle.interact(room, p, -Math.PI / 2);
    expect(pz.solved).toBe(true);
    expect(pz.mistakes).toBe(0);
    expect(m.puzzle.interact(room, p, -Math.PI / 2)).toEqual({ kind: 'chest', tier: 'EPICO' });
  });

  it('un golpe de espada también gira el espejo', () => {
    const { m, room, pz } = inPuzzle('HACES', 'haz-golpe');
    const l = roomBeamLayout(room)!;
    const [i] = wrongMirrors(pz);
    const c = nazcaCellCenter(l, i);
    const before = pz.beam!.cells[i].mirror;
    expect(m.puzzle.swordHit(room, c.x + 4, c.y, 30)).toBe(true);
    expect(pz.beam!.cells[i].mirror).not.toBe(before);
  });
});

describe('Ruedas del Intihuatana (v0.22.3)', () => {
  it('1000 semillas: 3 o 4 anillos de 3 a 5 opciones, una sola fila correcta', () => {
    const counts = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const st = createPuzzleInstance('INTIHUATANA', `inti-${i}`);
      expect(st.kind).toBe('INTIHUATANA');
      expect(st.fallback).toBe(false);
      expect(PUZZLE_FORMATS.INTIHUATANA.solvable(st)).toBe(true);
      const rings = st.rings!;
      counts.add(rings.length);
      expect(rings[0].field).toBe('Cultura');
      expect(rings.filter((r) => r.pos !== r.answer).length).toBeGreaterThanOrEqual(2);
      // La cultura correcta es la del hito de la nota, y las demás opciones son de otras culturas
      const target = CODEX_ENTITIES.find((e) => `${e.symbol} ${e.shortName}` === rings[0].options[rings[0].answer])!;
      expect(st.noteText).toContain(target.hito);
      const value: Record<string, string> = {
        Periodo: target.periodName,
        Año: target.yearLabel,
        Reliquia: `${target.relicIcon} ${target.relicName}`
      };
      for (const r of rings.slice(1)) expect(r.options[r.answer]).toBe(value[r.field]);
    }
    expect([...counts].sort()).toEqual([3, 4]);
  });

  it('el anillo gira −1 y +1 dando la vuelta; validar mal suma un error', () => {
    const st = createPuzzleInstance('INTIHUATANA', 'inti-reglas');
    const r = st.rings![0];
    r.pos = 0;
    turnRing(st, 0, -1);
    expect(r.pos).toBe(r.options.length - 1);
    turnRing(st, 0, 1);
    expect(r.pos).toBe(0);
    expect(validateIntihuatana(st).mistakeNow).toBe(true);
    for (const q of st.rings!) q.pos = q.answer;
    expect(validateIntihuatana(st).solvedNow).toBe(true);
    expect(st.chestTier).toBe('RARO');
  });

  it('en la sala: la palanca gira −1 desde su izquierda y +1 desde su derecha ([E] y golpe)', () => {
    const { m, room, pz, p } = inPuzzle('INTIHUATANA', 'inti-sala');
    const rings = pz.rings!;
    const levers = intiLeverPositions(rings.length);
    const r0 = rings[0];
    const start = r0.pos;
    const n = r0.options.length;
    teleportPlayer(p, levers[0].x - 30, levers[0].y);
    m.puzzle.interact(room, p, 0);
    expect(r0.pos).toBe((start - 1 + n) % n);
    teleportPlayer(p, levers[0].x + 30, levers[0].y);
    m.puzzle.interact(room, p, Math.PI);
    expect(r0.pos).toBe(start);
    // Golpe desde la derecha: el lado lo decide dónde está quien golpea, no dónde cae el golpe
    expect(m.puzzle.swordHit(room, levers[0].x - 6, levers[0].y, 30, { x: levers[0].x + 30, y: levers[0].y })).toBe(true);
    expect(r0.pos).toBe((start + 1) % n);

    // Se alinean todos con las palancas y se valida en el cofre
    rings.forEach((r, i) => {
      while (r.pos !== r.answer) {
        teleportPlayer(p, levers[i].x + 30, levers[i].y);
        m.puzzle.interact(room, p, Math.PI);
      }
    });
    teleportPlayer(p, PUZZLE_CHEST.x, PUZZLE_CHEST.y + 50);
    m.puzzle.interact(room, p, -Math.PI / 2);
    expect(pz.solved).toBe(true);
    expect(pz.mistakes).toBe(0);
  });
});

describe('los 9 formatos (v0.22.3)', () => {
  it('todos salen en las partidas normales', () => {
    expect(ALL_PUZZLE_KINDS).toHaveLength(9);
    expect([...ACTIVE_PUZZLE_KINDS].sort()).toEqual([...ALL_PUZZLE_KINDS].sort());
  });

  it('el generador reparte los 9 formatos entre las salas de acertijo (60 semillas, 4 pisos)', () => {
    const seen = new Set<PuzzleKind>();
    for (let i = 0; i < 60; i++) {
      for (let floor = 1; floor <= 4; floor++) {
        const map = generateDungeon(`nueve-${i}`, { floor });
        const kinds = map.roomList.filter((r) => r.kind === 'PUZZLE' && r.puzzle).map((r) => r.puzzle!.kind);
        // Un piso no repite formato
        expect(new Set(kinds).size).toBe(kinds.length);
        kinds.forEach((k) => seen.add(k));
      }
    }
    expect([...seen].sort()).toEqual([...ALL_PUZZLE_KINDS].sort());
  });
});
