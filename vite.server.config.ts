import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/**
 * v0.12.2: compila la simulación y el protocolo para el servidor de Node.
 * Sale un solo archivo `dist-server/game.mjs` que `server.mjs` importa al arrancar.
 */
export default defineConfig({
  // Sin los archivos de public/ (sprites): el servidor no los necesita
  publicDir: false,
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
