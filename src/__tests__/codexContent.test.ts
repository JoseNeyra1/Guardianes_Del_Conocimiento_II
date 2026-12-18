import { describe, expect, it } from 'vitest';
import { GLYPHS, blockWarnings, emptyEntity, entityWarnings, sharedTags, toCodexEntity, type TeacherEntity } from '../data/codexContent';

/** v0.25.2: avisos del editor de contenido y la ficha del profesor como ficha del juego. */
const ent = (id: number, over: Partial<TeacherEntity> = {}): TeacherEntity => ({
  ...emptyEntity(),
  id,
  blockId: 1,
  position: id,
  name: `Ficha ${id}`,
  symbol: GLYPHS[id],
  status: 'aprobada',
  year: -100 * id,
  region: 'COSTA',
  codexText: 'Texto',
  order: id,
  ...over
});

describe('editor de contenido (v0.25.2)', () => {
  it('aviso de mínimo: menos de 7 fichas publicadas y pocas etiquetas compartidas', () => {
    const few = blockWarnings({ entities: [ent(1), ent(2), ent(3, { status: 'borrador' })] });
    expect(few.map((w) => w.text).join(' ')).toMatch(/2 fichas publicadas.*al menos 7/);
    expect(few.some((w) => w.text.includes('etiquetas compartidas'))).toBe(true);
    expect(few.some((w) => w.text.includes('1 ficha en borrador'))).toBe(true);
    // 7 fichas con 2 etiquetas compartidas: sin avisos
    const tags = ['PREINCA', 'COSTA'];
    const ok = blockWarnings({ entities: Array.from({ length: 7 }, (_, i) => ent(i + 1, { tags })) });
    expect(ok).toEqual([]);
    expect(sharedTags(Array.from({ length: 3 }, () => ({ tags: ['A', 'B'] })).concat([{ tags: ['C'] }]))).toEqual(['A', 'B']);
  });

  it('pocas épocas distintas', () => {
    const w = blockWarnings({ entities: Array.from({ length: 7 }, (_, i) => ent(i + 1, { order: 1 + (i % 2), tags: ['A', 'B'] })) });
    expect(w.map((x) => x.text)).toEqual(['Hay menos de 3 periodos (orden) distintos: los acertijos de ordenar quedarán cortos.']);
  });

  it('avisos de la ficha: Muro sin cerrar es error; sin huecos, sin texto, sin año, sin región', () => {
    expect(entityWarnings({ ...emptyEntity(), wall: 'La {cultura', codexText: 'x', year: 1, region: 'SIERRA' })[0].level).toBe('error');
    const w = entityWarnings({ ...emptyEntity(), wall: 'Sin huecos' }).map((x) => x.text);
    expect(w).toHaveLength(4);
    expect(entityWarnings({ ...emptyEntity(), wall: 'La {Paracas}', summary: 'x', year: -700, region: 'COSTA' })).toEqual([]);
  });

  it('la ficha del profesor sirve como ficha del Códice del juego', () => {
    const e = toCodexEntity(ent(12, { color: '#2dd4bf', zona: 'SUR', summary: '', codexText: 'Primera línea\nSegunda' }));
    expect(e).toMatchObject({ id: 't12', colorHex: 0x2dd4bf, region: 'COSTA', zona: 'SUR', year: -1200, summary: 'Primera línea' });
  });
});
