import Phaser from 'phaser';
import { PixelCanvas } from './pixelArtEngine';
import { generateV06Textures } from './texturesV06';
import { DEFAULT_DOOR, ROOM_KIND_STYLE, type DoorOrnament } from '../data/roomKindStyle';

const OUT = '#0d0911';
const SHAD = '#09060d';

export function generateGameTextures(scene: Phaser.Scene): void {
  generateBiomeFloors(scene);
  generateBiomeWalls(scene);
  generateDoorsPixelArt(scene);
  generatePropsPixelArt(scene);
  generateCharactersAndEnemiesPixelArt(scene);
  generateBossesPixelArt(scene);
  generateProjectilesAndFx(scene);
  generateV06Textures(scene);
}

/* ============================================================================
 * 1. PISOS CAMINABLES PIXEL ART (Superficie clara, plana y de bajo contraste
 *    interno para distinguirse al instante de los muros elevados oscuros)
 * ============================================================================ */
function generateBiomeFloors(scene: Phaser.Scene): void {
  // Bioma 1: Chavín (Piedra caliza/granito claro desgastado — claramente caminable)
  for (let v = 0; v < 4; v++) {
    buildWalkableFloorTile(scene, `floor_b1_${v}`, v, {
      joint: '#414656',
      baseA: '#505669',
      baseB: '#565d72',
      hi: '#626980',
      pebble: '#454a59',
      moss: '#486e58'
    });
  }

  // Bioma 2: Mochica / Paracas (Arenisca ocre cálida y luminosa)
  for (let v = 0; v < 4; v++) {
    buildWalkableFloorTile(scene, `floor_b2_${v}`, v + 4, {
      joint: '#5e4c3b',
      baseA: '#75604c',
      baseB: '#7d6752',
      hi: '#8c755e',
      pebble: '#665341',
      moss: '#5c7344'
    });
  }

  // Bioma 3: Inca / Obsidiana (Laja andina gris-cálida pulida, mucho más clara que el muro de basalto negro)
  for (let v = 0; v < 4; v++) {
    buildWalkableFloorTile(scene, `floor_b3_${v}`, v + 8, {
      joint: '#43383e',
      baseA: '#564850',
      baseB: '#5e4f58',
      hi: '#6e5d67',
      pebble: '#4a3d44',
      moss: '#b47b2a'
    });
  }

  // Pisos especiales (igualmente planos, claros y de juntas suaves)
  for (let v = 0; v < 2; v++) {
    buildWalkableFloorTile(scene, `floor_puzzle_${v}`, v + 12, {
      joint: '#39485e',
      baseA: '#485a75',
      baseB: '#4f6380',
      hi: '#5d7394',
      pebble: '#3f5069',
      moss: '#38bdf8'
    });
    buildWalkableFloorTile(scene, `floor_sanctuary_${v}`, v + 14, {
      joint: '#344d43',
      baseA: '#436155',
      baseB: '#4a6b5e',
      hi: '#587d6e',
      pebble: '#3a544a',
      moss: '#34d399'
    });
    buildWalkableFloorTile(scene, `floor_secret_${v}`, v + 16, {
      joint: '#3f3452',
      baseA: '#504366',
      baseB: '#574970',
      hi: '#665682',
      pebble: '#453959',
      moss: '#c084fc'
    });
    buildWalkableFloorTile(scene, `floor_boss_${v}`, v + 18, {
      joint: '#4a3038',
      baseA: '#5e3e48',
      baseB: '#66444f',
      hi: '#75505c',
      pebble: '#52353e',
      moss: '#9f4254'
    });
  }

  // Alfombra tejida ceremonial Mochica/Paracas (264x168 px -> 132x84 texels)
  const rug = new PixelCanvas(132, 84, 2);
  for (let y = 4; y < 80; y += 2) {
    rug.rect(0, y, 3, 1, '#d6b88d');
    rug.rect(129, y, 3, 1, '#d6b88d');
  }
  rug.rect(3, 2, 126, 80, '#241519');
  rug.rect(4, 3, 124, 78, '#8c2d23');
  rug.frame(6, 5, 120, 74, '#e0a94f');
  rug.frame(8, 7, 116, 70, '#2a6f68');
  rug.rect(10, 9, 112, 66, '#5c1f24');
  for (let x = 12; x < 116; x += 8) {
    rug.rect(x, 10, 4, 3, '#e0a94f');
    rug.rect(x + 1, 13, 2, 2, '#2dd4bf');
    rug.rect(x, 71, 4, 3, '#e0a94f');
    rug.rect(x + 1, 69, 2, 2, '#2dd4bf');
  }
  rug.frame(16, 17, 100, 50, '#d97706');
  rug.rect(18, 19, 96, 46, '#4a2939');
  rug.commit(scene, 'rug_ceremonial');

  // Tarima de piedra 3/4 (Dais central bajo cofres / altares)
  const dais = new PixelCanvas(72, 54, 2);
  dais.rect(2, 6, 68, 46, SHAD);
  dais.rect(2, 2, 68, 48, OUT);
  dais.rect(3, 3, 66, 40, '#9c7c58');
  dais.rect(4, 4, 64, 2, '#bfa07a');
  dais.rect(3, 43, 66, 6, '#5e4833');
  dais.hline(3, 68, 42, '#3b2c1e');
  dais.vline(22, 43, 48, '#3b2c1e');
  dais.vline(50, 43, 48, '#3b2c1e');
  dais.commit(scene, 'dais_stone');
}

function buildWalkableFloorTile(
  scene: Phaser.Scene,
  key: string,
  seedIdx: number,
  pal: {
    joint: string;
    baseA: string;
    baseB: string;
    hi: string;
    pebble: string;
    moss: string;
  }
): void {
  const c = new PixelCanvas(32, 32, 2);
  // Fondo continuo suave (sin líneas negras duras para que nunca parezca bloque sólido)
  c.rect(0, 0, 32, 32, seedIdx % 2 === 0 ? pal.baseA : pal.baseB);

  const splitY = seedIdx % 2 === 0 ? 15 : 17;
  const splitTopX = seedIdx % 3 === 0 ? 18 : 13;
  const splitBotX = seedIdx % 3 === 0 ? 10 : 20;

  // Juntas suaves de pavimento caminable (1 texel sutil + leve luz superior)
  c.hline(0, 31, 0, pal.joint);
  c.hline(0, 31, splitY, pal.joint);
  c.hline(1, 30, splitY + 1, pal.hi);
  c.vline(splitTopX, 0, splitY, pal.joint);
  c.vline(splitBotX, splitY, 31, pal.joint);
  c.vline(0, 0, 31, pal.joint);

  // Pequeños detalles de desgaste planos en el suelo
  const pxX = 5 + ((seedIdx * 7) % 20);
  const pxY = 4 + ((seedIdx * 5) % 22);
  c.px(pxX, pxY, pal.pebble);
  c.px(pxX + 1, pxY, pal.hi);

  if (seedIdx % 3 === 0) {
    c.px(splitTopX + 1, splitY - 1, pal.moss);
    c.px(splitTopX + 2, splitY, pal.moss);
  }

  c.commit(scene, key);
}

/* ============================================================================
 * 2. MUROS PERIMETRALES MACIZOS Y DIRECCIONALES (MUY OSCUROS + BORDE ELEVADO
 *    BRILLANTE HACIA EL INTERIOR PARA SEPARACIÓN TOTAL PARED vs. PISO)
 * ============================================================================ */
function generateBiomeWalls(scene: Phaser.Scene): void {
  // Bioma 1: Chavín (Muralla oscura de basalto azulado con borde interior de piedra clara tallada)
  buildDirectionalWallSet(scene, 'b1', {
    voidRim: '#09070f',
    roofDark: '#161622',
    roofMid: '#212233',
    brickLine: '#11111a',
    curbBright: '#a5b4fc',
    curbGold: '#cbd5e1',
    faceMid: '#282a3d',
    faceDark: '#171824',
    friezeBg: '#192230',
    friezeA: '#2dd4bf',
    friezeB: '#94a3b8'
  });

  // Bioma 2: Mochica (Muralla de adobe terracota profundo + cornisa interior dorada/crema)
  buildDirectionalWallSet(scene, 'b2', {
    voidRim: '#0d0807',
    roofDark: '#261610',
    roofMid: '#3b2319',
    brickLine: '#1c0f0a',
    curbBright: '#f5d096',
    curbGold: '#eab308',
    faceMid: '#6e3d28',
    faceDark: '#3d2014',
    friezeBg: '#992f22',
    friezeA: '#fde68a',
    friezeB: '#2dd4bf'
  });

  // Bioma 3: Inca / Obsidiana (Muralla de obsidiana negra + borde interior de oro imperial)
  buildDirectionalWallSet(scene, 'b3', {
    voidRim: '#080508',
    roofDark: '#140e14',
    roofMid: '#1f1620',
    brickLine: '#0c080c',
    curbBright: '#fde047',
    curbGold: '#f59e0b',
    faceMid: '#2b1d28',
    faceDark: '#170f16',
    friezeBg: '#451a23',
    friezeA: '#facc15',
    friezeB: '#f97316'
  });

  // Respaldo genérico `wall_block`
  const fallback = new PixelCanvas(32, 32, 2);
  fallback.rect(0, 0, 32, 32, '#181824');
  fallback.frame(0, 0, 32, 32, OUT);
  fallback.frame(2, 2, 28, 28, '#94a3b8');
  fallback.commit(scene, 'wall_block');

  // Muro Agrietado Secreto (muy oscuro como las murallas, con grietas doradas incandescentes)
  const cracked = new PixelCanvas(32, 32, 2);
  cracked.rect(0, 0, 32, 32, OUT);
  cracked.rect(1, 1, 30, 30, '#1e1726');
  cracked.frame(2, 2, 28, 28, '#eab308');
  cracked.rect(4, 4, 24, 24, '#291f33');
  const crackPts: [number, number, string][] = [
    [15, 3, OUT], [14, 5, '#fde047'], [14, 7, '#fbbf24'], [13, 9, OUT],
    [15, 10, '#fde047'], [16, 12, '#fbbf24'], [17, 14, OUT],
    [15, 15, '#fde047'], [14, 17, '#fbbf24'], [13, 19, OUT],
    [15, 21, '#fde047'], [16, 23, '#fbbf24'], [14, 26, '#fde047'],
    [11, 13, '#fbbf24'], [12, 14, OUT], [19, 14, '#fbbf24'], [20, 15, OUT]
  ];
  for (const [x, y, col] of crackPts) {
    cracked.rect(x, y, 2, 2, col);
    cracked.px(x - 1, y, OUT);
  }
  cracked.commit(scene, 'wall_cracked');
}

function buildDirectionalWallSet(
  scene: Phaser.Scene,
  suffix: string,
  pal: {
    voidRim: string;
    roofDark: string;
    roofMid: string;
    brickLine: string;
    curbBright: string;
    curbGold: string;
    faceMid: string;
    faceDark: string;
    friezeBg: string;
    friezeA: string;
    friezeB: string;
  }
): void {
  const fillRoofMasonry = (c: PixelCanvas) => {
    c.rect(0, 0, 32, 32, pal.roofDark);
    c.rect(1, 1, 30, 30, pal.roofMid);
    // Hiladas de bloques pesados oscuros en el techo de la muralla
    c.hline(0, 31, 10, pal.brickLine);
    c.hline(0, 31, 21, pal.brickLine);
    c.vline(15, 0, 10, pal.brickLine);
    c.vline(7, 10, 21, pal.brickLine);
    c.vline(23, 10, 21, pal.brickLine);
    c.vline(15, 21, 31, pal.brickLine);
  };

  // 1) MURO NORTE 3/4 (Techo oscuro arriba + Cornisa brillante + Pared vertical + Zócalo pesado)
  const buildNorth = (key: string, withMural: boolean) => {
    const c = new PixelCanvas(32, 32, 2);
    c.rect(0, 0, 32, 9, pal.roofDark);
    c.hline(0, 31, 0, pal.voidRim);
    c.hline(0, 31, 1, pal.voidRim);
    c.rect(0, 2, 32, 6, pal.roofMid);
    c.vline(15, 2, 8, pal.brickLine);

    // Cornisa elevada brillante que separa techo del frente 3/4
    c.hline(0, 31, 8, OUT);
    c.hline(0, 31, 9, pal.curbBright);
    c.hline(0, 31, 10, pal.curbGold);
    c.hline(0, 31, 11, OUT);

    // Pared frontal vertical 3/4 (y=12..27)
    c.rect(0, 12, 32, 16, pal.faceMid);
    c.hline(0, 31, 19, pal.faceDark);
    c.vline(10, 12, 19, pal.faceDark);
    c.vline(22, 12, 19, pal.faceDark);
    c.vline(5, 19, 27, pal.faceDark);
    c.vline(18, 19, 27, pal.faceDark);

    if (withMural) {
      c.rect(4, 13, 24, 13, pal.friezeBg);
      c.frame(4, 13, 24, 13, pal.friezeA);
      c.rect(11, 16, 10, 7, pal.friezeB);
      c.rect(14, 18, 4, 3, pal.friezeA);
    }

    // Zócalo grueso de base donde el muro toca el piso caminable (y=28..31)
    c.hline(0, 31, 28, pal.curbGold);
    c.rect(0, 29, 32, 2, pal.faceDark);
    c.hline(0, 31, 31, OUT);
    c.commit(scene, key);
  };

  buildNorth(`wall_top_${suffix}`, false);
  buildNorth(`wall_mural_${suffix}`, true);

  // 2) MURO SUR (Borde brillante arriba mirando al piso caminable + caída al vacío abajo)
  const south = new PixelCanvas(32, 32, 2);
  fillRoofMasonry(south);
  south.hline(0, 31, 0, OUT);
  south.hline(0, 31, 1, pal.curbBright);
  south.hline(0, 31, 2, pal.curbGold);
  south.hline(0, 31, 3, OUT);
  south.rect(0, 28, 32, 4, pal.voidRim);
  south.commit(scene, `wall_south_${suffix}`);

  // 3) MURO OESTE (Borde brillante a la derecha mirando al piso caminable)
  const west = new PixelCanvas(32, 32, 2);
  fillRoofMasonry(west);
  west.vline(31, 0, 31, OUT);
  west.vline(30, 0, 31, pal.curbBright);
  west.vline(29, 0, 31, pal.curbGold);
  west.vline(28, 0, 31, OUT);
  west.rect(0, 0, 4, 32, pal.voidRim);
  west.commit(scene, `wall_west_${suffix}`);

  // 4) MURO ESTE (Borde brillante a la izquierda mirando al piso caminable)
  const east = new PixelCanvas(32, 32, 2);
  fillRoofMasonry(east);
  east.vline(0, 0, 31, OUT);
  east.vline(1, 0, 31, pal.curbBright);
  east.vline(2, 0, 31, pal.curbGold);
  east.vline(3, 0, 31, OUT);
  east.rect(28, 0, 4, 32, pal.voidRim);
  east.commit(scene, `wall_east_${suffix}`);

  // 5) LAS 4 ESQUINAS DE MURALLA (Pilares esquineros macizos)
  const makeCorner = (key: string, cx: 'W' | 'E', cy: 'N' | 'S') => {
    const cr = new PixelCanvas(32, 32, 2);
    fillRoofMasonry(cr);
    cr.frame(5, 5, 22, 22, pal.curbGold);
    cr.rect(7, 7, 18, 18, pal.roofDark);
    if (cx === 'W') cr.rect(0, 0, 4, 32, pal.voidRim);
    if (cx === 'E') cr.rect(28, 0, 4, 32, pal.voidRim);
    if (cy === 'N') cr.rect(0, 0, 32, 3, pal.voidRim);
    if (cy === 'S') cr.rect(0, 28, 32, 4, pal.voidRim);
    // Esquina interior brillante que conecta los dos bordillos
    const ix = cx === 'W' ? 29 : 1;
    const iy = cy === 'N' ? 29 : 1;
    cr.rect(ix, iy, 2, 2, pal.curbBright);
    cr.commit(scene, key);
  };

  makeCorner(`wall_nw_${suffix}`, 'W', 'N');
  makeCorner(`wall_ne_${suffix}`, 'E', 'N');
  makeCorner(`wall_sw_${suffix}`, 'W', 'S');
  makeCorner(`wall_se_${suffix}`, 'E', 'S');
  // Compatibilidad con `wall_side_*`
  south.commit(scene, `wall_side_${suffix}`);
}

/* ============================================================================
 * 3. PUERTAS ESPECIALES ESTILO ISAAC EN PIXEL ART 3/4
 * ============================================================================ */
/** Adornos sobre el marco de cada puerta especial (el tipo sale de ROOM_KIND_STYLE). */
const DOOR_ORNAMENTS: Record<Exclude<DoorOrnament, 'SECRET'>, (c: PixelCanvas) => void> = {
  BOSS: (c) => {
    c.disc(16, 6, 4, '#f43f5e');
    c.px(11, 3, '#fecdd3');
    c.px(12, 4, '#fecdd3');
    c.px(21, 3, '#fecdd3');
    c.px(20, 4, '#fecdd3');
    c.px(14, 6, OUT);
    c.px(18, 6, OUT);
    c.px(15, 9, OUT);
    c.px(17, 9, OUT);
  },
  PUZZLE: (c) => {
    c.rect(2, 9, 2, 3, '#38bdf8');
    c.rect(2, 16, 2, 3, '#38bdf8');
    c.rect(28, 9, 2, 3, '#38bdf8');
    c.rect(28, 16, 2, 3, '#38bdf8');
    c.rect(14, 2, 4, 3, '#7dd3fc');
  },
  SANCTUARY: (c) => {
    c.rect(14, 2, 4, 4, '#4ade80');
    c.px(15, 3, '#fef08a');
    c.px(16, 3, '#fef08a');
  },
  TREASURE: (c) => {
    c.rect(13, 2, 6, 3, '#fef08a');
  }
};

/** Corona dentro de la puerta abierta del tesoro. */
function drawTreasureCrown(c: PixelCanvas): void {
  const crownRows = [
    'K....K....K',
    'KY..KYK..YK',
    'KYYYYYYYYYK',
    '.KYYBYYRYY.',
    '.KKKKKKKKK.'
  ];
  c.drawArt(10, 11, crownRows, {
    K: '#b45309',
    Y: '#facc15',
    B: '#2dd4bf',
    R: '#ef4444'
  });
}

/** La Sala Secreta no tiene marco: es un boquete oscuro en el muro. */
function drawSecretHole(c: PixelCanvas): void {
  c.rect(0, 0, 32, 32, '#1b1424');
  c.frame(1, 1, 30, 30, '#eab308');
  c.disc(16, 17, 11, OUT);
  c.disc(16, 18, 9, '#07050a');
  c.px(10, 10, '#fbbf24');
  c.px(22, 11, '#fbbf24');
  c.px(8, 20, '#fbbf24');
}

function generateDoorsPixelArt(scene: Phaser.Scene): void {
  const buildDoor = (
    key: string,
    stoneMid: string,
    stoneHi: string,
    trimHex: string,
    locked: boolean,
    ornament?: DoorOrnament
  ) => {
    const c = new PixelCanvas(32, 32, 2);
    if (ornament === 'SECRET') {
      drawSecretHole(c);
      c.commit(scene, key);
      return;
    }

    c.rect(0, 0, 32, 32, OUT);
    c.rect(1, 1, 30, 30, stoneMid);
    c.frame(1, 1, 30, 30, stoneHi);
    c.rect(5, 4, 22, 27, trimHex);
    c.rect(7, 6, 18, 25, locked ? '#24191e' : '#09060d');

    if (locked) {
      for (let x = 9; x <= 21; x += 4) {
        c.rect(x, 6, 2, 24, '#94a3b8');
        c.vline(x, 6, 29, '#cbd5e1');
      }
      c.rect(7, 15, 18, 3, '#64748b');
    } else if (ornament === 'TREASURE') {
      drawTreasureCrown(c);
    }

    if (ornament) DOOR_ORNAMENTS[ornament](c);
    c.commit(scene, key);
  };

  const d = DEFAULT_DOOR;
  buildDoor('door_open', d.stoneMid, d.stoneHi, d.trimOpen, false);
  buildDoor('door_closed', d.stoneMid, d.stoneHi, d.trimClosed, true);
  // v0.8.4: una puerta especial por cada tipo de sala que la declare en ROOM_KIND_STYLE
  for (const style of Object.values(ROOM_KIND_STYLE)) {
    const door = style.door;
    if (!door) continue;
    buildDoor(`door_${door.id}_open`, door.stoneMid, door.stoneHi, door.trimOpen, false, door.ornament);
    if (door.hasClosed) {
      buildDoor(`door_${door.id}_closed`, door.stoneMid, door.stoneHi, door.trimClosed, true, door.ornament);
    }
  }
}

/* ============================================================================
 * 4. PROPS, COFRES, ROCAS, ARBUSTOS, TRAMPILLA Y BRASEROS PIXEL ART
 * ============================================================================ */
function generatePropsPixelArt(scene: Phaser.Scene): void {
  const trap = new PixelCanvas(32, 32, 2);
  trap.rect(2, 2, 28, 28, OUT);
  trap.rect(3, 3, 26, 26, '#5c4d42');
  trap.frame(3, 3, 26, 26, '#d6b88d');
  trap.rect(6, 6, 20, 20, '#07050a');
  trap.frame(5, 5, 22, 22, '#2b221c');
  trap.rect(11, 6, 2, 20, '#92400e');
  trap.rect(19, 6, 2, 20, '#92400e');
  trap.vline(11, 6, 25, '#d97706');
  trap.vline(19, 6, 25, '#d97706');
  for (let ry = 9; ry <= 23; ry += 4) {
    trap.rect(13, ry, 6, 2, '#b45309');
    trap.hline(13, 18, ry, '#fbbf24');
  }
  trap.commit(scene, 'trapdoor_open');

  for (let frame = 0; frame < 2; frame++) {
    const br = new PixelCanvas(24, 24, 2);
    br.ellipse(12, 20, 8, 3, SHAD, true);
    br.rect(6, 15, 12, 6, '#6e5745');
    br.hline(6, 17, 15, '#94775f');
    br.rect(8, 17, 8, 3, '#47372b');
    br.rect(5, 11, 14, 4, '#334155');
    br.hline(5, 18, 11, '#64748b');
    br.disc(12, 9, 5, '#ea580c');
    br.disc(12, 9, 3.5, '#facc15');
    br.disc(12, 10, 2, '#fef9c3');
    br.px(frame === 0 ? 11 : 13, 3, '#f97316');
    br.px(12, 4, '#fde047');
    br.px(frame === 0 ? 9 : 15, 5, '#ea580c');
    br.outline(OUT, [SHAD]);
    br.commit(scene, frame === 0 ? 'torch_prop' : 'torch_prop_alt');
  }

  for (let frame = 0; frame < 2; frame++) {
    const wt = new PixelCanvas(16, 20, 2);
    wt.rect(7, 11, 2, 6, '#78350f');
    wt.rect(5, 9, 6, 3, '#475569');
    wt.disc(8, 6, 3.5, '#f97316');
    wt.disc(8, 7, 2.2, '#fde047');
    wt.px(frame === 0 ? 7 : 9, 2, '#fb923c');
    wt.px(8, 3, '#fef9c3');
    wt.outline(OUT);
    wt.commit(scene, `wall_torch_${frame}`);
  }

  const pot = new PixelCanvas(20, 20, 2);
  pot.ellipse(10, 17, 6, 2.5, SHAD, true);
  pot.disc(10, 12, 5.5, '#9a442e');
  pot.disc(9, 11, 4, '#c2593f');
  pot.rect(7, 5, 6, 3, '#b54f36');
  pot.hline(6, 13, 5, '#e2b887');
  pot.hline(6, 13, 12, '#e2b887');
  pot.px(8, 9, '#f5d0a9');
  pot.outline(OUT, [SHAD]);
  pot.commit(scene, 'pot_prop');

  const sanct = new PixelCanvas(32, 32, 2);
  sanct.ellipse(16, 28, 11, 3.5, SHAD, true);
  sanct.rect(9, 21, 14, 7, '#64748b');
  sanct.rect(7, 16, 18, 5, '#eab308');
  sanct.hline(7, 24, 16, '#fef08a');
  sanct.disc(16, 11, 6.5, '#10b981');
  sanct.disc(16, 12, 4.5, '#4ade80');
  sanct.disc(16, 13, 2.5, '#ecfccb');
  sanct.px(15, 3, '#34d399');
  sanct.px(17, 4, '#6ee7b7');
  sanct.outline(OUT, [SHAD]);
  sanct.commit(scene, 'sanctuary_fountain');

  const rock = new PixelCanvas(32, 32, 2);
  // v0.8.1: la roca ocupa casi toda la casilla (30×26 px de arte → 60×52 en el mundo)
  // para que lo que se ve coincida con su colisión (ROCK_BODY en PlayScene).
  rock.ellipse(16, 28, 14, 3, SHAD, true);
  const rockRows = [
    '..........HHHHHHHHHH..........',
    '.......HHHHHHHHHHHHHHMM.......',
    '.....HHHHHHHHHHHHHMMMMMMM.....',
    '....HHHHHHHHHHMMMMMMMMMMMD....',
    '...HHHHHHHHMMMMMMMMMMMMMMMD...',
    '..HHHHHHHMMMMMMMMMMMMMMMMMDD..',
    '..HHHHHMMMMMMCMMMMMMMMMMMMMD..',
    '.HHHHHMMMMMMCCMMMMMMMMMMMMMDD.',
    '.HHHHMMMMMMCCMMMMMMMMMMMMMMDD.',
    '.HHHMMMMMMMMMMMMMMMMMMMMMMMDD.',
    'HHHHMMMMMMMMMMMMMMMMMMMCMMMDDD',
    'HHHMMMMMMMMMMMMMMMMMMMCCMMMDDD',
    'HHHMMMMMMMMMMMMMMMMMMCCMMMMDDD',
    'HHMMMMMMMMMMMMMMMMMMMMMMMMDDDD',
    'HHMMMMMMMCMMMMMMMMMMMMMMMMDDDD',
    'HMMMMMMMCCMMMMMMMMMMMMMMMDDDDD',
    'HMMMMMMMMMMMMMMMMMMMMMMMMDDDDD',
    'DMMMMMMMMMMMMMMMMMMMMMMMDDDDDD',
    'DDMMMMMMMMMMMMMMMMMMMMMDDDDDDD',
    'DDDMMMMMMMMMMMMMMMMMMMDDDDDDDD',
    'DDDDDMMMMMMMMMMMMMMMDDDDDDDDDD',
    '.DDDDDDDMMMMMMMMMDDDDDDDDDDDD.',
    '.DDDDDDDDDDDDDDDDDDDDDDDDDDDD.',
    '..DDDDDDDDDDDDDDDDDDDDDDDDDD..',
    '....DDDDDDDDDDDDDDDDDDDDDD....',
    '.......DDDDDDDDDDDDDDDD.......'
  ];
  rock.drawArt(1, 2, rockRows, {
    H: '#cbd5e1',
    M: '#64748b',
    D: '#1e293b',
    C: '#0f172a'
  });
  rock.px(5, 22, '#4d7c0f');
  rock.px(6, 23, '#65a30d');
  rock.px(23, 24, '#4d7c0f');
  rock.outline(OUT, [SHAD]);
  rock.commit(scene, 'obstacle_rock');
  rock.commit(scene, 'obstacle_rock_0');
  // v0.15.1: piezas para rocas juntas (una por combinación de vecinas)
  for (let mask = 1; mask < 16; mask++) joinedRock(mask).commit(scene, `obstacle_rock_${mask}`);

  const spikes = new PixelCanvas(32, 32, 2);
  spikes.rect(2, 2, 28, 28, OUT);
  spikes.rect(3, 3, 26, 26, '#3b1d1a');
  spikes.frame(3, 3, 26, 26, '#9a442e');
  spikes.rect(5, 5, 22, 22, '#1c0d0e');
  const spikeCenters = [
    [9, 10], [16, 10], [23, 10],
    [9, 17], [16, 17], [23, 17],
    [9, 24], [16, 24], [23, 24]
  ];
  for (const [sx, sy] of spikeCenters) {
    spikes.rect(sx - 2, sy - 1, 5, 2, '#ea580c');
    spikes.rect(sx - 1, sy - 3, 3, 2, '#f97316');
    spikes.px(sx, sy - 5, '#fef08a');
    spikes.px(sx, sy - 4, '#fde047');
  }
  spikes.commit(scene, 'hazard_spikes');

  const bushAlive = new PixelCanvas(32, 32, 2);
  bushAlive.ellipse(16, 26, 12, 4, SHAD, true);
  bushAlive.disc(11, 18, 6.5, '#14532d');
  bushAlive.disc(21, 18, 6.5, '#14532d');
  bushAlive.disc(16, 14, 7.5, '#166534');
  bushAlive.disc(14, 12, 5, '#22c55e');
  bushAlive.disc(20, 16, 4.5, '#16a34a');
  bushAlive.disc(10, 16, 4, '#22c55e');
  const berries = [
    [11, 14], [17, 10], [21, 16], [14, 19], [18, 20]
  ];
  for (const [bx, by] of berries) {
    bushAlive.rect(bx, by, 2, 2, '#38bdf8');
    bushAlive.px(bx, by, '#fef9c3');
  }
  bushAlive.outline(OUT, [SHAD]);
  bushAlive.commit(scene, 'bush_alive');

  const bushDead = new PixelCanvas(32, 32, 2);
  bushDead.ellipse(16, 26, 10, 3, SHAD, true);
  const branches: [number, number][] = [
    [16, 25], [16, 24], [16, 23], [15, 22], [14, 21], [13, 19], [11, 17], [9, 15],
    [14, 20], [14, 17], [13, 14],
    [17, 22], [18, 20], [20, 18], [22, 16], [23, 14],
    [18, 19], [18, 16], [19, 13]
  ];
  for (const [bx, by] of branches) {
    bushDead.rect(bx, by, 2, 2, '#6b5b4f');
    bushDead.px(bx, by, '#8c7869');
  }
  bushDead.outline(OUT, [SHAD]);
  bushDead.commit(scene, 'bush_dead');

  const buildChest = (key: string, woodMid: string, gold: string, gem: string, state: 'LOCKED' | 'UNLOCKED' | 'OPEN') => {
    const ch = new PixelCanvas(32, 32, 2);
    ch.ellipse(16, 27, 12, 3.5, SHAD, true);
    if (state === 'OPEN') {
      ch.rect(6, 7, 20, 7, woodMid);
      ch.frame(6, 7, 20, 7, gold);
      ch.rect(7, 13, 18, 4, '#fef08a');
      ch.rect(9, 14, 14, 2, '#38bdf8');
      ch.rect(6, 16, 20, 10, woodMid);
      ch.frame(6, 16, 20, 10, gold);
      ch.vline(11, 16, 25, gold);
      ch.vline(20, 16, 25, gold);
    } else {
      ch.rect(6, 9, 20, 17, woodMid);
      ch.frame(6, 9, 20, 17, gold);
      ch.hline(6, 25, 16, OUT);
      ch.hline(6, 25, 17, gold);
      ch.rect(10, 9, 3, 17, gold);
      ch.rect(19, 9, 3, 17, gold);
      ch.rect(11, 11, 2, 2, gem);
      ch.rect(19, 11, 2, 2, gem);
      ch.rect(11, 20, 2, 2, gem);
      ch.rect(19, 20, 2, 2, gem);
      ch.rect(14, 15, 4, 5, state === 'LOCKED' ? '#94a3b8' : '#fef08a');
      ch.px(15, 17, OUT);
    }
    ch.outline(OUT, [SHAD]);
    ch.commit(scene, key);
  };

  buildChest('chest_locked', '#475569', '#94a3b8', '#64748b', 'LOCKED');
  buildChest('chest_unlocked', '#854d27', '#facc15', '#2dd4bf', 'UNLOCKED');
  buildChest('chest_open', '#78350f', '#fde047', '#2dd4bf', 'OPEN');

  const ped = new PixelCanvas(26, 26, 2);
  ped.ellipse(13, 23, 9, 2.5, SHAD, true);
  ped.rect(5, 5, 16, 17, '#64748b');
  ped.rect(6, 6, 14, 10, '#94a3b8');
  ped.frame(5, 5, 16, 17, '#cbd5e1');
  ped.rect(8, 8, 10, 6, '#334155');
  ped.outline(OUT, [SHAD]);
  ped.commit(scene, 'pedestal_movable');

  // Pilar monolítico de piedra tallada para leer el enunciado en salas de acertijo
  const probPillar = new PixelCanvas(28, 34, 2);
  probPillar.ellipse(14, 30, 10, 3, SHAD, true);
  // Base escalonada de piedra
  probPillar.rect(5, 25, 18, 5, '#475569');
  probPillar.hline(5, 22, 25, '#94a3b8');
  // Fuste del pilar
  probPillar.rect(7, 6, 14, 20, '#64748b');
  probPillar.frame(7, 6, 14, 20, '#cbd5e1');
  probPillar.rect(6, 5, 16, 3, '#94a3b8');
  probPillar.hline(6, 21, 5, '#e2e8f0');
  // Placa dorada / pergamino grabado en el frente del pilar
  probPillar.rect(9, 9, 10, 12, '#fef3c7');
  probPillar.frame(9, 9, 10, 12, '#d97706');
  probPillar.hline(11, 16, 12, '#92400e');
  probPillar.hline(11, 16, 15, '#92400e');
  probPillar.hline(11, 15, 18, '#92400e');
  probPillar.outline(OUT, [SHAD]);
  probPillar.commit(scene, 'puzzle_problem_pillar');

  const stand = new PixelCanvas(28, 28, 2);
  stand.ellipse(14, 25, 9, 2.5, SHAD, true);
  stand.rect(11, 15, 6, 9, '#78350f');
  stand.rect(9, 22, 10, 3, '#92400e');
  stand.rect(5, 6, 18, 11, '#b45309');
  stand.rect(6, 7, 8, 9, '#fef3c7');
  stand.rect(15, 7, 7, 9, '#fde68a');
  stand.vline(14, 7, 15, '#92400e');
  stand.hline(7, 12, 9, '#92400e');
  stand.hline(7, 12, 12, '#92400e');
  stand.hline(16, 20, 9, '#92400e');
  stand.hline(16, 20, 12, '#92400e');
  stand.outline(OUT, [SHAD]);
  stand.commit(scene, 'codex_stand');

  const sw = new PixelCanvas(22, 9, 2);
  sw.rect(1, 3, 4, 3, '#92400e');
  sw.px(0, 4, '#facc15');
  sw.rect(5, 1, 2, 7, '#facc15');
  sw.rect(7, 3, 12, 3, '#cbd5e1');
  sw.hline(7, 19, 3, '#f8fafc');
  sw.px(19, 4, '#f8fafc');
  sw.px(20, 4, '#ffffff');
  sw.outline(OUT);
  sw.commit(scene, 'sword_pixel');
}

/* ============================================================================
 * 5. CABALLERO Y ENEMIGOS PIXEL ART (2 FRAMES)
 * ============================================================================ */
/**
 * v0.15.1 (mejoras4): pieza de una roca con vecinas. `mask` dice en qué lados hay otra roca
 * pegada (N = 1, E = 2, S = 4, O = 8, igual que `rockTiles` en `sim/room/terrain.ts`). En esos
 * lados la piedra llega hasta el borde de la baldosa y no lleva contorno, luz ni sombra, así que
 * las piezas juntas se leen como una sola roca grande. Mismos colores y medidas que la roca suelta.
 */
function joinedRock(mask: number): PixelCanvas {
  const N = (mask & 1) !== 0;
  const E = (mask & 2) !== 0;
  const S = (mask & 4) !== 0;
  const W = (mask & 8) !== 0;
  const L = W ? 0 : 1;
  const R = E ? 31 : 30;
  const T = N ? 0 : 2;
  const B = S ? 31 : 27;
  const RT = 8; // redondeo de las esquinas de arriba
  const RB = 7; // y de las de abajo
  const outCorner = (x: number, y: number, cx: number, cy: number, r: number): boolean =>
    Math.hypot(x - cx, y - cy) > r + 0.35;
  // ¿Es piedra? Fuera de la baldosa por un lado con vecina, también (sigue la otra roca).
  const solid = (x: number, y: number): boolean => {
    if (x < 0 && W) x = 0;
    if (x > 31 && E) x = 31;
    if (y < 0 && N) y = 0;
    if (y > 31 && S) y = 31;
    if (x < L || x > R || y < T || y > B) return false;
    if (!N && !W && x < L + RT && y < T + RT && outCorner(x, y, L + RT, T + RT, RT)) return false;
    if (!N && !E && x > R - RT && y < T + RT && outCorner(x, y, R - RT, T + RT, RT)) return false;
    if (!S && !W && x < L + RB && y > B - RB && outCorner(x, y, L + RB, B - RB, RB)) return false;
    if (!S && !E && x > R - RB && y > B - RB && outCorner(x, y, R - RB, B - RB, RB)) return false;
    return true;
  };
  const freeWithin = (x: number, y: number, dx: number, dy: number, n: number): boolean => {
    for (let k = 1; k <= n; k++) if (!solid(x + dx * k, y + dy * k)) return true;
    return false;
  };

  const c = new PixelCanvas(32, 32, 2);
  // Sombra en el suelo solo bajo la parte de abajo de la roca
  if (!S) {
    for (let y = 28; y <= 30; y++) {
      for (let x = W ? 0 : 3; x <= (E ? 31 : 28); x++) if ((x + y) % 2 === 0) c.px(x, y, SHAD);
    }
  }
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      if (!solid(x, y)) continue;
      let col = '#64748b';
      if (freeWithin(x, y, 0, 1, 6) || (freeWithin(x, y, 0, 1, 7) && (x + y) % 2 === 0)) col = '#1e293b';
      else if (freeWithin(x, y, 1, 0, 2) || (freeWithin(x, y, 1, 0, 3) && y % 2 === 0)) col = '#1e293b';
      else if (freeWithin(x, y, 0, -1, 2) || freeWithin(x, y, -1, 0, 2)) col = '#cbd5e1';
      c.px(x, y, col);
    }
  }
  // Grietas y musgo (solo donde caen sobre la piedra del color que corresponde)
  const crack = (x: number, y: number): void => {
    if (c.getPx(x, y) === '#64748b') c.px(x, y, '#0f172a');
  };
  [[13, 8], [13, 9], [12, 10], [12, 11], [24, 12], [23, 13], [23, 14], [10, 16], [9, 17]].forEach(([x, y]) => crack(x, y));
  if (N && S) [[18, 1], [18, 2], [17, 3]].forEach(([x, y]) => crack(x, y));
  if (E && W) [[3, 13], [4, 14]].forEach(([x, y]) => crack(x, y));
  if (!S) {
    if (c.getPx(5, 22) === '#1e293b') c.px(5, 22, '#4d7c0f');
    if (c.getPx(6, 23) === '#1e293b') c.px(6, 23, '#65a30d');
  }
  c.outline(OUT, [SHAD]);
  return c;
}

function generateCharactersAndEnemiesPixelArt(scene: Phaser.Scene): void {
  for (let frame = 0; frame < 2; frame++) {
    const k = new PixelCanvas(24, 24, 2);
    k.ellipse(12, 21, 7, 2.5, SHAD, true);
    const legShift = frame === 0 ? 0 : 1;
    const knightRows = [
      '........RRRR........',
      '.......RRRRRR.......',
      '......RRHHHH........',
      '......HHHHHHHH......',
      '......HHVVVVHH......',
      '......HHSSSSHH......',
      '.....CCAAAAAACC.....',
      '....CCCAAAAAACCC....',
      '...CCCCAAYYAACCCC...',
      '...CCCCAAAAAACCCC...',
      '....CCCBBBBBBCCC....',
      '....CC.LL..LL.CC....'
    ];
    k.drawArt(2, 5, knightRows, {
      R: '#dc2626',
      H: '#cbd5e1',
      V: '#1e293b',
      S: '#fde68a',
      C: '#b91c1c',
      A: '#94a3b8',
      Y: '#facc15',
      B: '#475569',
      L: '#cbd5e1'
    });
    k.rect(9, 17 + legShift, 2, 3, '#334155');
    k.rect(13, 18 - legShift, 2, 3, '#334155');
    k.outline(OUT, [SHAD]);
    k.commit(scene, frame === 0 ? 'player_knight' : 'player_knight_walk');
  }

  for (let frame = 0; frame < 2; frame++) {
    const b = new PixelCanvas(22, 22, 2);
    b.ellipse(11, 18, 7, 2.5, SHAD, true);
    b.rect(6, 2, 2, 4, '#fecaca');
    b.rect(14, 2, 2, 4, '#fecaca');
    b.px(7, 2, '#fef08a');
    b.px(14, 2, '#fef08a');
    b.disc(11, 11, 6, '#991b1b');
    b.disc(10, 10, 4.5, '#dc2626');
    b.vline(11, 6, 16, '#450a0a');
    b.px(8, 7, '#fde047');
    b.px(14, 7, '#fde047');
    b.px(9, 9, '#fca5a5');
    const dy = frame === 0 ? 0 : 1;
    for (const ly of [8, 11, 14]) {
      b.rect(3, ly + dy, 2, 1, '#7f1d1d');
      b.rect(17, ly + (1 - dy), 2, 1, '#7f1d1d');
    }
    b.outline(OUT, [SHAD]);
    b.commit(scene, frame === 0 ? 'enemy_melee' : 'enemy_melee_walk');
  }

  for (let frame = 0; frame < 2; frame++) {
    const e = new PixelCanvas(22, 22, 2);
    e.ellipse(11, 19, 6, 2, SHAD, true);
    const hoverY = frame === 0 ? 9 : 8;
    e.vline(8, hoverY + 5, hoverY + 8, '#581c87');
    e.vline(11, hoverY + 5, hoverY + 9, '#6b21a8');
    e.vline(14, hoverY + 5, hoverY + 8, '#581c87');
    e.disc(11, hoverY, 6, '#7e22ce');
    e.disc(10, hoverY - 1, 4.5, '#a855f7');
    e.ellipse(11, hoverY, 3.5, 2.8, '#faf5ff');
    e.rect(10, hoverY - 2, 2, 5, '#1e1b4b');
    e.px(9, hoverY - 2, '#ffffff');
    e.outline(OUT, [SHAD]);
    e.commit(scene, frame === 0 ? 'enemy_ranged' : 'enemy_ranged_walk');
  }
}

/* ============================================================================
 * 6. LOS 3 JEFES DE PISO EN PIXEL ART DETALLADO (48x48 -> 96x96)
 * ============================================================================ */
function generateBossesPixelArt(scene: Phaser.Scene): void {
  const skull = new PixelCanvas(48, 48, 2);
  skull.ellipse(24, 42, 16, 4.5, SHAD, true);
  skull.disc(24, 28, 14, '#7f1d1d');
  skull.rect(11, 24, 26, 16, '#991b1b');
  skull.frame(11, 24, 26, 16, '#f59e0b');
  skull.vline(19, 24, 39, '#facc15');
  skull.vline(28, 24, 39, '#facc15');
  skull.rect(7, 20, 8, 6, '#b91c1c');
  skull.hline(7, 14, 20, '#facc15');
  skull.rect(33, 20, 8, 6, '#b91c1c');
  skull.hline(33, 40, 20, '#facc15');
  skull.disc(24, 16, 10, '#cbd5e1');
  skull.disc(23, 14, 8, '#f8fafc');
  skull.rect(19, 22, 10, 6, '#e2e8f0');
  skull.rect(19, 15, 4, 4, OUT);
  skull.rect(25, 15, 4, 4, OUT);
  skull.rect(20, 16, 2, 2, '#ef4444');
  skull.rect(26, 16, 2, 2, '#ef4444');
  skull.vline(21, 24, 27, OUT);
  skull.vline(24, 24, 27, OUT);
  skull.vline(27, 24, 27, OUT);
  skull.outline(OUT, [SHAD]);
  skull.commit(scene, 'boss_skull');

  const eclipse = new PixelCanvas(48, 48, 2);
  eclipse.ellipse(24, 42, 16, 4.5, SHAD, true);
  eclipse.disc(24, 13, 11, '#60a5fa');
  eclipse.disc(24, 10, 8, '#000000');
  for (let y = 0; y < 22; y++) {
    for (let x = 0; x < 48; x++) {
      if (eclipse.getPx(x, y) === '#000000') eclipse.px(x, y, null);
    }
  }
  eclipse.rect(12, 21, 24, 18, '#1e3a8a');
  eclipse.frame(12, 21, 24, 18, '#93c5fd');
  eclipse.disc(11, 23, 5, '#1d4ed8');
  eclipse.disc(37, 23, 5, '#1d4ed8');
  eclipse.disc(24, 18, 6.5, '#2563eb');
  eclipse.rect(21, 17, 6, 3, '#0f172a');
  eclipse.px(22, 18, '#38bdf8');
  eclipse.px(25, 18, '#38bdf8');
  eclipse.disc(24, 28, 4.5, '#facc15');
  eclipse.disc(24, 28, 2.5, '#e0f2fe');
  eclipse.outline(OUT, [SHAD]);
  eclipse.commit(scene, 'boss_eclipse');

  const obs = new PixelCanvas(48, 48, 2);
  obs.ellipse(24, 42, 17, 5, SHAD, true);
  obs.rect(11, 6, 4, 10, '#facc15');
  obs.rect(33, 6, 4, 10, '#facc15');
  obs.rect(15, 10, 18, 5, '#eab308');
  obs.rect(9, 19, 30, 20, '#292524');
  obs.frame(9, 19, 30, 20, '#57534e');
  obs.disc(10, 22, 6, '#1c1917');
  obs.disc(38, 22, 6, '#1c1917');
  obs.rect(18, 13, 12, 9, '#1c1917');
  obs.frame(18, 13, 12, 9, '#f59e0b');
  obs.rect(20, 16, 3, 2, '#f97316');
  obs.rect(25, 16, 3, 2, '#f97316');
  obs.vline(24, 22, 36, '#f97316');
  obs.hline(16, 32, 27, '#f97316');
  obs.hline(19, 29, 32, '#facc15');
  obs.px(24, 27, '#fef9c3');
  obs.outline(OUT, [SHAD]);
  obs.commit(scene, 'boss_obsidian');

  // v0.27.0: el Degollador de Chavín: felino de piedra con colmillos y serpientes en la cabeza
  const jag = new PixelCanvas(48, 48, 2);
  jag.ellipse(24, 43, 17, 4.5, SHAD, true);
  // cola enroscada
  for (let i = 0; i < 9; i++) jag.px(36 + Math.round(Math.sin(i * 0.7) * 2) + Math.floor(i / 3), 30 - i, '#b45309');
  // patas
  jag.rect(12, 34, 5, 7, '#92400e');
  jag.rect(31, 34, 5, 7, '#92400e');
  jag.rect(11, 40, 7, 2, '#f8fafc');
  jag.rect(30, 40, 7, 2, '#f8fafc');
  // cuerpo con manchas
  jag.ellipse(24, 31, 14, 9, '#d97706');
  jag.ellipse(24, 33, 9, 5, '#fbbf24');
  for (const [x, y] of [[15, 28], [19, 25], [30, 26], [33, 30], [17, 34], [29, 35], [24, 27]] as const) {
    jag.disc(x, y, 1.6, '#451a03');
    jag.px(x, y, '#d97706');
  }
  // cabeza
  jag.disc(15, 9, 3.5, '#92400e');
  jag.disc(33, 9, 3.5, '#92400e');
  jag.px(15, 9, '#fda4af');
  jag.px(33, 9, '#fda4af');
  jag.disc(24, 16, 10, '#d97706');
  jag.ellipse(24, 21, 6, 4, '#fef3c7');
  // ojos de piedra (estilo Chavín: pupila arriba)
  jag.rect(17, 12, 5, 4, '#fde047');
  jag.rect(26, 12, 5, 4, '#fde047');
  jag.rect(18, 12, 2, 2, OUT);
  jag.rect(28, 12, 2, 2, OUT);
  jag.rect(22, 19, 4, 2, '#1c1917');
  // colmillos
  jag.vline(20, 22, 27, '#ffffff');
  jag.vline(21, 22, 26, '#e2e8f0');
  jag.vline(28, 22, 27, '#ffffff');
  jag.vline(27, 22, 26, '#e2e8f0');
  jag.hline(19, 29, 22, '#7f1d1d');
  // serpientes de piedra en la cabeza
  for (const sx of [14, 20, 28, 34]) {
    jag.px(sx, 5, '#57534e');
    jag.px(sx + 1, 4, '#78716c');
    jag.px(sx + 2, 5, '#57534e');
    jag.px(sx + 3, 4, '#a8a29e');
  }
  jag.hline(16, 32, 7, '#78716c');
  jag.outline(OUT, [SHAD]);
  jag.commit(scene, 'boss_degollador');

  // v0.27.2: Ai Apaec. Cabeza mochica (colmillos, orejeras y tocado dorado), común a las dos posturas
  const apaecHead = (c: PixelCanvas, y: number) => {
    c.ellipse(24, y, 8, 7, '#c2703d');
    c.disc(15, y + 1, 2.6, '#facc15');
    c.disc(33, y + 1, 2.6, '#facc15');
    // Tocado en media luna (como un tumi)
    c.ellipse(24, y - 9, 11, 4.5, '#facc15');
    c.rect(17, y - 8, 14, 4, '#b45309');
    c.hline(17, 30, y - 6, '#fde68a');
    c.rect(22, y - 13, 4, 4, '#dc2626');
    for (const x of [20, 28]) {
      c.disc(x, y - 1, 2.2, '#f8fafc');
      c.rect(x, y - 1, 1, 1, OUT);
    }
    c.rect(23, y, 2, 3, '#9a4f24');
    c.rect(19, y + 3, 10, 3, '#7f1d1d');
    for (const x of [19, 22, 25, 28]) c.vline(x, y + 3, y + 4, '#f8fafc');
  };
  // Postura de Cangrejo: caparazón rojo, patas y dos tenazas enormes
  const crab = new PixelCanvas(48, 48, 2);
  crab.ellipse(24, 44, 17, 2.5, SHAD, true);
  for (const [x0, x1] of [[10, 3], [12, 6], [37, 44], [35, 41]] as const) {
    crab.rect(Math.min(x0, x1), 35, Math.abs(x0 - x1) + 1, 2, '#9a3412');
    crab.vline(x1, 36, 42, '#9a3412');
  }
  crab.ellipse(24, 33, 17, 9, '#9a3412');
  crab.ellipse(24, 32, 15, 7.5, '#ea580c');
  for (const [x, y] of [[13, 32], [18, 36], [24, 38], [30, 36], [35, 32]] as const) crab.disc(x, y, 1.5, '#fdba74');
  for (const x of [6, 42]) {
    crab.ellipse(x, 21, 5.5, 7.5, '#9a3412');
    crab.ellipse(x, 21, 4.2, 6, '#f97316');
    crab.vline(x, 12, 20, OUT);
    crab.rect(x - 1, 27, 3, 6, '#9a3412');
  }
  apaecHead(crab, 20);
  crab.outline(OUT, [SHAD]);
  crab.commit(scene, 'boss_apaec_cangrejo');
  // Postura de Guerrero: de pie, túnica con cinturón de serpientes y el Tumi en la mano
  const war = new PixelCanvas(48, 48, 2);
  war.ellipse(24, 44, 11, 2.5, SHAD, true);
  war.rect(18, 37, 4, 7, '#c2703d');
  war.rect(26, 37, 4, 7, '#c2703d');
  war.rect(16, 25, 16, 13, '#b91c1c');
  for (const x of [17, 21, 25, 29]) war.rect(x, 34, 2, 3, '#facc15');
  war.rect(14, 30, 20, 2, '#facc15');
  war.disc(13, 31, 1.8, '#16a34a');
  war.disc(35, 31, 1.8, '#16a34a');
  war.rect(11, 25, 5, 3, '#c2703d');
  war.rect(32, 25, 7, 3, '#c2703d');
  // Tumi: mango y hoja en media luna
  war.rect(39, 18, 2, 14, '#facc15');
  war.hline(35, 45, 12, '#f8fafc');
  war.hline(35, 45, 13, '#e2e8f0');
  war.hline(35, 45, 14, '#e2e8f0');
  war.hline(36, 44, 15, '#e2e8f0');
  war.hline(37, 43, 16, '#94a3b8');
  war.hline(38, 42, 17, '#94a3b8');
  apaecHead(war, 18);
  war.outline(OUT, [SHAD]);
  war.commit(scene, 'boss_apaec_guerrero');

  // v0.27.1: la Tejedora de Paracas: figura de manto bordado, ojos grandes y hilos que cuelgan
  const tej = new PixelCanvas(48, 48, 2);
  tej.ellipse(24, 44, 11, 2.5, SHAD, true);
  // manto abierto como alas
  tej.ellipse(24, 27, 20, 11, '#9f1239');
  tej.ellipse(24, 26, 18, 9, '#be123c');
  for (let i = 0; i < 9; i++) {
    const x = 6 + i * 4;
    tej.rect(x, 30 + (i % 2), 3, 3, ['#facc15', '#2dd4bf', '#f472b6'][i % 3]);
    tej.vline(x + 1, 35, 38 + (i % 3) * 2, '#fbcfe8');
  }
  for (const [x, y] of [[9, 24], [14, 21], [34, 21], [39, 24]] as const) {
    tej.disc(x, y, 1.8, '#facc15');
    tej.px(x, y, '#881337');
  }
  // cuerpo y faja
  tej.rect(19, 22, 10, 17, '#4c0519');
  tej.rect(19, 29, 10, 2, '#2dd4bf');
  for (const x of [20, 23, 26]) tej.rect(x, 33, 2, 2, '#facc15');
  // manos con agujas
  tej.rect(4, 26, 3, 3, '#d6a26a');
  tej.rect(41, 26, 3, 3, '#d6a26a');
  tej.vline(5, 17, 25, '#f8fafc');
  tej.vline(42, 17, 25, '#f8fafc');
  // cabeza alargada (estilo Paracas) con tocado y ojos redondos
  tej.ellipse(24, 14, 7, 9, '#d6a26a');
  tej.rect(17, 6, 14, 4, '#be123c');
  tej.hline(17, 30, 8, '#facc15');
  tej.rect(22, 2, 4, 4, '#facc15');
  tej.disc(21, 14, 2.6, '#f8fafc');
  tej.disc(27, 14, 2.6, '#f8fafc');
  tej.rect(21, 14, 1, 1, OUT);
  tej.rect(27, 14, 1, 1, OUT);
  tej.hline(22, 26, 19, '#7f1d1d');
  tej.outline(OUT, [SHAD]);
  tej.commit(scene, 'boss_tejedora');

  // v0.27.0: Cabeza Clava (cabeza de piedra empotrada en el muro: torretas y chorros)
  const clava = new PixelCanvas(22, 22, 2);
  clava.disc(11, 11, 9, '#78716c');
  clava.disc(10, 10, 7, '#a8a29e');
  clava.rect(5, 7, 5, 3, '#f5f5f4');
  clava.rect(12, 7, 5, 3, '#f5f5f4');
  clava.rect(6, 7, 2, 2, OUT);
  clava.rect(14, 7, 2, 2, OUT);
  clava.rect(7, 13, 8, 3, '#44403c');
  clava.vline(8, 13, 16, '#f5f5f4');
  clava.vline(13, 13, 16, '#f5f5f4');
  clava.hline(4, 18, 3, '#57534e');
  clava.outline(OUT);
  clava.commit(scene, 'clava_head');

  // v0.27.0: pilar de los Pilares de Emboscada
  const pil = new PixelCanvas(24, 40, 2);
  pil.ellipse(12, 37, 10, 2.5, SHAD, true);
  pil.rect(4, 6, 16, 30, '#78716c');
  pil.rect(6, 6, 4, 30, '#a8a29e');
  pil.rect(2, 3, 20, 4, '#57534e');
  pil.rect(2, 33, 20, 3, '#57534e');
  for (const y of [13, 21, 29]) pil.hline(4, 19, y, '#57534e');
  pil.outline(OUT, [SHAD]);
  pil.commit(scene, 'boss_pillar');
}

/* ============================================================================
 * 7. PROYECTILES, ORBES, PARTÍCULAS Y HALO DE LUZ 2D
 * ============================================================================ */
function generateProjectilesAndFx(scene: Phaser.Scene): void {
  const be = new PixelCanvas(10, 10, 2);
  be.disc(5, 5, 3.8, '#c026d3');
  be.disc(5, 5, 2.2, '#f0abfc');
  be.rect(4, 4, 2, 2, '#ffffff');
  be.outline(OUT);
  be.commit(scene, 'bullet_enemy');

  const bb = new PixelCanvas(12, 12, 2);
  bb.disc(6, 6, 4.6, '#e11d48');
  bb.disc(6, 6, 3, '#fb7185');
  bb.rect(5, 5, 2, 2, '#fef08a');
  bb.outline(OUT);
  bb.commit(scene, 'bullet_boss');

  const orb = new PixelCanvas(28, 28, 2);
  orb.disc(14, 14, 11, '#38bdf8');
  orb.disc(14, 14, 8.5, '#e0f2fe');
  orb.disc(12, 11, 3, '#ffffff');
  orb.frame(6, 6, 16, 16, '#facc15');
  orb.outline(OUT);
  orb.commit(scene, 'orb_magic');

  const spark = new PixelCanvas(2, 2, 2);
  spark.rect(0, 0, 2, 2, '#ffffff');
  spark.commit(scene, 'pixel_spark');

  if (scene.textures.exists('light_glow_soft')) {
    scene.textures.remove('light_glow_soft');
  }
  const glowTex = scene.textures.createCanvas('light_glow_soft', 160, 160);
  if (glowTex) {
    const ctx = glowTex.getContext();
    const grad = ctx.createRadialGradient(80, 80, 4, 80, 80, 80);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.18)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 160, 160);
    glowTex.refresh();
  }

  if (scene.textures.exists('room_vignette')) {
    scene.textures.remove('room_vignette');
  }
  const vigTex = scene.textures.createCanvas('room_vignette', 600, 380);
  if (vigTex) {
    const ctx = vigTex.getContext();
    const grad = ctx.createRadialGradient(300, 200, 150, 300, 200, 350);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(6, 4, 10, 0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 600, 380);
    vigTex.refresh();
  }
}
