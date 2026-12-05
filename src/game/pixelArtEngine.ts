import Phaser from 'phaser';

/**
 * Motor ligero de Pixel Art real sobre CanvasTexture (sin antialiasing, escala entera 2x).
 * Cada unidad lógica (1 texel) equivale a `scale x scale` píxeles de pantalla (por defecto 2x2:
 * un tile 32x32 genera una textura nítida de 64x64; un jefe 48x48 genera 96x96).
 */
export class PixelCanvas {
  public readonly w: number;
  public readonly h: number;
  public readonly scale: number;
  private grid: (string | null)[][];

  constructor(w: number, h: number, scale: number = 2) {
    this.w = w;
    this.h = h;
    this.scale = scale;
    this.grid = Array.from({ length: h }, () => Array<string | null>(w).fill(null));
  }

  clear(): void {
    for (let y = 0; y < this.h; y++) {
      this.grid[y].fill(null);
    }
  }

  px(x: number, y: number, color: string | null): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return;
    this.grid[iy][ix] = color;
  }

  getPx(x: number, y: number): string | null {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return null;
    return this.grid[y][x];
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        this.px(xx, yy, color);
      }
    }
  }

  frame(x: number, y: number, w: number, h: number, color: string): void {
    this.hline(x, x + w - 1, y, color);
    this.hline(x, x + w - 1, y + h - 1, color);
    this.vline(x, y, y + h - 1, color);
    this.vline(x + w - 1, y, y + h - 1, color);
  }

  hline(x1: number, x2: number, y: number, color: string): void {
    const a = Math.min(x1, x2);
    const b = Math.max(x1, x2);
    for (let x = a; x <= b; x++) this.px(x, y, color);
  }

  vline(x: number, y1: number, y2: number, color: string): void {
    const a = Math.min(y1, y2);
    const b = Math.max(y1, y2);
    for (let y = a; y <= b; y++) this.px(x, y, color);
  }

  disc(cx: number, cy: number, r: number, color: string): void {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          this.px(x, y, color);
        }
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, color: string, dither = false): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          if (dither && (x + y) % 2 !== 0) continue;
          this.px(x, y, color);
        }
      }
    }
  }

  /**
   * Pinta un mapa ASCII de píxeles usando una paleta de caracteres ('.' o ' ' = transparente).
   */
  drawArt(ox: number, oy: number, rows: string[], palette: Record<string, string>): void {
    for (let r = 0; r < rows.length; r++) {
      const line = rows[r];
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === '.' || ch === ' ') continue;
        const col = palette[ch];
        if (col) {
          this.px(ox + c, oy + r, col);
        }
      }
    }
  }

  /**
   * Pinta arte simétrico horizontal: cada fila define la mitad izquierda y se refleja a la derecha.
   */
  drawSymmetricArt(ox: number, oy: number, halfRows: string[], palette: Record<string, string>): void {
    for (let r = 0; r < halfRows.length; r++) {
      const half = halfRows[r];
      const full = half + half.split('').reverse().join('');
      for (let c = 0; c < full.length; c++) {
        const ch = full[c];
        if (ch === '.' || ch === ' ') continue;
        const col = palette[ch];
        if (col) {
          this.px(ox + c, oy + r, col);
        }
      }
    }
  }

  /**
   * Añade contorno exterior pixel-art de 1 texel alrededor de los píxeles sólidos actuales
   * (ignorando píxeles de sombra marcados con `ignoreColor`).
   */
  outline(outlineColor: string = '#120c16', ignoreColors: string[] = []): void {
    const ignore = new Set(ignoreColors);
    const toPaint: [number, number][] = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.grid[y][x] !== null) continue;
        for (const [dx, dy] of dirs) {
          const nb = this.getPx(x + dx, y + dy);
          if (nb !== null && !ignore.has(nb)) {
            toPaint.push([x, y]);
            break;
          }
        }
      }
    }

    for (const [x, y] of toPaint) {
      this.grid[y][x] = outlineColor;
    }
  }

  /**
   * Registra la textura final en Phaser con filtrado nearest-neighbor puro.
   */
  commit(scene: Phaser.Scene, key: string): void {
    if (scene.textures.exists(key)) {
      scene.textures.remove(key);
    }
    const tex = scene.textures.createCanvas(key, this.w * this.scale, this.h * this.scale);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;

    // v0.6.0 (optimización): se escriben los bytes de todos los píxeles y se pinta
    // una sola vez con putImageData, en vez de un fillRect por píxel.
    const W = tex.width;
    const img = ctx.createImageData(W, tex.height);
    const data = img.data;
    const s = this.scale;
    for (let y = 0; y < this.h; y++) {
      const row = this.grid[y];
      for (let x = 0; x < this.w; x++) {
        const col = row[x];
        if (!col) continue;
        const rgba = cssColorToRgba(col);
        for (let dy = 0; dy < s; dy++) {
          let i = ((y * s + dy) * W + x * s) * 4;
          for (let dx = 0; dx < s; dx++, i += 4) {
            data[i] = rgba[0];
            data[i + 1] = rgba[1];
            data[i + 2] = rgba[2];
            data[i + 3] = rgba[3];
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.refresh();
  }
}

/** Caché de colores CSS (`#rrggbb`, `rgba(...)`, nombres…) ya convertidos a bytes RGBA. */
const rgbaCache = new Map<string, Uint8ClampedArray>();
let probeCtx: CanvasRenderingContext2D | null = null;

/** Convierte cualquier color CSS a RGBA usando el propio canvas (mismo resultado que fillStyle). */
function cssColorToRgba(color: string): Uint8ClampedArray {
  const hit = rgbaCache.get(color);
  if (hit) return hit;
  if (!probeCtx) {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    probeCtx = c.getContext('2d', { willReadFrequently: true });
  }
  const ctx = probeCtx!;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const rgba = ctx.getImageData(0, 0, 1, 1).data;
  rgbaCache.set(color, rgba);
  return rgba;
}
