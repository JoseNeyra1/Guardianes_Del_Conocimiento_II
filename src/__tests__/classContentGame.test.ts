import { describe, expect, it } from 'vitest';
import { matchContentFrom, type MatchContent, type RawMatchContent } from '../data/codexContent';
import { chronologyPageHtml, relicsPageHtml } from '../data/codexKeyPages';
import { MatchRunner } from '../net/matchRunner';
import { applySnapshot } from '../net/replica';
import { generateDungeon } from '../rules/dungeonGenerator';
import { createPuzzleInstance, puzzleOptionsFor, type PuzzleKind } from '../rules/puzzleRules';
import { addMatchPlayer, createMatch } from '../sim';

/** v0.25.3: el juego arma las salas con las fichas de los bloques activos de la clase. */

let nextId = 1;
/** Una ficha como la da la base (`entityFromRow`). */
function row(over: Record<string, unknown> = {}): Record<string, unknown> {
  const id = nextId++;
  const year = -2000 + id * 150;
  return {
    id,
    blockId: 1,
    name: `Pueblo ${id}`,
    shortName: `P${id}`,
    symbol: ['■', '◆', '▲', '✚', '●', '◈', '★', '◉', '✿', '✦'][id % 10],
    color: '#22c55e',
    order: id,
    periodName: `Periodo ${id}`,
    year,
    yearLabel: `${Math.abs(year)} ${year < 0 ? 'a.C.' : 'd.C.'}`,
    region: id % 2 ? 'COSTA' : 'SIERRA',
    zona: ['NORTE', 'SUR', 'CENTRO'][id % 3],
    era: year < 0 ? 'AC' : 'DC',
    tags: ['PREINCA', id % 2 ? 'TEXTIL' : 'CERAMICA'],
    relicName: `Reliquia ${id}`,
    relicIcon: '🏺',
    hito: `Hito ${id}`,
    summary: `Resumen ${id}`,
    codexText: `Texto del Códice ${id}`,
    hint: `Pista ${id}`,
    wall: '',
    status: 'aprobada',
    ...over
  };
}
const raw = (n: number, review = 0, formats: string[] = []): RawMatchContent => ({
  entities: Array.from({ length: n }, () => row()),
  review: Array.from({ length: review }, () => row()),
  formats
});
const ALL_KINDS: PuzzleKind[] = ['INTERRUPTORES', 'ANTORCHAS', 'PEDESTALES', 'ALTAR', 'NAZCA', 'BALANZAS', 'MURO', 'HACES', 'INTIHUATANA'];
const idsOf = (s: ReturnType<typeof createPuzzleInstance>) => [
  ...s.nodes.map((n) => n.entityId),
  ...(s.board?.cells.map((c) => c.entityId) ?? []),
  ...(s.beam?.cells.map((c) => c.entityId) ?? [])
].filter((x): x is string => typeof x === 'string' && !x.startsWith('cat:'));

describe('contenido de la clase en el juego (v0.25.3)', () => {
  it('valida lo que llega de la base: fichas sin glifo válido o sin nombre no entran', () => {
    const c = matchContentFrom({ entities: [row(), row({ symbol: '🍕' }), row({ name: '' }), 'basura'], review: [], formats: ['NAZCA', 'TETRIS'] })!;
    expect(c.entities).toHaveLength(1);
    expect(c.entities[0].id).toMatch(/^t\d+$/);
    expect(c.formats).toEqual(['NAZCA']);
    expect(matchContentFrom({ entities: [], review: [row()], formats: [] })).toBeNull();
    expect(matchContentFrom(null)).toBeNull();
  });

  it('con 10 fichas, cada formato arma su sala solo con fichas de la clase', () => {
    const c = matchContentFrom(raw(10))!;
    const ids = new Set(c.entities.map((e) => e.id));
    for (const kind of ALL_KINDS) {
      for (let i = 0; i < 5; i++) {
        const s = createPuzzleInstance(kind, `clase-${kind}-${i}`, puzzleOptionsFor(c));
        const used = idsOf(s);
        expect(used.every((id) => ids.has(id)), `${kind} ${i}: ${used}`).toBe(true);
        if (!s.fallback) expect(s.kind).toBe(kind);
      }
    }
  });

  it('si no alcanzan, rellena con el repaso; sin repaso, básico de 3; con menos de 3, culturas de prueba', () => {
    const withReview = matchContentFrom(raw(2, 6))!;
    const s1 = createPuzzleInstance('INTERRUPTORES', 'repaso', { ...puzzleOptionsFor(withReview), nodes: 5 });
    const pool = new Set([...withReview.entities, ...withReview.review].map((e) => e.id));
    expect(idsOf(s1).every((id) => pool.has(id))).toBe(true);
    expect(s1.fallback).toBe(true);

    const four = matchContentFrom(raw(4))!;
    const s2 = createPuzzleInstance('PEDESTALES', 'pocas', { ...puzzleOptionsFor(four), nodes: 6 });
    expect(idsOf(s2).every((id) => id.startsWith('t'))).toBe(true);

    const two = matchContentFrom(raw(2))!;
    // (el Muro sí se arma con una sola ficha: su frase y una tablilla de otra)
    const s3 = createPuzzleInstance('PEDESTALES', 'dos', puzzleOptionsFor(two));
    expect(s3.kind).toBe('INTERRUPTORES');
    expect(s3.nodes).toHaveLength(3);
    expect(s3.fallback).toBe(true);
    expect(idsOf(s3).every((id) => !id.startsWith('t'))).toBe(true);
  });

  it('el piso usa solo los formatos permitidos por los bloques activos', () => {
    const c = matchContentFrom(raw(10, 0, ['PEDESTALES', 'MURO']))!;
    for (const seed of ['a', 'b', 'c', 'd']) {
      const d = generateDungeon(seed, { floor: 1, content: c });
      const kinds = d.roomList.filter((r) => r.puzzle).map((r) => r.puzzle!.kind);
      expect(kinds.length).toBeGreaterThan(0);
      expect(kinds.every((k) => k === 'PEDESTALES' || k === 'MURO' || k === 'INTERRUPTORES')).toBe(true);
    }
  });

  it('sin contenido, el mapa sale igual que siempre (invitados)', () => {
    const a = generateDungeon('igual', { floor: 2 });
    const b = generateDungeon('igual', { floor: 2, content: null });
    expect(JSON.stringify(b.roomList)).toBe(JSON.stringify(a.roomList));
  });

  it('el Muro usa la frase del profesor y su pista poética', () => {
    const phrase = 'Los {Mochica} levantaron la {Huaca del Sol} junto al río {Moche}.';
    const c = matchContentFrom({ entities: Array.from({ length: 6 }, (_, i) => row(i === 0 ? { wall: phrase, hint: 'El barro recuerda' } : {})), review: [], formats: [] })!;
    let found = false;
    for (let i = 0; i < 20 && !found; i++) {
      const s = createPuzzleInstance('MURO', `muro-${i}`, puzzleOptionsFor(c));
      if (s.wall?.parts[0] === 'Los ') {
        found = true;
        expect(s.wall.answers).toHaveLength(3);
        expect(s.wall.hint).toBe('El barro recuerda');
        expect(s.pedestals.map((p) => p.relicName)).toEqual(expect.arrayContaining(['Mochica', 'Huaca del Sol', 'Moche']));
      }
    }
    expect(found).toBe(true);
  });

  it('las hojas clave escapan el texto del profesor', () => {
    const c = matchContentFrom({ entities: [row({ shortName: '<img src=x onerror=alert(1)>', relicName: '<b>x</b>' })], review: [], formats: [] })!;
    expect(chronologyPageHtml(c.entities)).not.toContain('<img');
    expect(chronologyPageHtml(c.entities)).toContain('&lt;img');
    expect(relicsPageHtml(c.entities)).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('el contenido viaja del servidor al navegador dentro de la partida', () => {
    const r = new MatchRunner({ seed: 'viaje', classId: 'caballero', playerId: 'a:1', content: raw(8) });
    expect(r.match.content?.entities).toHaveLength(8);
    const client = createMatch({ seed: 'viaje', classId: 'caballero' });
    addMatchPlayer(client, 'a:1');
    expect(client.content).toBeNull();
    applySnapshot(client, r.snapshot());
    expect((client.content as MatchContent).entities.map((e) => e.id)).toEqual(r.match.content!.entities.map((e) => e.id));
    // Las salas de acertijo del cliente son las del servidor (con fichas de la clase)
    const serverPz = r.match.dungeon.roomList.filter((x) => x.puzzle).map((x) => JSON.stringify(x.puzzle!.nodes));
    const clientPz = Object.values(client.dungeon.rooms).filter((x) => x.puzzle).map((x) => JSON.stringify(x.puzzle!.nodes));
    expect(clientPz.sort()).toEqual(serverPz.sort());
    // La foto siguiente no vuelve a mandar el contenido
    expect(r.snapshot().cnt).toBeUndefined();
  });
});
