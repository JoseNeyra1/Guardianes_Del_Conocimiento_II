import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5176,
    open: false
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true
  }
});
