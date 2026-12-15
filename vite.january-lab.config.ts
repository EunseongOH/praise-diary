import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev/review-only build of january-lab.html. The app build (vite.config.ts, index.html) never includes it.
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist-january-lab', emptyOutDir: true, rollupOptions: { input: 'january-lab.html' } },
});
