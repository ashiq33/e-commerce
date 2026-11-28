import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    // In development the browser talks to /api on the same address; Vite forwards it to the Express server.
    proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false }, '/sitemap.xml': 'http://localhost:4000' },
  },
  test: { environment: 'node' },
});
