import raw from './glyphs.json';

/**
 * v0.28.0: LIBRERÍA DE GLIFOS. 40 dibujos de la historia del Perú (12×12 píxeles, `glyphs.json`).
 *
 * Cada glifo es un carácter de la fuente `assets/glifos.ttf` (U+E100 + su lugar en la lista), así que
 * una ficha lo guarda en `symbol` como antes guardaba «◆» y se pinta igual en el juego, el Códice y los
 * paneles. Para agregar uno: ponerlo AL FINAL de `glyphs.json`, correr `node tools/buildGlyphFont.mjs`
 * y subir `GLYPH_COUNT` en `server/content.mjs`.
 *
 * Son neutros: ninguno dice «correcto» ni «peligro», y ninguna ficha de prueba usa su propia reliquia.
 */
export interface Glyph {
  id: string;
  name: string;
  group: string;
  /** 12 filas de 12: «#» lleno, «.» vacío. */
  art: string[];
  /** El carácter que se guarda y se pinta. */
  char: string;
}

const FIRST_CODE = 0xe100;

export const GLYPH_LIBRARY: readonly Glyph[] = raw.map((g, i) => ({ ...g, char: String.fromCharCode(FIRST_CODE + i) }));

const BY_ID = new Map(GLYPH_LIBRARY.map((g) => [g.id, g]));
const BY_CHAR = new Map(GLYPH_LIBRARY.map((g) => [g.char, g]));

/** El carácter de un glifo por su id. */
export function glyphChar(id: string): string {
  const g = BY_ID.get(id);
  if (!g) throw new Error(`Glifo desconocido: ${id}`);
  return g.char;
}

export const glyphOf = (char: string): Glyph | undefined => BY_CHAR.get(char);

/** Los signos de antes de la librería (fichas ya guardadas) → su glifo. Igual que en `server/content.mjs`. */
export const LEGACY_GLYPHS: Readonly<Record<string, string>> = {
  '■': glyphChar('piramide'),
  '◆': glyphChar('felino'),
  '▲': glyphChar('candelabro'),
  '✚': glyphChar('colibri'),
  '●': glyphChar('cangrejo'),
  '◈': glyphChar('serpiente'),
  '★': glyphChar('chakana'),
  '◉': glyphChar('gorro'),
  '✿': glyphChar('luna'),
  '✦': glyphChar('muro'),
  '☽': glyphChar('buho'),
  '⬢': glyphChar('porra'),
  '✧': glyphChar('estrella'),
  '❖': glyphChar('espiral'),
  '☀': glyphChar('sol'),
  '▼': glyphChar('tumi'),
  '◐': glyphChar('kero'),
  '✶': glyphChar('rayo'),
  '⬟': glyphChar('apu'),
  '✺': glyphChar('spondylus'),
  '◇': glyphChar('coca'),
  '○': glyphChar('huaco')
};

/** El glifo guardado, al día: los signos viejos se cambian; lo que no es un glifo, null. */
export function currentGlyph(symbol: string): string | null {
  if (BY_CHAR.has(symbol)) return symbol;
  return Object.hasOwn(LEGACY_GLYPHS, symbol) ? LEGACY_GLYPHS[symbol] : null;
}
