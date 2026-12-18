import { GLYPH_LIBRARY } from '../data/glyphs';

/** v0.28.0: espera la fuente de glifos. Phaser pinta cada texto una sola vez: si no está, salen cuadros. */
export async function loadGlyphFont(timeoutMs = 4000): Promise<void> {
  const ready = document.fonts.load('20px Glifos', GLYPH_LIBRARY[0].char).then(
    () => undefined,
    () => undefined
  );
  await Promise.race([ready, new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}
