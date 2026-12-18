/**
 * Generador de ilustraciones Pixel Art para las páginas de pergamino del Códice
 * (inspirado en libros de bestiario pixel-art tipo Ice & Fire / Patchouli).
 */

import { CODEX_ENTITIES } from '../data/codexEntities';
import { glyphOf } from '../data/glyphs';

type Palette = Record<string, string>;

function createPixelCanvas(w: number, h: number, scale: number): {
  canvas: HTMLCanvasElement;
  px: (x: number, y: number, col: string) => void;
  rect: (x: number, y: number, rw: number, rh: number, col: string) => void;
  frame: (x: number, y: number, rw: number, rh: number, col: string) => void;
  disc: (cx: number, cy: number, r: number, col: string) => void;
  art: (ox: number, oy: number, rows: string[], pal: Palette) => void;
  outline: (col?: string, skip?: string[]) => void;
  toDataUrl: () => string;
} {
  const grid: (string | null)[][] = Array.from({ length: h }, () => Array<string | null>(w).fill(null));

  const px = (x: number, y: number, col: string) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= w || iy < 0 || iy >= h) return;
    grid[iy][ix] = col;
  };

  const rect = (x: number, y: number, rw: number, rh: number, col: string) => {
    for (let yy = y; yy < y + rh; yy++) {
      for (let xx = x; xx < x + rw; xx++) px(xx, yy, col);
    }
  };

  const frame = (x: number, y: number, rw: number, rh: number, col: string) => {
    for (let xx = x; xx < x + rw; xx++) {
      px(xx, y, col);
      px(xx, y + rh - 1, col);
    }
    for (let yy = y; yy < y + rh; yy++) {
      px(x, yy, col);
      px(x + rw - 1, yy, col);
    }
  };

  const disc = (cx: number, cy: number, r: number, col: string) => {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) px(x, y, col);
      }
    }
  };

  const art = (ox: number, oy: number, rows: string[], pal: Palette) => {
    for (let r = 0; r < rows.length; r++) {
      const line = rows[r];
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === '.' || ch === ' ') continue;
        if (pal[ch]) px(ox + c, oy + r, pal[ch]);
      }
    }
  };

  const outline = (col = '#23170f', skip: string[] = []) => {
    const ignore = new Set(skip);
    const pts: [number, number][] = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (grid[y][x] !== null) continue;
        for (const [dx, dy] of dirs) {
          const ny = y + dy;
          const nx = x + dx;
          const nb = ny >= 0 && ny < h && nx >= 0 && nx < w ? grid[ny][nx] : null;
          if (nb && !ignore.has(nb)) {
            pts.push([x, y]);
            break;
          }
        }
      }
    }
    for (const [x, y] of pts) grid[y][x] = col;
  };

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;

  const toDataUrl = () => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const col = grid[y][x];
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
    return canvas.toDataURL();
  };

  return { canvas, px, rect, frame, disc, art, outline, toDataUrl };
}

const cache = new Map<string, string>();

function cached(key: string, builder: () => string): string {
  const hit = cache.get(key);
  if (hit) return hit;
  const val = builder();
  cache.set(key, val);
  return val;
}

/** v0.28.0: el glifo de una ficha de prueba, dibujado píxel a píxel (el mismo que se ve en las salas). */
function drawGlyph(c: ReturnType<typeof createPixelCanvas>, x: number, y: number, entityId: string, color: string): void {
  const e = CODEX_ENTITIES.find((x) => x.id === entityId);
  const g = e && glyphOf(e.symbol);
  if (g) c.art(x, y, g.art, { '#': color });
}

/**
 * Ilustración de portada/índice: Atril con Códice + Cofre Sellado + 4 Glifos flotantes.
 */
export function getCodexCoverArt(): string {
  return cached('cover', () => {
    const c = createPixelCanvas(84, 44, 3);
    // Sombra suave sobre el pergamino
    c.rect(24, 36, 36, 3, '#d7c6a1');
    // Tarima de piedra
    c.rect(20, 29, 44, 8, '#8c745a');
    c.frame(20, 29, 44, 8, '#3b2919');
    c.rect(22, 30, 40, 2, '#b89f80');
    // Cofre sagrado central
    c.rect(31, 16, 22, 14, '#784421');
    c.frame(31, 16, 22, 14, '#d97706');
    c.rect(31, 22, 22, 2, '#3b2313');
    c.rect(35, 16, 3, 14, '#f59e0b');
    c.rect(46, 16, 3, 14, '#f59e0b');
    c.rect(40, 20, 4, 5, '#fde047');
    c.px(41, 22, '#23170f');
    c.outline('#23170f', ['#d7c6a1']);

    // v0.28.0: los 4 glifos de las culturas base
    drawGlyph(c, 3, 2, 'chavin', '#b45309');
    drawGlyph(c, 69, 2, 'paracas', '#0f766e');
    drawGlyph(c, 3, 22, 'mochica', '#be123c');
    drawGlyph(c, 69, 22, 'inca', '#7e22ce');

    return c.toDataUrl();
  });
}

/**
 * Ilustración de los 4 guardianes/representantes culturales en fila (estilo las 5 hadas del referente).
 */
export function getFourCulturesShowcaseArt(): string {
  return cached('four_cultures', () => {
    const c = createPixelCanvas(96, 46, 3);
    const drawGuardian = (ox: number, oy: number, tunic: string, trim: string, crown: string) => {
      c.art(ox, oy, [
        '..CCCCCC..',
        '.CCCCCCCC.',
        '..SSSSSS..',
        '..SE..ES..',
        '..SSSSSS..',
        '.TTTTTTTT.',
        'TTTRRRRTTT',
        'TT.TTTT.TT',
        '...TTTT...',
        '...BBBB...',
        '...LL.LL..',
        '...LL.LL..'
      ], {
        C: crown,
        S: '#eab68c',
        E: '#23170f',
        T: tunic,
        R: trim,
        B: '#4a3525',
        L: '#6b4c35'
      });
    };

    // Arriba: Chavín, Paracas, Mochica; Abajo centro: Imperio Inca
    drawGuardian(10, 4, '#b45309', '#fde047', '#f59e0b');
    drawGuardian(34, 4, '#0f766e', '#fde68a', '#2dd4bf');
    drawGuardian(58, 4, '#be123c', '#fde047', '#fb7185');
    drawGuardian(76, 18, '#6b21a8', '#facc15', '#c084fc');

    // Pequeños pedestales bajo cada figura
    c.rect(9, 18, 12, 3, '#8a7968');
    c.rect(33, 18, 12, 3, '#8a7968');
    c.rect(57, 18, 12, 3, '#8a7968');
    c.rect(75, 32, 12, 3, '#8a7968');

    // Línea de tiempo grabada abajo a la izquierda
    c.rect(8, 30, 60, 2, '#6b4e31');
    c.rect(13, 27, 3, 8, '#d97706');
    c.rect(30, 27, 3, 8, '#0d9488');
    c.rect(47, 27, 3, 8, '#e11d48');
    c.rect(64, 27, 3, 8, '#7e22ce');

    c.outline('#23170f');
    return c.toDataUrl();
  });
}

/**
 * Ilustración individual de cada Reliquia Sagrada en gran detalle pixel-art.
 */
export function getRelicArt(relicId: 'chavin' | 'paracas' | 'mochica' | 'inca'): string {
  return cached(`relic_${relicId}`, () => {
    const c = createPixelCanvas(48, 38, 3);
    c.rect(12, 32, 24, 3, '#d7c6a1');

    if (relicId === 'chavin') {
      // Lanzón de Piedra monolítico tallado
      c.art(17, 3, [
        '.....GG.....',
        '....GGGG....',
        '...GGHHGG...',
        '..GGHHHHGG..',
        '..GGYGGYGG..',
        '..GGGGGGGG..',
        '..GGKKKKGG..',
        '...GGGGGG...',
        '...GGHHGG...',
        '....GGGG....',
        '....GGGG....',
        '....GHHG....',
        '.....GG.....',
        '.....GG.....'
      ], {
        G: '#64748b',
        H: '#cbd5e1',
        Y: '#f59e0b',
        K: '#1e293b'
      });
      c.rect(16, 22, 16, 10, '#475569');
      c.frame(16, 22, 16, 10, '#94a3b8');
    } else if (relicId === 'paracas') {
      // Manto Ritual textil bordado con flecos
      c.rect(10, 6, 28, 22, '#7c2d12');
      c.frame(10, 6, 28, 22, '#f59e0b');
      c.frame(13, 9, 22, 16, '#2dd4bf');
      c.rect(16, 12, 16, 10, '#991b1b');
      c.rect(21, 14, 6, 6, '#fde047');
      for (let x = 11; x <= 36; x += 3) {
        c.rect(x, 28, 2, 4, '#eab308');
      }
    } else if (relicId === 'mochica') {
      // Huaco Retrato cerámico con asa estribo
      c.rect(20, 4, 8, 3, '#9a3412');
      c.rect(18, 7, 3, 6, '#c2410c');
      c.rect(27, 7, 3, 6, '#c2410c');
      c.disc(24, 20, 9, '#b45309');
      c.disc(23, 19, 7, '#ea580c');
      // Rostro expresivo tallado
      c.rect(20, 17, 2, 2, '#fef3c7');
      c.rect(26, 17, 2, 2, '#fef3c7');
      c.rect(23, 19, 2, 3, '#9a3412');
      c.rect(21, 24, 6, 1, '#fef3c7');
      c.rect(17, 29, 14, 3, '#7c2d12');
    } else {
      // Cetro de Inti solar de oro imperial
      c.disc(24, 13, 8, '#eab308');
      c.disc(24, 13, 5.5, '#fde047');
      c.disc(24, 13, 3, '#f59e0b');
      // Rayos solares
      c.rect(23, 2, 2, 3, '#f59e0b');
      c.rect(13, 12, 3, 2, '#f59e0b');
      c.rect(32, 12, 3, 2, '#f59e0b');
      c.rect(16, 5, 2, 2, '#f59e0b');
      c.rect(30, 5, 2, 2, '#f59e0b');
      // Bastón ceremonial
      c.rect(22, 21, 4, 12, '#b45309');
      c.rect(23, 21, 2, 12, '#facc15');
      c.rect(20, 24, 8, 2, '#c084fc');
    }

    c.outline('#23170f', ['#d7c6a1']);
    return c.toDataUrl();
  });
}

/**
 * Ilustración de la Sala de Acertijo: Pilar de lectura + Antorcha + Pedestal + Base Romana.
 */
export function getPuzzleMechanicsArt(): string {
  return cached('puzzle_mech', () => {
    const c = createPixelCanvas(88, 40, 3);
    // Pilar del problema (izquierda)
    c.rect(8, 28, 16, 6, '#57534e');
    c.rect(10, 11, 12, 18, '#78716c');
    c.frame(10, 11, 12, 18, '#d6d3d1');
    c.rect(12, 14, 8, 9, '#fef3c7');
    c.rect(13, 16, 6, 1, '#92400e');
    c.rect(13, 19, 5, 1, '#92400e');

    // Antorcha encendida (centro)
    c.rect(39, 22, 10, 11, '#64748b');
    c.rect(38, 18, 12, 4, '#334155');
    c.disc(44, 13, 5, '#ea580c');
    c.disc(44, 14, 3, '#fde047');

    // Pedestal encajando en Base (derecha)
    c.rect(62, 22, 20, 12, '#1e3a8a');
    c.frame(62, 22, 20, 12, '#38bdf8');
    c.rect(66, 10, 12, 14, '#94a3b8');
    c.frame(66, 10, 12, 14, '#e2e8f0');
    c.disc(72, 7, 3, '#facc15');

    c.outline('#23170f');
    return c.toDataUrl();
  });
}

/**
 * Ilustración de los 4 Orbes/Sellos Arcanos del Jefe.
 */
export function getBossSealsArt(): string {
  return cached('boss_seals', () => {
    const c = createPixelCanvas(92, 34, 3);
    // v0.28.0: la cultura de cada Guardián, con su glifo
    const seals: [number, string, string, string][] = [
      [13, 'chavin', '#b45309', '#fef3c7'],
      [35, 'paracas', '#0f766e', '#ccfbf1'],
      [57, 'mochica', '#be123c', '#ffe4e6'],
      [79, 'inca', '#6b21a8', '#f3e8ff']
    ];
    for (const [cx, id, dark, light] of seals) {
      c.rect(cx - 5, 28, 10, 2, '#d7c6a1');
      c.rect(cx - 8, 8, 16, 16, dark);
      drawGlyph(c, cx - 6, 10, id, light);
    }
    c.outline('#23170f', ['#d7c6a1']);
    return c.toDataUrl();
  });
}

/**
 * Ilustración de los Jefes y el Orbe de Ruptura de la 3.ª oleada.
 */
export function getBossGuardianArt(): string {
  return cached('boss_guardian', () => {
    const c = createPixelCanvas(88, 42, 3);
    c.rect(18, 36, 28, 3, '#d7c6a1');
    // Armadura del Guardián del Cráneo
    c.disc(32, 25, 11, '#7f1d1d');
    c.rect(21, 21, 22, 14, '#991b1b');
    c.frame(21, 21, 22, 14, '#f59e0b');
    // Cráneo
    c.disc(32, 13, 8, '#e2e8f0');
    c.rect(27, 12, 3, 3, '#23170f');
    c.rect(34, 12, 3, 3, '#23170f');
    c.px(28, 13, '#ef4444');
    c.px(35, 13, '#ef4444');
    c.rect(29, 18, 6, 4, '#cbd5e1');

    // Orbe de Ruptura + Espada a la derecha
    c.disc(68, 18, 7, '#eab308');
    c.disc(68, 18, 4.5, '#fef08a');
    c.rect(58, 28, 18, 3, '#cbd5e1');
    c.rect(55, 26, 3, 7, '#f59e0b');
    c.rect(52, 28, 3, 3, '#78350f');

    c.outline('#23170f', ['#d7c6a1']);
    return c.toDataUrl();
  });
}

/**
 * Flechas pixel-art curvadas de pergamino para las esquinas inferiores del libro (izq / der).
 */
export function getPageArrowArt(dir: 'prev' | 'next'): string {
  return cached(`arrow_${dir}`, () => {
    const c = createPixelCanvas(22, 14, 2);
    const rows = [
      '......BBBB............',
      '....BBPPPBB...........',
      '..BBPPPPPPBBBBBBBB....',
      '.BPPPPPPPPPPPPPPPPBB..',
      'BPPPPPPPPPPPPPPPPPPPB.',
      '..BBPPPPPPBBBBBBBBPPPB',
      '....BBPPPBB.......BPPB',
      '......BBBB........BPPB',
      '.................BPPPB',
      '...............BBPPPB.',
      '..............BBBBBB..'
    ];
    const finalRows =
      dir === 'prev'
        ? rows
        : rows.map((r) => r.split('').reverse().join(''));

    c.art(0, 1, finalRows, {
      B: '#9e8866',
      P: '#efe4c8'
    });
    return c.toDataUrl();
  });
}
