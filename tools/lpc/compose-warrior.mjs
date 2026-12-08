// v0.18.0: compone el spritesheet LPC del GUERRERO INCA a partir de las capas del Universal LPC
// Spritesheet Character Generator.
//
// Uso (desde prototipo-isaac-hades-procedural):
//   node tools/lpc/compose-warrior.mjs <ruta-al-repo-LPC>
//
// El repo LPC puede ser un clon parcial (sparse) con sheet_definitions/, palette_definitions/
// y las carpetas de spritesheets/ de las capas de abajo.
//
// Mismo formato que el caballero (compose-knight.mjs): frames de 128x128 con el cuerpo de
// 64x64 centrado, 9 columnas y 13 filas: quieto (4), caminar (4), mazazo (4), herido (1).
// Ropa inca: unku (tabardo dorado hasta las rodillas, sobre una falda roja), faja roja, llautu
// (cintillo rojo), orejeras, collar y brazaletes de oro, sandalias y piel morena. LPC no tiene
// champi: se dibuja en el juego, como el revólver del pistolero.
//
// Salida en public/lpc/: warrior.png, warrior.json (filas y créditos) y CREDITS.txt
// (los del caballero, el pistolero y las capas nuevas).

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const lpcDir = process.argv[2];
if (!lpcDir) {
  console.error('Falta la ruta al repo LPC: node tools/lpc/compose-warrior.mjs <ruta>');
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
  { name: 'slash', src: 'slash', frames: 6, dirs: 4 },
  { name: 'hurt', src: 'hurt', frames: 6, dirs: 1 }
];

/** Capa con la hoja base de LPC (se recolorea con las paletas). */
const base = (dir) => (anim) => `${dir}/${anim}.png`;
/** Capa con variantes de color ya pintadas (carpeta por animación). */
const variant = (dir, color) => (anim) => `${dir}/${anim}/${color}.png`;

const SKIN = [['body', 'light', 'bronze']];
const WARRIOR = [
  { src: base('body/bodies/male'), z: 10, def: 'body/body.json', credit: 'body/bodies/male', recolor: SKIN },
  { src: base('feet/sandals/male'), z: 15, def: 'feet/feet_sandals.json', credit: 'feet/sandals/male', recolor: [['cloth', 'white', 'brown']] },
  { src: base('legs/skirts/legion/male'), z: 20, def: 'legs/skirts/legs_skirts_legion.json', credit: 'legs/skirts/legion/male', recolor: [['cloth', 'white', 'red']] },
  { src: variant('torso/jacket/tabard/male', 'yellow'), z: 55, def: 'torso/jacket/torso_jacket_tabard.json', credit: 'torso/jacket/tabard/male' },
  { src: variant('torso/waist/sash/male', 'red'), z: 60, def: 'torso/waist/belt_sash.json', credit: 'torso/waist/sash/male' },
  { src: base('arms/bracers/male'), z: 70, def: 'arms/wrists/arms_bracers.json', credit: 'arms/bracers/male', recolor: [['metal', 'steel', 'gold']] },
  { src: variant('neck/necklace/beaded_large/male', 'gold'), z: 80, def: 'headwear/neck/neck_necklace_beaded_large.json', credit: 'neck/necklace/beaded_large/male' },
  { src: base('head/heads/human/male'), z: 100, def: 'head/heads/human/heads_human_male.json', credit: 'head/heads/human/male', recolor: SKIN },
  { src: variant('facial/earrings/stud/male', 'gold'), z: 115, def: 'headwear/accessories/earrings/facial_earrings_stud.json', credit: 'facial/earrings/stud/male' },
  { src: base('hair/plain/adult'), z: 120, def: 'hair/short/hair_plain.json', credit: 'hair/plain/adult', recolor: [['hair', 'orange', 'raven']] },
  { src: base('hat/headband/thick/adult'), z: 125, def: 'headwear/coverings/headbands/hat_headband_thick.json', credit: 'hat/headband/thick/adult', recolor: [['cloth', 'white', 'red']] }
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

compose('warrior', [...WARRIOR].sort((a, b) => a.z - b.z));
if (missingFiles.length) console.warn('Capas sin esa animación (se omiten):', [...new Set(missingFiles)].join(', '));

// Créditos: la entrada más específica de cada definición.
const credits = [];
for (const layer of WARRIOR) {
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
  path.join(OUT, 'warrior.json'),
  JSON.stringify({ frameWidth: FRAME, frameHeight: FRAME, bodyOffset: PAD, columns: COLS, animations: rows, credits }, null, 2) + '\n'
);

// CREDITS.txt: los del caballero (knight.json), los del pistolero (gunslinger.json) y los nuevos
const all = [];
for (const sheet of ['knight', 'gunslinger']) {
  for (const c of JSON.parse(fs.readFileSync(path.join(OUT, sheet + '.json'), 'utf8')).credits) if (!all.some((e) => e.file === c.file)) all.push(c);
}
for (const c of credits) if (!all.some((e) => e.file === c.file)) all.push(c);
const txt = [
  'Créditos del arte del jugador (Liberated Pixel Cup / Universal LPC Spritesheet Character Generator)',
  'Generador: https://github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator',
  'Cada capa admite cualquiera de las licencias listadas; este juego la usa bajo OGA-BY 3.0.',
  'Caballero: capa y pintura del escudo recoloreadas a rojo; ribete del escudo recoloreado (hierro/oro) con las paletas ULPC.',
  'Pistolero: pantalón, botas, cabello y bigote recoloreados con las paletas ULPC.',
  'Guerrero inca: piel, sandalias, falda, cabello y cintillo recoloreados con las paletas ULPC.',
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
console.log(`OK: warrior.png ${COLS * FRAME}x${totalRows * FRAME}, ${credits.length} créditos del guerrero (${all.length} en total)`);
