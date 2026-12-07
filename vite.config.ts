import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5176,
    open: false,
    // En desarrollo la API la sirve `npm run api` (server.mjs en el puerto 3001)
    proxy: {
      '/api': 'http://localhost:3001',
      // v0.12.2: servidor de partidas (WebSocket)
      '/ws': { target: 'ws://localhost:3001', ws: true }
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        profesor: resolve(__dirname, 'profesor.html')
      },
      output: {
        // v0.6.0: Phaser en su propio archivo; casi nunca cambia, así el navegador
        // lo reutiliza de caché aunque cambie el código del juego.
        manualChunks(id) {
          if (id.includes('node_modules/phaser')) return 'phaser';
        }
      }
    },
    // Phaser minificado pesa ~1,2 MB; el aviso de 500 KB no aplica a ese archivo.
    chunkSizeWarningLimit: 1500
  }
});
