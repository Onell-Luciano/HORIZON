import { defineConfig } from 'vite';

// base relative : le dossier dist/ marche aussi sur GitHub Pages
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
});
