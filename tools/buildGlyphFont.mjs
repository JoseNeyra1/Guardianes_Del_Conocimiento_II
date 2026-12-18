/**
 * v0.28.0: convierte la librería de glifos (`src/data/glyphs.json`, 12×12 píxeles cada uno) en una
 * fuente TrueType, `src/assets/glifos.ttf`. Así un glifo es un carácter más: se pinta igual en el
 * juego, en el Códice y en los paneles, del color de su ficha. Sin dependencias.
 *
 *   node tools/buildGlyphFont.mjs     (después de cambiar un dibujo)
 *
 * El glifo n.º i ocupa el carácter U+E100 + i (zona de uso privado). Nunca se reordena la lista: los
 * profesores guardan el carácter en sus fichas. Los nuevos van al final.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const FIRST_CODE = 0xe100;
const GRID = 12;
const EM = 1000;
/** Un píxel del dibujo, en unidades de la fuente (a 20 px de letra, 2 px de pantalla). */
const PX = 100;
const BOTTOM = -200;
const LEFT = 50;
const ADVANCE = GRID * PX + 2 * LEFT;

/** Contornos del dibujo: recorre los bordes de los píxeles llenos, con lo lleno siempre a la derecha. */
export function traceContours(art) {
  const on = (x, y) => y >= 0 && y < GRID && x >= 0 && x < GRID && art[y][x] === '#';
  const edges = new Map();
  const add = (x1, y1, x2, y2) => {
    const k = `${x1},${y1}`;
    if (!edges.has(k)) edges.set(k, []);
    edges.get(k).push([x2, y2]);
  };
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, x + 1, y);
      if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) add(x, y + 1, x, y);
    }
  const loops = [];
  for (const [start, list] of edges)
    while (list.length) {
      const [sx, sy] = start.split(',').map(Number);
      const pts = [[sx, sy]];
      let [px, py] = [sx, sy];
      let [x, y] = list.pop();
      while (x !== sx || y !== sy) {
        pts.push([x, y]);
        const next = edges.get(`${x},${y}`);
        // En un vértice donde se tocan dos esquinas, gira a la derecha: cada píxel cierra su contorno
        const [dx, dy] = [x - px, y - py];
        const i = Math.max(0, next.findIndex(([nx, ny]) => nx - x === -dy && ny - y === dx));
        [px, py] = [x, y];
        [x, y] = next.splice(i, 1)[0];
      }
      // Solo las esquinas
      loops.push(
        pts.filter(([cx, cy], i) => {
          const a = pts[(i + pts.length - 1) % pts.length];
          const b = pts[(i + 1) % pts.length];
          return (cx - a[0]) * (b[1] - cy) !== (cy - a[1]) * (b[0] - cx);
        })
      );
    }
  return loops;
}

const u16 = (...v) => Buffer.concat(v.map((n) => Buffer.from([(n >> 8) & 255, n & 255])));
const u32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const pad4 = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);

function glyphRecord(art) {
  const loops = traceContours(art).map((l) => l.map(([x, y]) => [LEFT + x * PX, BOTTOM + (GRID - y) * PX]));
  if (!loops.length) return { data: Buffer.alloc(0), points: 0, contours: 0, box: [0, 0, 0, 0] };
  const pts = loops.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  let n = -1;
  const ends = loops.map((l) => (n += l.length));
  const delta = (k) => pts.map((p, i) => p[k] - (i ? pts[i - 1][k] : 0));
  return {
    data: pad4(Buffer.concat([u16(loops.length, ...box, ...ends, 0), Buffer.alloc(pts.length, 1), u16(...delta(0)), u16(...delta(1))])),
    points: pts.length,
    contours: loops.length,
    box
  };
}

/** La fuente entera, en bytes. El primer glifo (`.notdef`) es un marco vacío. */
export function buildFont(glyphs) {
  const frame = Array.from({ length: GRID }, (_, y) => (y === 0 || y === GRID - 1 ? '#'.repeat(GRID) : `#${'.'.repeat(GRID - 2)}#`));
  const recs = [frame, ...glyphs.map((g) => g.art)].map(glyphRecord);
  const count = recs.length;
  const offsets = [0];
  for (const r of recs) offsets.push(offsets[offsets.length - 1] + r.data.length);
  const box = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...recs.map((r) => r.box[k])));
  const ascent = BOTTOM + GRID * PX;
  const last = FIRST_CODE + glyphs.length - 1;
  const family = 'Glifos del Codice';
  const names = [[1, family], [2, 'Regular'], [3, `${family} 1`], [4, family], [5, 'Version 1.0'], [6, 'GlifosDelCodice']].map(([id, s]) => [
    id,
    Buffer.from(s, 'utf16le').swap16()
  ]);
  let at = 0;
  const nameRecs = names.map(([id, b]) => {
    const r = u16(3, 1, 0x409, id, b.length, at);
    at += b.length;
    return r;
  });
  const tables = {
    'OS/2': Buffer.concat([
      u16(4, ADVANCE, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0),
      Buffer.alloc(10),
      u32(0), u32(1 << 28), u32(0), u32(0), // bit 60: zona de uso privado
      Buffer.from('PCHC'),
      u16(0x40, FIRST_CODE, last, ascent, BOTTOM, 0, ascent, -BOTTOM),
      u32(1), u32(0),
      u16(500, 700, 0, 32, 1)
    ]),
    cmap: Buffer.concat([
      u16(0, 1, 3, 1), u32(12),
      u16(4, 32, 0, 4, 4, 1, 0, last, 0xffff, 0, FIRST_CODE, 0xffff, 1 - FIRST_CODE, 1, 0, 0)
    ]),
    glyf: Buffer.concat(recs.map((r) => r.data)),
    head: Buffer.concat([u16(1, 0, 1, 0), u32(0), u32(0x5f0f3cf5), u16(3, EM), Buffer.alloc(16), u16(...box, 0, 8, 2, 1, 0)]),
    hhea: u16(1, 0, ascent, BOTTOM, 0, ADVANCE, box[0], ADVANCE - box[2], box[2], 1, 0, 0, 0, 0, 0, 0, 0, count),
    hmtx: Buffer.concat(recs.map((r) => u16(ADVANCE, r.box[0]))),
    loca: Buffer.concat(offsets.map(u32)),
    maxp: u16(1, 0, count, Math.max(...recs.map((r) => r.points)), Math.max(...recs.map((r) => r.contours)), 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
    name: Buffer.concat([u16(0, names.length, 6 + 12 * names.length), ...nameRecs, ...names.map((n) => n[1])]),
    post: Buffer.concat([u32(0x30000), u32(0), u16(0, 0), u32(1), Buffer.alloc(16)])
  };
  const sum = (b) => {
    const p = pad4(b);
    let s = 0;
    for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0;
    return s;
  };
  const tags = Object.keys(tables).sort((a, b) => (a < b ? -1 : 1));
  const pow = 2 ** Math.floor(Math.log2(tags.length));
  const dir = [u32(0x10000), u16(tags.length, pow * 16, Math.log2(pow), (tags.length - pow) * 16)];
  let off = 12 + 16 * tags.length;
  let headAt = 0;
  for (const t of tags) {
    if (t === 'head') headAt = off;
    dir.push(Buffer.from(t), u32(sum(tables[t])), u32(off), u32(tables[t].length));
    off += pad4(tables[t]).length;
  }
  const font = Buffer.concat([...dir, ...tags.map((t) => pad4(tables[t]))]);
  font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, headAt + 8);
  return font;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const glyphs = JSON.parse(fs.readFileSync(new URL('../src/data/glyphs.json', import.meta.url), 'utf8'));
  const font = buildFont(glyphs);
  fs.writeFileSync(new URL('../src/assets/glifos.ttf', import.meta.url), font);
  console.log(`glifos.ttf: ${glyphs.length} glifos, ${font.length} bytes`);
}
