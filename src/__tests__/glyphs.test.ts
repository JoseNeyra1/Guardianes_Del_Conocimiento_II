import { describe, expect, it } from 'vitest';
import { blockWarnings, emptyEntity, entityKey, matchContentFrom, type TeacherEntity } from '../data/codexContent';
import { CODEX_ENTITIES } from '../data/codexEntities';
import { GLYPH_LIBRARY, LEGACY_GLYPHS, currentGlyph, glyphChar, glyphOf } from '../data/glyphs';

/** v0.28.0: la librería de glifos. */
describe('librería de glifos (v0.28.0)', () => {
  it('entre 30 y 40 glifos de 12×12, con id, nombre y dibujo únicos', () => {
    expect(GLYPH_LIBRARY.length).toBeGreaterThanOrEqual(30);
    expect(GLYPH_LIBRARY.length).toBeLessThanOrEqual(40);
    for (const g of GLYPH_LIBRARY) {
      expect(g.art, g.id).toHaveLength(12);
      for (const row of g.art) expect(row, g.id).toMatch(/^[#.]{12}$/);
      expect(glyphOf(g.char)).toBe(g);
    }
    for (const key of ['id', 'name', 'char'] as const) expect(new Set(GLYPH_LIBRARY.map((g) => g[key])).size).toBe(GLYPH_LIBRARY.length);
    expect(new Set(GLYPH_LIBRARY.map((g) => g.art.join('\n'))).size).toBe(GLYPH_LIBRARY.length);
  });

  it('cada cultura de prueba tiene su propio glifo, y los signos viejos pasan a uno distinto cada uno', () => {
    expect(new Set(CODEX_ENTITIES.map((e) => e.symbol)).size).toBe(CODEX_ENTITIES.length);
    for (const e of CODEX_ENTITIES) expect(glyphOf(e.symbol), e.id).toBeTruthy();
    expect(new Set(Object.values(LEGACY_GLYPHS)).size).toBe(22);
    expect(currentGlyph('◆')).toBe(glyphChar('felino'));
    expect(currentGlyph('🍕')).toBeNull();
    expect(currentGlyph('toString')).toBeNull();
  });

  it('la misma entidad en dos temas lleva el mismo glifo en la partida', () => {
    expect(entityKey('Cultura Paracas')).toBe(entityKey('  paracas '));
    expect(entityKey('Paracas')).not.toBe(entityKey('Nazca'));
    const row = (id: number, name: string, symbol: string, color: string) => ({ ...emptyEntity(), id, blockId: id, name, symbol, color });
    const c = matchContentFrom({
      entities: [row(1, 'Cultura Paracas', '▲', '#112233'), row(2, 'Nazca', glyphChar('mono'), '#445566')],
      review: [row(3, 'PARACAS', glyphChar('maiz'), '#ffffff')],
      formats: []
    })!;
    expect(c.entities.map((e) => e.symbol)).toEqual([glyphChar('candelabro'), glyphChar('mono')]);
    expect(c.review[0]).toMatchObject({ symbol: glyphChar('candelabro'), color: '#112233', colorHex: 0x112233 });
  });

  it('avisa si dos entidades distintas del bloque comparten glifo', () => {
    const e = (id: number, name: string): TeacherEntity => ({ ...emptyEntity(), id, blockId: 1, position: id, status: 'aprobada', name });
    const texts = (list: TeacherEntity[]) => blockWarnings({ entities: list }).map((w) => w.text).join('|');
    expect(texts([e(1, 'Paracas'), e(2, 'Nazca')])).toMatch(/lo comparten Paracas y Nazca/);
    expect(texts([e(1, 'Paracas'), e(2, 'Cultura Paracas')])).not.toMatch(/comparten/);
  });
});
