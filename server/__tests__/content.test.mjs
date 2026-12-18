import { describe, expect, it } from 'vitest';
import { ENTITY_COLUMNS, GLYPHS, LEGACY_GLYPHS, LIMITS, PUBLISH_STATUS, PUZZLE_KINDS, cleanBlock, cleanEntity, cleanTags, entityFromRow, entityKey, entityParams } from '../content.mjs';
import { CONTENT_LIMITS, GLYPHS as TS_GLYPHS, entityKey as tsEntityKey } from '../../src/data/codexContent';
import { LEGACY_GLYPHS as TS_LEGACY, glyphChar } from '../../src/data/glyphs';
import { PUZZLE_FORMATS } from '../../src/rules/puzzleRules';

/** v0.25.2: lo que el servidor acepta del editor de contenido. */
describe('contenido del profesor (v0.25.2)', () => {
  it('las listas y los topes son los mismos que en el juego', () => {
    expect(GLYPHS).toEqual([...TS_GLYPHS]);
    expect(LEGACY_GLYPHS).toEqual(TS_LEGACY);
    for (const n of ['Cultura Paracas', 'paracas', 'La Cultura  Chavín', 'Túpac Amaru II', '']) expect(entityKey(n)).toBe(tsEntityKey(n));
    expect(LIMITS).toEqual({ ...CONTENT_LIMITS });
    expect([...PUZZLE_KINDS].sort()).toEqual(Object.keys(PUZZLE_FORMATS).sort());
  });

  it('bloque: nombre obligatorio y solo formatos que existen', () => {
    expect(cleanBlock({ name: '  ' }).error).toBeTruthy();
    expect(cleanBlock({ name: ' Preincas ', formats: ['NAZCA', 'NAZCA', 'TETRIS'] }).block).toEqual({ name: 'Preincas', description: '', formats: ['NAZCA'] });
  });

  it('ficha: nombre y glifo obligatorios; recorta, limpia y completa', () => {
    expect(cleanEntity({ symbol: '■' }).error).toMatch(/nombre/);
    expect(cleanEntity({ name: 'X', symbol: '🍕' }).error).toMatch(/glifo/);
    const { entity } = cleanEntity({
      name: 'Cultura   Chavín',
      symbol: '◆',
      color: 'red',
      order: 500,
      year: -1200,
      region: 'MONTAÑA',
      zona: 'SUR',
      tags: ['Horizonte temprano', 'horizonte  TEMPRANO', 'Áncash', 7],
      codexText: 'Uno\r\n\r\n\r\n\r\nDos',
      wall: 'La cultura {Chavín}.',
      publish: true
    });
    expect(entity).toMatchObject({
      name: 'Cultura Chavín',
      shortName: 'Cultura Chavín',
      color: '#f59e0b',
      order: 1,
      year: -1200,
      yearLabel: '1200 a.C.',
      region: null,
      zona: 'SUR',
      era: 'AC',
      tags: ['HORIZONTE_TEMPRANO', 'ANCASH'],
      codexText: 'Uno\n\nDos',
      status: PUBLISH_STATUS
    });
    expect(cleanEntity({ name: 'X', symbol: '■' }).entity.status).toBe('borrador');
  });

  it('v0.28.0: un signo viejo se guarda y se lee como su glifo de la librería', () => {
    expect(cleanEntity({ name: 'X', symbol: '◆' }).entity.symbol).toBe(glyphChar('felino'));
    expect(entityFromRow({ symbol: '▲' }).symbol).toBe(glyphChar('candelabro'));
    expect(entityFromRow({ symbol: glyphChar('maiz') }).symbol).toBe(glyphChar('maiz'));
    expect(cleanEntity({ name: 'X', symbol: 'constructor' }).error).toMatch(/glifo/);
  });

  it('las etiquetas tienen tope y los parámetros calzan con las columnas', () => {
    expect(cleanTags(Array.from({ length: 20 }, (_, i) => `t${i}`))).toHaveLength(LIMITS.tags);
    const { entity } = cleanEntity({ name: 'X', symbol: '■' });
    expect(entityParams(entity)).toHaveLength(ENTITY_COLUMNS.length);
  });
});
