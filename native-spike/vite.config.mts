import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Completely separate entry and output; never load production VITE_ variables.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  envPrefix: 'DJ_SPIKE_',
  publicDir: false,
  plugins: [react(), {
    name: 'standalone-deny-production-modules',
    generateBundle() {
      for (const id of this.getModuleIds()) {
        const p=id.replace(/\\/g,'/');
        if (/(?:\/node_modules\/(?:@apps-in-toss\/|@firebase\/|firebase\/)|\/src\/(?:main\.tsx|screens\/App\.tsx|data\/(?:realBackend|realConfig|connectBackend|draftStorage)\.ts|analytics\/events\.ts|notifications\/tossAgreement\.ts))/.test(p)) {
          this.error('Production-only module in standalone QA bundle: '+p);
        }
      }
    },
  }],
  define: {
    'import.meta.env.VITE_SNOWFLAKE_ARTWORK': JSON.stringify('1'),
    'import.meta.env.VITE_GLASS_3D': JSON.stringify('1'),
    'import.meta.env.VITE_SNOWFLAKE_COMPLETION_REPLAY': JSON.stringify('0'),
  },
  build: { outDir: 'www', emptyOutDir: true, rollupOptions: { input: {
    graphics: fileURLToPath(new URL('./index.html', import.meta.url)),
    firstVisit: fileURLToPath(new URL('./first-visit.html', import.meta.url)),
    journalQA: fileURLToPath(new URL('./journal-qa.html', import.meta.url)),
    productQA: fileURLToPath(new URL('./product-qa.html', import.meta.url)),
  } } },
});

