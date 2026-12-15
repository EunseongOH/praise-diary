// P0: does the v0.9 / v0.9.1 direct-glyph WebGL path really draw? Compares its pixels with the Canvas frame of the same time.
// usage: node scripts/january-baseline-gpu.mjs <outDir> [--software]
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
const out = process.argv[2] ?? 'artifacts/january-lab/baseline', soft = process.argv.includes('--software');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'] });
const rows = [];
for (const v of ['living-v9', 'living-v9.1']) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 1100 } });
  const logs = []; page.on('console', m => logs.push(m.text())); page.on('pageerror', e => logs.push('pageerror ' + e.message));
  await page.goto(pathToFileURL(`design-system/labs/dajeongrok/january-code-art/${v}.html`).href);
  await page.waitForTimeout(1500);
  const gpu = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl'); const e = gl?.getExtension('WEBGL_debug_renderer_info'); return gl ? String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) + ' maxTex ' + gl.getParameter(gl.MAX_TEXTURE_SIZE) : 'none'; });
  for (const day of [0, 1, 5, 10, 15]) for (const strength of [0, 65]) {
    const r = await page.evaluate(([day, strength]) => {
      /* global $, sync, draw, v9Frames, canvas */
      const loopOff = performance.now() + 1e9; frame = loopOff; // stop the page's own loop
      $('day').value = day; $('day').oninput({ target: $('day') }); $('shaderStrength').value = strength;
      const t = performance.now() + 20000; draw(t);
      const px = c => { const k = document.createElement('canvas'); k.width = k.height = 720; const g = k.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#1E1C27'; g.fillRect(0, 0, 720, 720); for (const x of c) g.drawImage(x, 0, 0); return g.getImageData(0, 0, 720, 720).data; };
      const A = px([canvas]), B = px([$('backdropArt'), $('atlasArt')]), back = px([$('backdropArt')]);
      let sum = 0, max = 0, big = 0, inkA = 0, inkB = 0, lumA = 0, lumB = 0;
      for (let i = 0; i < A.length; i += 4) { let d = 0, a = 0, b = 0; for (let k = 0; k < 3; k++) { d = Math.max(d, Math.abs(A[i + k] - B[i + k])); a += A[i + k] - back[i + k]; b += B[i + k] - back[i + k]; } sum += d; max = Math.max(max, d); if (d > 48) big++; if (a > 60) inkA++; if (b > 60) inkB++; lumA += a / 3; lumB += b / 3; }
      return { status: $('gpuStatus').textContent, glyphs: v9Frames.length, atlasVisible: getComputedStyle($('atlasArt')).visibility, meanDiff: +(sum / (720 * 720)).toFixed(3), maxDiff: max, pixelsOver48: big, inkCanvas: inkA, inkGL: inkB, energyCanvas: Math.round(lumA), energyGL: Math.round(lumB) };
    }, [day, strength]);
    rows.push({ v, day, strength, ...r });
    if (strength === 65) for (const [n, id] of [['canvas', 'art'], ['webgl', 'atlasArt']]) {
      const url = await page.evaluate(id => { const k = document.createElement('canvas'); k.width = k.height = 720; const g = k.getContext('2d'); if (id === 'atlasArt') g.drawImage($('backdropArt'), 0, 0); g.drawImage($(id), 0, 0); return k.toDataURL('image/png'); }, id);
      fs.writeFileSync(`${out}/${v}-d${day}-${n}.png`, Buffer.from(url.split(',')[1], 'base64'));
    }
  }
  console.log(v, gpu, logs);
  await page.close();
}
console.table(rows.map(({ status, ...r }) => ({ ...r, status: status.slice(0, 24) })));
fs.writeFileSync(`${out}/baseline${soft ? '-software' : ''}.json`, JSON.stringify(rows, null, 1));
await browser.close();
