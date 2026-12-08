// Step 2: artboards (compose/) → final PNGs. Each pair artboard (1272 × 1048 CSS px) is rendered at 2× density,
// downsampled once with Chromium's high-quality resampler, then cut into two exact 636 × 1048 PNGs.
// `serif-direct` = the same artboard rendered at 1× (no resampling), kept for comparison.
// Usage: node marketing/store-screenshots/scripts/render.mjs [concept ...]
// Needs shared/app/*.png from capture-app.mjs.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { GPU_ARGS } from './shared.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = ROOT + 'renders/';
export const CONCEPTS = ['quiet-editorial', 'floating-memories', 'from-words-to-art', 'screens-only'];
const want = process.argv.slice(2);
const concepts = want.length ? CONCEPTS.filter(c => want.includes(c)) : CONCEPTS;

/** Every output set of a concept: headline face (+ the 1× comparison). */
const SETS = [
  { name: 'serif', font: 'serif', dsf: 2 },
  { name: 'sans', font: 'sans', dsf: 2 },
  { name: 'serif-direct', font: 'serif', dsf: 1 },
  { name: 'serif-04b', font: 'serif', dsf: 2, variant: '04b', only: 'floating-memories' }, // 04 without the paper
];

const port = 5294;
const server = await createServer({ configFile: ROOT + 'vite.config.mjs', server: { port, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: GPU_ARGS });
const manifest = existsSync(OUT + 'manifest.json') ? JSON.parse(readFileSync(OUT + 'manifest.json', 'utf8')) : { concepts: {} };
try {
  const resizer = await browser.newPage();
  for (const concept of concepts) {
    manifest.concepts[concept] = { sets: {} };
    for (const set of SETS) {
      if (set.only && set.only !== concept) continue;
      const dir = `${OUT}${concept}/${set.name}/`;
      mkdirSync(dir, { recursive: true });
      const files = [];
      for (const pair of ['12', '34']) {
        const page = await browser.newPage({ viewport: { width: 1272, height: 1048 }, deviceScaleFactor: set.dsf });
        page.on('pageerror', e => console.error(`  ${concept}/${set.name}/${pair}:`, e.message));
        await page.goto(`http://127.0.0.1:${port}/compose/?concept=${concept}&pair=${pair}&font=${set.font}&variant=${set.variant ?? ''}`);
        await page.waitForFunction(() => window.__artboardReady?.() || document.title === 'FONT ERROR', null, { timeout: 90000 });
        if (await page.title() === 'FONT ERROR') throw new Error(`${concept}/${set.name}/${pair}: web fonts did not load`);
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const raw = await page.locator('#artboard').screenshot({ type: 'png' });
        await page.close();
        // One high-quality resample (or none at 1×), then the exact split.
        const parts = await resizer.evaluate(async ({ b64, w, h }) => {
          const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
          const bmp = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
          const out = [];
          for (const [x, cw] of [[0, w], [0, w / 2], [w / 2, w / 2]]) {
            const c = document.createElement('canvas'); c.width = cw; c.height = h;
            c.getContext('2d').drawImage(bmp, x, 0, cw, h, 0, 0, cw, h);
            out.push(c.toDataURL('image/png').split(',')[1]);
          }
          return out;
        }, { b64: raw.toString('base64'), w: 1272, h: 1048 });
        const [spread, left, right] = parts.map(p => Buffer.from(p, 'base64'));
        const [a, b] = pair === '12' ? ['01', '02'] : ['03', '04'];
        writeFileSync(`${dir}spread-${pair}.png`, spread);
        writeFileSync(`${dir}${a}.png`, left);
        writeFileSync(`${dir}${b}.png`, right);
        for (const [n, buf] of [[a, left], [b, right]]) {
          const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
          if (w !== 636 || h !== 1048) throw new Error(`${concept}/${set.name}/${n}.png is ${w}×${h}`);
        }
        files.push(`${a}.png`, `${b}.png`);
        console.log(`  ${concept}/${set.name} ${pair} ok`);
      }
      manifest.concepts[concept].sets[set.name] = { files, font: set.font, dsf: set.dsf };
    }
  }
} finally { await browser.close(); await server.close().catch(() => {}); }
manifest.generatedAt = new Date().toISOString();
writeFileSync(OUT + 'manifest.json', JSON.stringify(manifest, null, 2));
console.log('done →', OUT);
