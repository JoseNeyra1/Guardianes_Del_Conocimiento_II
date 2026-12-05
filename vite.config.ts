import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5176,
    open: false,
    // En desarrollo la API la sirve `npm run api` (server.mjs en el puerto 3001)
    proxy: {
      '/api': 'http://localhost:3001'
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
      }
    }
  }
});
