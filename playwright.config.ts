import { defineConfig } from '@playwright/test';
// app       = the existing screens on the default build (snowflake flag OFF, production default)
// snowflake = December snowflake review build (VITE_SNOWFLAKE_ARTWORK=1, VITE_SNOWFLAKE_COMPLETION_REPLAY=1, demo date 2026-12-20)
// january  = user-facing flow with the artwork engines on, the clock set by each test (scripts/artwork-e2e.mjs)
// @shots = review captures (tests/e2e/archive-search-shots.spec.ts), only when asked for with --grep @shots
export default defineConfig({testDir:'./tests/e2e',workers:1,reporter:'line',use:{browserName:'chromium',reducedMotion:'reduce'},
 ...(process.argv.includes('@shots')?{}:{grepInvert:/@shots/}),
 projects:[
  {name:'app',testIgnore:/(^|[\\/])(snowflake|january|february)-[^\\/]*\.spec\.ts$/,use:{baseURL:'http://127.0.0.1:4173'}},
  {name:'snowflake',testMatch:/(^|[\\/])snowflake-[^\\/]*\.spec\.ts$/,use:{baseURL:'http://127.0.0.1:4175',reducedMotion:'no-preference'}},
  {name:'january',testMatch:/(^|[\\/])(january|february)-[^\\/]*\.spec\.ts$/,use:{baseURL:'http://127.0.0.1:4177',reducedMotion:'no-preference'}},
 ],
 webServer:[
  // Its own build in dist-e2e/, so the result never depends on what last wrote dist/ (bundle:ait:review rewrites it).
  {command:'npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port 4173 --strictPort',url:'http://127.0.0.1:4173',reuseExistingServer:!process.env.CI,timeout:180000},
  {command:'node scripts/snowflake-review.mjs build && node scripts/snowflake-review.mjs preview',url:'http://127.0.0.1:4175',reuseExistingServer:!process.env.CI,timeout:180000},
  {command:'node scripts/artwork-e2e.mjs',url:'http://127.0.0.1:4177',reuseExistingServer:!process.env.CI,timeout:180000},
 ]});
