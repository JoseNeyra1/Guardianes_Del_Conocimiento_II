// Compone el spritesheet LPC del caballero a partir de las capas del
// Universal LPC Spritesheet Character Generator y escribe sus créditos.
//
// Uso (desde prototipo-isaac-hades-procedural):
//   node tools/lpc/compose-knight.mjs <ruta-al-repo-LPC>
//
// El repo LPC puede ser un clon parcial (sparse) con estas carpetas:
//   sheet_definitions/, palette_definitions/ y las carpetas de spritesheets/
//   que aparecen en LAYERS más abajo.
//
// Salida:
//   public/assets/lpc/knight.png      sheet de 9 columnas x 13 filas (64x64)
//   public/assets/lpc/knight.json     metadatos (filas, frames, créditos)
//   public/assets/lpc/CREDITS.txt     créditos legibles para distribuir

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const lpcDir = process.argv[2];
if (!lpcDir) {
  console.error('Falta la ruta al repo LPC: node tools/lpc/compose-knight.mjs <ruta>');
  process.exit(1);
}
const SHEETS = path.join(lpcDir, 'spritesheets');
const DEFS = path.join(lpcDir, 'sheet_definitions');
const OUT = path.resolve('public/assets/lpc');
const FRAME = 64;
const COLS = 9;

// Capas del caballero: carpeta, zPos (orden del generador), definición y recoloreo.
const LAYERS = [
  { dir: 'cape/solid/bg', z: 5, def: 'torso/cape/cape_solid.json', recolor: ['cloth', 'white', 'red'] },
  { dir: 'body/bodies/male', z: 10, def: 'body/body.json' },
  { dir: 'feet/armour/plate/male', z: 15, def: 'feet/feet_armour.json' },
  { dir: 'legs/armour/plate/male', z: 20, def: 'legs/legs_armour.json' },
  { dir: 'torso/armour/plate/male', z: 60, def: 'torso/armour/torso_armour_plate.json' },
  { dir: 'arms/armour/plate/male', z: 60, def: 'arms/arms_armour.json' },
  { dir: 'cape/solid/fg', z: 85, def: 'torso/cape/cape_solid.json', recolor: ['cloth', 'white', 'red'] },
  { dir: 'head/heads/human/male', z: 100, def: 'head/heads/human/heads_human_male.json' },
  { dir: 'hat/helmet/armet/adult', z: 130, def: 'headwear/helmets/helmets/hat_helmet_armet.json' }
].sort((a, b) => a.z - b.z);

// Animaciones en el sheet final. LPC ordena las direcciones: arriba, izquierda, abajo, derecha.
const ANIMS = [
  { name: 'idle', frames: 2, dirs: 4 },
  { name: 'walk', frames: 9, dirs: 4 },
  { name: 'slash', frames: 6, dirs: 4 },
  { name: 'hurt', frames: 6, dirs: 1 }
];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function paletteMap([material, from, to]) {
  const pal = JSON.parse(
    fs.readFileSync(path.join(lpcDir, 'palette_definitions', material, `${material}_ulpc.json`), 'utf8')
  );
  return pal[from].map((c, i) => [hex(c), hex(pal[to][i])]);
}

const totalRows = ANIMS.reduce((n, a) => n + a.dirs, 0);
const sheet = new PNG({ width: COLS * FRAME, height: totalRows * FRAME });
const meta = { frameWidth: FRAME, frameHeight: FRAME, columns: COLS, animations: {}, credits: [] };

let row = 0;
for (const anim of ANIMS) {
  meta.animations[anim.name] = { row, frames: anim.frames, dirs: anim.dirs };
  for (const layer of LAYERS) {
    const file = path.join(SHEETS, layer.dir, `${anim.name}.png`);
    if (!fs.existsSync(file)) continue;
    const src = PNG.sync.read(fs.readFileSync(file));
    const map = layer.recolor ? paletteMap(layer.recolor) : null;
    const w = Math.min(src.width, anim.frames * FRAME);
    const h = Math.min(src.height, anim.dirs * FRAME);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = (y * src.width + x) * 4;
        const a = src.data[si + 3];
        if (a === 0) continue;
        let r = src.data[si], g = src.data[si + 1], b = src.data[si + 2];
        if (map) {
          const hit = map.find(([s]) => Math.abs(s[0] - r) <= 1 && Math.abs(s[1] - g) <= 1 && Math.abs(s[2] - b) <= 1);
          if (hit) [r, g, b] = hit[1];
        }
        const di = ((row * FRAME + y) * sheet.width + x) * 4;
        // Mezcla "source-over" sobre lo ya dibujado.
        const da = sheet.data[di + 3] / 255, sa = a / 255, oa = sa + da * (1 - sa);
        const mix = (s, d) => Math.round((s * sa + d * da * (1 - sa)) / oa);
        sheet.data[di] = mix(r, sheet.data[di]);
        sheet.data[di + 1] = mix(g, sheet.data[di + 1]);
        sheet.data[di + 2] = mix(b, sheet.data[di + 2]);
        sheet.data[di + 3] = Math.round(oa * 255);
      }
    }
  }
  row += anim.dirs;
}

// Créditos: las entradas de cada definición que corresponden a las carpetas usadas.
const seen = new Set();
for (const layer of LAYERS) {
  const def = JSON.parse(fs.readFileSync(path.join(DEFS, layer.def), 'utf8'));
  // La entrada puede nombrar la carpeta exacta o una carpeta madre: se toma la más específica.
  const c = (def.credits ?? [])
    .filter((e) => layer.dir === e.file || layer.dir.startsWith(e.file + '/'))
    .sort((a, b) => b.file.length - a.file.length)[0];
  if (!c) continue;
  seen.add(layer.dir);
  if (meta.credits.some((e) => e.file === c.file)) continue;
  meta.credits.push({ file: c.file, authors: c.authors, licenses: c.licenses, urls: c.urls, notes: c.notes || '' });
}
const missing = LAYERS.filter((l) => !seen.has(l.dir)).map((l) => l.dir);
if (missing.length) console.warn('Sin entrada de créditos exacta para:', missing.join(', '));

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'knight.png'), PNG.sync.write(sheet));
fs.writeFileSync(path.join(OUT, 'knight.json'), JSON.stringify(meta, null, 2) + '\n');

const txt = [
  'Créditos del sprite del jugador (Liberated Pixel Cup / Universal LPC Spritesheet Character Generator)',
  'Generador: https://github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator',
  'Cada capa admite cualquiera de las licencias listadas; este juego la usa bajo OGA-BY 3.0.',
  'Capa de capa (cloth) recoloreada de blanco a rojo con la paleta ULPC.',
  ''
];
for (const c of meta.credits) {
  txt.push(`- ${c.file}`);
  txt.push(`  Autores: ${c.authors.join(', ')}`);
  txt.push(`  Licencias: ${c.licenses.join(', ')}`);
  if (c.notes) txt.push(`  Notas: ${c.notes}`);
  for (const u of c.urls) txt.push(`  ${u}`);
  txt.push('');
}
fs.writeFileSync(path.join(OUT, 'CREDITS.txt'), txt.join('\n'));
console.log(`OK: ${sheet.width}x${sheet.height}, ${meta.credits.length} entradas de créditos -> ${OUT}`);
