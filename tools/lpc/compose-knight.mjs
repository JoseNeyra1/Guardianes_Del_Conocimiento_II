// Compone los spritesheets LPC del jugador (caballero, espada y escudo) a partir de
// las capas del Universal LPC Spritesheet Character Generator y escribe sus créditos.
//
// Uso (desde prototipo-isaac-hades-procedural):
//   node tools/lpc/compose-knight.mjs <ruta-al-repo-LPC>
//
// El repo LPC puede ser un clon parcial (sparse) con sheet_definitions/,
// palette_definitions/ y las carpetas de spritesheets/ que usan las capas de abajo.
//
// Todas las hojas comparten el mismo formato para apilarse en el juego:
//   frames de 128x128 (el cuerpo de 64x64 va centrado, desplazado 32,32),
//   9 columnas y 13 filas: quieto (4), caminar (4), tajo (4), herido (1).
//   Direcciones LPC por fila: arriba, izquierda, abajo, derecha.
//
// Salida en public/lpc/:
//   knight.png                       caballero (sin armas)
//   sword_<metal>_bg.png / _fg.png   espada detrás / delante del caballero
//   shield_<rareza>_bg.png / _fg.png escudo detrás / delante del caballero
//   knight.json                      filas, frames, hojas y créditos
//   CREDITS.txt                      créditos legibles para distribuir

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
const OUT = path.resolve('public/lpc');
const FRAME = 128;
const BODY = 64;
const PAD = (FRAME - BODY) / 2;
const COLS = 9;

const ANIMS = [
  { name: 'idle', frames: 2, dirs: 4 },
  { name: 'walk', frames: 9, dirs: 4 },
  { name: 'slash', frames: 6, dirs: 4 },
  { name: 'hurt', frames: 6, dirs: 1 }
];

/**
 * Una capa: `src(anim)` devuelve [ruta relativa a spritesheets/, tamaño de frame de la fuente]
 * o null si no tiene esa animación. `credit` es la carpeta que se busca en los créditos.
 */
const at64 = (dir) => (anim) => [`${dir}/${anim}.png`, BODY];

const KNIGHT = [
  { src: at64('cape/solid/bg'), z: 5, def: 'torso/cape/cape_solid.json', credit: 'cape/solid/bg', recolor: [['cloth', 'white', 'red']] },
  { src: at64('body/bodies/male'), z: 10, def: 'body/body.json', credit: 'body/bodies/male' },
  { src: at64('feet/armour/plate/male'), z: 15, def: 'feet/feet_armour.json', credit: 'feet/armour/plate/male' },
  { src: at64('legs/armour/plate/male'), z: 20, def: 'legs/legs_armour.json', credit: 'legs/armour/plate/male' },
  { src: at64('torso/armour/plate/male'), z: 60, def: 'torso/armour/torso_armour_plate.json', credit: 'torso/armour/plate/male' },
  { src: at64('arms/armour/plate/male'), z: 60, def: 'arms/arms_armour.json', credit: 'arms/armour/plate/male' },
  { src: at64('cape/solid/fg'), z: 85, def: 'torso/cape/cape_solid.json', credit: 'cape/solid/fg', recolor: [['cloth', 'white', 'red']] },
  { src: at64('head/heads/human/male'), z: 100, def: 'head/heads/human/heads_human_male.json', credit: 'head/heads/human/male' },
  { src: at64('hat/helmet/armet/adult'), z: 130, def: 'headwear/helmets/helmets/hat_helmet_armet.json', credit: 'hat/helmet/armet/adult' }
];

// Espada armada (OGA-BY 3.0): quieto/caminar/herido a 64 px; el tajo usa frames de 128 px.
const SWORD_DEF = 'weapons/sword/weapon_sword_arming.json';
const sword = (side, metal) => ({
  src: (anim) =>
    anim === 'slash'
      ? [`weapon/sword/arming/attack_slash/${side}/${metal}.png`, FRAME]
      : [`weapon/sword/arming/universal/${side}/${anim}/${metal}.png`, BODY],
  def: SWORD_DEF,
  credit: 'weapon/sword/arming'
});

// Escudo heater (OGA-BY 3.0): madera + ribete de metal + pintura opcional.
const SHIELD = {
  wood: { def: 'weapons/shields/heater/shield_heater_wood.json', dir: 'shield/heater/original/wood' },
  trim: { def: 'weapons/shields/heater/shield_heater_trim.json', dir: 'shield/heater/original/trim' },
  paint: { def: 'weapons/shields/heater/shield_heater_paint.json', dir: 'shield/heater/original/paint' }
};
const shieldPart = (part, side, recolor) => ({
  src: at64(`${SHIELD[part].dir}/${side}`),
  def: SHIELD[part].def,
  credit: `${SHIELD[part].dir}/${side}`,
  recolor
});
// Rareza → metal del ribete (base acero) y color de la pintura (base blanco).
const SHIELD_RARITY = {
  comun: { trim: 'iron', paint: null },
  raro: { trim: 'steel', paint: 'red' },
  epico: { trim: 'gold', paint: 'red' }
};
const shieldLayers = (side, { trim, paint }) => [
  shieldPart('wood', side),
  ...(paint ? [shieldPart('paint', side, [['cloth', 'white', paint]])] : []),
  shieldPart('trim', side, trim === 'steel' ? undefined : [['metal', 'steel', trim]])
];

// Rareza de la espada → metal.
const SWORD_METALS = { comun: 'bronze', raro: 'steel', epico: 'gold' };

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

/** Dibuja las capas en orden sobre una hoja vacía y la guarda. */
function compose(name, layers) {
  const sheet = new PNG({ width: COLS * FRAME, height: totalRows * FRAME });
  for (const anim of ANIMS) {
    const baseRow = rows[anim.name].row;
    for (const layer of layers) {
      const found = layer.src(anim.name);
      if (!found) continue;
      const [rel, size] = found;
      const file = path.join(SHEETS, rel);
      if (!fs.existsSync(file)) continue;
      const src = PNG.sync.read(fs.readFileSync(file));
      const maps = (layer.recolor ?? []).flatMap(paletteMap);
      const pad = (FRAME - size) / 2;
      for (let dir = 0; dir < anim.dirs; dir++) {
        for (let f = 0; f < anim.frames; f++) {
          for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
              const sx = f * size + x;
              const sy = dir * size + y;
              if (sx >= src.width || sy >= src.height) continue;
              const si = (sy * src.width + sx) * 4;
              const a = src.data[si + 3];
              if (a === 0) continue;
              let r = src.data[si], g = src.data[si + 1], b = src.data[si + 2];
              const hit = maps.find(([s]) => Math.abs(s[0] - r) <= 1 && Math.abs(s[1] - g) <= 1 && Math.abs(s[2] - b) <= 1);
              if (hit) [r, g, b] = hit[1];
              const dx = f * FRAME + pad + x;
              const dy = (baseRow + dir) * FRAME + pad + y;
              const di = (dy * sheet.width + dx) * 4;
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
      }
    }
  }
  fs.writeFileSync(path.join(OUT, `${name}.png`), PNG.sync.write(sheet));
  return name;
}

fs.mkdirSync(OUT, { recursive: true });
const sheets = [compose('knight', [...KNIGHT].sort((a, b) => a.z - b.z))];
for (const metal of Object.values(SWORD_METALS)) {
  sheets.push(compose(`sword_${metal}_bg`, [sword('bg', metal)]));
  sheets.push(compose(`sword_${metal}_fg`, [sword('fg', metal)]));
}
for (const [rarity, look] of Object.entries(SHIELD_RARITY)) {
  sheets.push(compose(`shield_${rarity}_bg`, shieldLayers('bg', look)));
  sheets.push(compose(`shield_${rarity}_fg`, shieldLayers('fg', look)));
}

// Créditos: por cada capa, la entrada más específica de su definición.
const used = [
  ...KNIGHT,
  sword('fg', 'steel'),
  ...['wood', 'trim', 'paint'].flatMap((p) => [shieldPart(p, 'bg'), shieldPart(p, 'fg')])
];
const credits = [];
const missing = [];
for (const layer of used) {
  const def = JSON.parse(fs.readFileSync(path.join(DEFS, layer.def), 'utf8'));
  const c = (def.credits ?? [])
    .filter((e) => layer.credit === e.file || layer.credit.startsWith(e.file + '/'))
    .sort((a, b) => b.file.length - a.file.length)[0];
  if (!c) {
    missing.push(layer.credit);
    continue;
  }
  if (credits.some((e) => e.file === c.file)) continue;
  credits.push({ file: c.file, authors: c.authors, licenses: c.licenses, urls: c.urls, notes: c.notes || '' });
}
if (missing.length) console.warn('Sin entrada de créditos para:', missing.join(', '));

const meta = {
  frameWidth: FRAME,
  frameHeight: FRAME,
  bodyOffset: PAD,
  columns: COLS,
  animations: rows,
  sheets,
  swordMetals: SWORD_METALS,
  credits
};
fs.writeFileSync(path.join(OUT, 'knight.json'), JSON.stringify(meta, null, 2) + '\n');

const txt = [
  'Créditos del arte del jugador (Liberated Pixel Cup / Universal LPC Spritesheet Character Generator)',
  'Generador: https://github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator',
  'Cada capa admite cualquiera de las licencias listadas; este juego la usa bajo OGA-BY 3.0.',
  'Capa y pintura del escudo recoloreadas a rojo; ribete del escudo recoloreado (hierro/oro) con las paletas ULPC.',
  ''
];
for (const c of credits) {
  txt.push(`- ${c.file}`);
  txt.push(`  Autores: ${c.authors.join(', ')}`);
  txt.push(`  Licencias: ${c.licenses.join(', ')}`);
  if (c.notes) txt.push(`  Notas: ${c.notes}`);
  for (const u of c.urls) txt.push(`  ${u}`);
  txt.push('');
}
fs.writeFileSync(path.join(OUT, 'CREDITS.txt'), txt.join('\n'));
console.log(`OK: ${sheets.length} hojas de ${COLS * FRAME}x${totalRows * FRAME}, ${credits.length} entradas de créditos -> ${OUT}`);
