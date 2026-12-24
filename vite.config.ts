import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import aitDevtools from '@apps-in-toss/devtools/unplugin';

export default defineConfig(({ mode }) => {
  // Artwork flag OFF (production default): the lazy snowflake, sheep and february modules resolve to empty stubs, so no artwork
  // engine (nor the snowflake worker) is emitted into the build. ON (review builds): the real module and its worker are bundled.
  const snowflake = loadEnv(mode, '.', 'VITE_').VITE_SNOWFLAKE_ARTWORK === '1';
  // Review builds only: the scenario menu page. Release builds have index.html alone.
  const journey = loadEnv(mode, '.', 'VITE_').VITE_JOURNEY_REVIEW === '1';
  return {
    // Fixed at build time. When it is off (the default), the emulator code and the Firebase SDK are left out of the build.
    define: { 'import.meta.env.VITE_DRAFT_SYNC_EMULATOR': JSON.stringify(loadEnv(mode, '.', 'VITE_').VITE_DRAFT_SYNC_EMULATOR ?? '') },
    plugins: [aitDevtools.vite(), react(), {
      // Gowun Batang's CSS lists a .woff fallback after each .woff2; every target WebView reads woff2, so don't ship ~2 MB twice.
      name: 'woff2-only', enforce: 'pre',
      transform: (code, id) => id.includes('@fontsource/gowun-batang') && id.endsWith('.css') ? code.replace(/, url\([^)]+\.woff\) format\('woff'\)/g, '') : undefined,
    }],
    server: { host: '0.0.0.0' },
    ...(journey ? { build: { rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), journey: fileURLToPath(new URL('./journey.html', import.meta.url)) } } } } : {}),
    // re2js (pulled in by Firestore for Pipeline regex only) contains an `eval` method that the Apps in Toss review rejects.
    resolve: { alias: [{ find: /^re2js$/, replacement: '/src/data/re2jsDisabled.ts' },
      ...(snowflake ? [] : [{ find: /^\.\/snowflake\/SnowflakeArtwork$/, replacement: '/src/graphics/snowflake/disabled.ts' },
        { find: /^\.\/sheep\/SheepArtwork$/, replacement: '/src/graphics/sheep/disabled.ts' },
        { find: /^\.\/february\/(ForgetMeNot|MoonRabbit)$/, replacement: '/src/graphics/february/disabled.ts' }])] },
  };
});
