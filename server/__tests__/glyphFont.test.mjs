import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildFont, traceContours } from '../../tools/buildGlyphFont.mjs';
import raw from '../../src/data/glyphs.json';

/** v0.28.0: la fuente de glifos sale de los dibujos. */
describe('fuente de glifos (v0.28.0)', () => {
  it('la fuente publicada es la de los dibujos (si falla: node tools/buildGlyphFont.mjs)', () => {
    expect(fs.readFileSync('src/assets/glifos.ttf').equals(buildFont(raw))).toBe(true);
  });

  it('los contornos encierran justo los píxeles del dibujo', () => {
    for (const g of raw) {
      const area = traceContours(g.art).reduce(
        (sum, l) => sum + l.reduce((s, [x, y], i) => s + x * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * y, 0) / 2,
        0
      );
      expect(area, g.id).toBe(g.art.join('').split('#').length - 1);
    }
  });
});
