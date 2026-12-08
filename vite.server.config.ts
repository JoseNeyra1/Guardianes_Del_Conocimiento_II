import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { dataHash } from './vite.dataHash.mjs';

/**
 * v0.12.2: compila la simulación y el protocolo para el servidor de Node.
 * Sale un solo archivo `dist-server/game.mjs` que `server.mjs` importa al arrancar.
 */
export default defineConfig({
  // Sin los archivos de public/ (sprites): el servidor no los necesita
  publicDir: false,
  // v0.14.7: la misma huella de src/data/ que el navegador (se compara al presentarse)
  define: { __DATA_HASH__: JSON.stringify(dataHash()) },
  build: {
    ssr: resolve(__dirname, 'src/server/gameBundle.ts'),
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    sourcemap: true,
    minify: false,
    rollupOptions: {
      output: { format: 'es', entryFileNames: 'game.mjs' }
    }
  }
});
