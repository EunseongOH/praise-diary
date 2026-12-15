import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Completely separate entry and output; never load production VITE_ variables.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  envPrefix: 'DJ_SPIKE_',
  publicDir: false,
  plugins: [react()],
  define: {
    'import.meta.env.VITE_SNOWFLAKE_ARTWORK': JSON.stringify('1'),
    'import.meta.env.VITE_GLASS_3D': JSON.stringify('1'),
    'import.meta.env.VITE_SNOWFLAKE_COMPLETION_REPLAY': JSON.stringify('0'),
  },
  build: { outDir: 'www', emptyOutDir: true, rollupOptions: { input: {
    graphics: fileURLToPath(new URL('./index.html', import.meta.url)),
    firstVisit: fileURLToPath(new URL('./first-visit.html', import.meta.url)),
  } } },
});
