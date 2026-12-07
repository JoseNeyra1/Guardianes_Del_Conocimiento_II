/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';

/**
 * v0.11.0: `src/sim/` corre en el navegador y en Node (servidor de la 0.12). Por eso no puede
 * depender de Phaser, del DOM ni de módulos de Node, y su azar y su tiempo tienen que ser
 * deterministas (SeededRng y el reloj del mundo).
 */
const SOURCES = {
  ...import.meta.glob('../sim/**/*.ts', { query: '?raw', import: 'default', eager: true }),
  // v0.12.2: el protocolo de red también corre en los dos lados
  ...import.meta.glob('../net/**/*.ts', { query: '?raw', import: 'default', eager: true })
} as Record<string, string>;

const FORBIDDEN: [RegExp, string][] = [
  [/from\s+['"]phaser['"]/, 'importa Phaser'],
  [/from\s+['"]node:/, 'importa un módulo de Node'],
  [/from\s+['"](\.\.\/)+(game|scenes|ui)\//, 'importa código de la vista (game/, scenes/, ui/)'],
  [/\bMath\.random\s*\(/, 'usa Math.random'],
  [/\bDate\.now\s*\(/, 'usa Date.now'],
  [/\bperformance\.now\s*\(/, 'usa performance.now'],
  [/\b(window|document|localStorage)\./, 'usa el DOM']
];

describe('pureza de src/sim/ y src/net/', () => {
  const list = Object.entries(SOURCES);
  it('hay archivos que revisar', () => {
    expect(list.length).toBeGreaterThan(0);
  });
  it.each(list)('%s no depende de Phaser, DOM ni Node', (_name, raw) => {
    const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const [re, why] of FORBIDDEN) expect(re.test(src), why).toBe(false);
  });
  it('el test detecta una violación', () => {
    expect(FORBIDDEN.some(([re]) => re.test("import Phaser from 'phaser';"))).toBe(true);
  });
});
