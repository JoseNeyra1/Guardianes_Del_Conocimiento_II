// v0.9.0: compone el spritesheet LPC del PISTOLERO MOROCHUCO (vaquero con toques andinos)
// a partir de las capas del Universal LPC Spritesheet Character Generator.
//
// Uso (desde prototipo-isaac-hades-procedural):
//   node tools/lpc/compose-gunslinger.mjs <ruta-al-repo-LPC>
//
// El repo LPC puede ser un clon parcial (sparse) con sheet_definitions/, palette_definitions/
// y las carpetas de spritesheets/ de las capas de abajo.
//
// Mismo formato que el caballero (compose-knight.mjs): frames de 128x128 con el cuerpo de
// 64x64 centrado, 9 columnas y 13 filas: quieto (4), caminar (4), disparo (4), herido (1).
// La fila de "disparo" usa la animación `thrust` de LPC (brazo extendido hacia adelante).
// LPC no tiene sombrero vaquero ni revólver: el sombrero es el "cavalier" (ala ancha, sin
// pluma) y el revólver y el qorilazo se dibujan en el juego.
//
// Salida en public/lpc/: gunslinger.png, gunslinger.json (filas y créditos) y CREDITS.txt
// (agrega a los créditos del caballero los de las capas nuevas).

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const lpcDir = process.argv[2];
if (!lpcDir) {
  console.error('Falta la ruta al repo LPC: node tools/lpc/compose-gunslinger.mjs <ruta>');
  process.exit(1);
}
const SHEETS = path.join(lpcDir, 'spritesheets');
const DEFS = path.join(lpcDir, 'sheet_definitions');
const OUT = path.resolve('public/lpc');
const FRAME = 128;
const BODY = 64;
const PAD = (FRAME - BODY) / 2;
const COLS = 9;

/** `name` es la fila en el juego; `src` la animación LPC de donde sale. */
const ANIMS = [
  { name: 'idle', src: 'idle', frames: 2, dirs: 4 },
  { name: 'walk', src: 'walk', frames: 9, dirs: 4 },
  { name: 'shoot', src: 'thrust', frames: 8, dirs: 4 },
  { name: 'hurt', src: 'hurt', frames: 6, dirs: 1 }
];

/** Capa con la hoja base de LPC (se recolorea con las paletas). */
const base = (dir) => (anim) => `${dir}/${anim}.png`;
/** Capa con variantes de color ya pintadas (carpeta por animación). */
const variant = (dir, color) => (anim) => `${dir}/${anim}/${color}.png`;

const GUNSLINGER = [
  { src: base('body/bodies/male'), z: 10, def: 'body/body.json', credit: 'body/bodies/male' },
  { src: base('legs/pants/male'), z: 20, def: 'legs/pants/legs_pants.json', credit: 'legs/pants/male', recolor: [['cloth', 'white', 'bluegray']] },
  { src: base('feet/boots/revised/male'), z: 25, def: 'feet/boots/feet_boots_revised.json', credit: 'feet/boots/revised/male', recolor: [['cloth', 'white', 'brown']] },
  { src: base('torso/clothes/longsleeve/longsleeve/male'), z: 35, def: 'torso/shirts/longsleeve/torso_clothes_longsleeve.json', credit: 'torso/clothes/longsleeve/longsleeve/male' },
  { src: variant('torso/clothes/vest_open/male', 'leather'), z: 45, def: 'torso/vest/torso_clothes_vest_open.json', credit: 'torso/clothes/vest_open/male' },
  { src: variant('torso/waist/belt_leather/male', 'walnut'), z: 70, def: 'torso/waist/belt_leather.json', credit: 'torso/waist/belt_leather/male' },
  // Pañuelo rojo al cuello: el toque andino
  { src: variant('neck/scarf', 'red'), z: 90, def: 'headwear/neck/neck_scarf.json', credit: 'neck/scarf' },
  { src: base('head/heads/human/male'), z: 100, def: 'head/heads/human/heads_human_male.json', credit: 'head/heads/human/male' },
  { src: base('beards/mustache/bigstache'), z: 111, def: 'hair/mustaches/beards_bigstache.json', credit: 'beards/mustache/bigstache', recolor: [['hair', 'orange', 'dark_brown']] },
  { src: base('hair/plain/adult'), z: 120, def: 'hair/short/hair_plain.json', credit: 'hair/plain/adult', recolor: [['hair', 'orange', 'dark_brown']] },
  { src: variant('hat/pirate/cavalier/adult', 'leather'), z: 130, def: 'headwear/hats/caps/hat_cap_cavalier.json', credit: 'hat/pirate/cavalier/adult' }
];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function paletteMap([material, from, to]) {
  const pal = JSON.parse(
    fs.readFileSync(path.join(lpcDir, 'palette_definitions', material, `${material}_ulpc.json`), 'utf8')
  );
  return pal[from].map((c, i) => [hex(c), hex(pal[to][i])]);
}

const totalRows = ANIMS.reduce((n, a) => n + a.dirs, 0);
const rows = {};
{
  let r = 0;
  for (const a of ANIMS) {
    rows[a.name] = { row: r, frames: a.frames, dirs: a.dirs };
    r += a.dirs;
  }
}

const missingFiles = [];
function compose(name, layers) {
  const sheet = new PNG({ width: COLS * FRAME, height: totalRows * FRAME });
  for (const anim of ANIMS) {
    const baseRow = rows[anim.name].row;
    for (const layer of layers) {
      let file = path.join(SHEETS, layer.src(anim.src));
      // Sin animación de quieto (p. ej. el cinturón): se usa el primer cuadro de caminar
      let stillFrame = false;
      if (!fs.existsSync(file) && anim.src === 'idle') {
        file = path.join(SHEETS, layer.src('walk'));
        stillFrame = true;
      }
      if (!fs.existsSync(file)) {
        missingFiles.push(path.relative(SHEETS, file));
        continue;
      }
      const src = PNG.sync.read(fs.readFileSync(file));
      const maps = (layer.recolor ?? []).flatMap(paletteMap);
      for (let dir = 0; dir < anim.dirs; dir++) {
        for (let f = 0; f < anim.frames; f++) {
          for (let y = 0; y < BODY; y++) {
            for (let x = 0; x < BODY; x++) {
              const sx = (stillFrame ? 0 : f) * BODY + x;
              const sy = dir * BODY + y;
              if (sx >= src.width || sy >= src.height) continue;
              const si = (sy * src.width + sx) * 4;
              const a = src.data[si + 3];
              if (a === 0) continue;
              let r = src.data[si], g = src.data[si + 1], b = src.data[si + 2];
              const hit = maps.find(([s]) => Math.abs(s[0] - r) <= 1 && Math.abs(s[1] - g) <= 1 && Math.abs(s[2] - b) <= 1);
              if (hit) [r, g, b] = hit[1];
              const dx = f * FRAME + PAD + x;
              const dy = (baseRow + dir) * FRAME + PAD + y;
              const di = (dy * sheet.width + dx) * 4;
              const da = sheet.data[di + 3] / 255, sa = a / 255, oa = sa + da * (1 - sa);
              const mix = (s, d) => Math.round((s * sa + d * da * (1 - sa)) / oa);
              sheet.data[di] = mix(r, sheet.data[di]);
              sheet.data[di + 1] = mix(g, sheet.data[di + 1]);
              sheet.data[di + 2] = mix(b, sheet.data[di + 2]);
              sheet.data[di + 3] = Math.round(oa * 255);
            }
          }
        }
      }
    }
  }
  fs.writeFileSync(path.join(OUT, `${name}.png`), PNG.sync.write(sheet));
}

compose('gunslinger', [...GUNSLINGER].sort((a, b) => a.z - b.z));
if (missingFiles.length) console.warn('Capas sin esa animación (se omiten):', [...new Set(missingFiles)].join(', '));

// Créditos: la entrada más específica de cada definición.
const credits = [];
for (const layer of GUNSLINGER) {
  const def = JSON.parse(fs.readFileSync(path.join(DEFS, layer.def), 'utf8'));
  const c = (def.credits ?? [])
    .filter((e) => layer.credit === e.file || layer.credit.startsWith(e.file + '/'))
    .sort((a, b) => b.file.length - a.file.length)[0];
  if (!c) {
    console.warn('Sin entrada de créditos para:', layer.credit);
    continue;
  }
  if (credits.some((e) => e.file === c.file)) continue;
  credits.push({ file: c.file, authors: c.authors, licenses: c.licenses, urls: c.urls, notes: c.notes || '' });
}

fs.writeFileSync(
  path.join(OUT, 'gunslinger.json'),
  JSON.stringify({ frameWidth: FRAME, frameHeight: FRAME, bodyOffset: PAD, columns: COLS, animations: rows, credits }, null, 2) + '\n'
);

// CREDITS.txt: los del caballero (knight.json) + los nuevos del pistolero
const knight = JSON.parse(fs.readFileSync(path.join(OUT, 'knight.json'), 'utf8'));
const all = [...knight.credits];
for (const c of credits) if (!all.some((e) => e.file === c.file)) all.push(c);
const txt = [
  'Créditos del arte del jugador (Liberated Pixel Cup / Universal LPC Spritesheet Character Generator)',
  'Generador: https://github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator',
  'Cada capa admite cualquiera de las licencias listadas; este juego la usa bajo OGA-BY 3.0.',
  'Caballero: capa y pintura del escudo recoloreadas a rojo; ribete del escudo recoloreado (hierro/oro) con las paletas ULPC.',
  'Pistolero: pantalón, botas, cabello y bigote recoloreados con las paletas ULPC.',
  ''
];
for (const c of all) {
  txt.push(`- ${c.file}`);
  txt.push(`  Autores: ${c.authors.join(', ')}`);
  txt.push(`  Licencias: ${c.licenses.join(', ')}`);
  if (c.notes) txt.push(`  Notas: ${c.notes}`);
  for (const u of c.urls) txt.push(`  ${u}`);
  txt.push('');
}
fs.writeFileSync(path.join(OUT, 'CREDITS.txt'), txt.join('\n'));
console.log(`OK: gunslinger.png ${COLS * FRAME}x${totalRows * FRAME}, ${credits.length} créditos del pistolero (${all.length} en total)`);
