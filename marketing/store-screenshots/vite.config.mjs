import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Store-screenshot studio only (compose/ = artboards, preview/ = review page). The app build never includes it.
const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  root: here,
  publicDir: false,
  plugins: [react()],
  server: { host: '127.0.0.1', fs: { allow: [fileURLToPath(new URL('../../', import.meta.url))] } },
  build: { outDir: 'dist', emptyOutDir: true,
    rollupOptions: { input: { compose: here + 'compose/index.html', preview: here + 'preview/index.html' } } },
});
