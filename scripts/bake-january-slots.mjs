// Bakes the approved-so-far sculpture (v0.9.1 `build('dawn')`) into src/graphics/sheep/slots.json, so every device draws the
// same slots (SVG length/hit-test APIs differ slightly per browser, and one flipped collision test would renumber everything).
// Adds the "ghost" ring slots the static mask had removed: a turning ring needs its whole circle or the gap travels with it.
// usage: node scripts/bake-january-slots.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL('design-system/labs/dajeongrok/january-code-art/living-v9.1.html').href);
const data = await page.evaluate(() => {
  /* global build, isParticle, TAU */
  const slots = build('dawn'), CX = 484, CY = 198, ghosts = [];
  [45, 63, 82, 103, 124].forEach((r, j) => {
    const own = slots.filter(s => s.ring && Math.abs(s.trackLength / TAU - r) < 1), main = own.filter(s => !s.relief), bands = own.filter(s => s.relief);
    const n = Math.max(1, Math.round((TAU * r) / (j % 2 ? 9.8 : 9.2)));
    const at = (list, i) => list.some(s => Math.round(s.trackT * n - 0.5) === i);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, a = t * TAU, tan = a + Math.PI / 2, wrap = Math.atan2(Math.sin(tan), Math.cos(tan)), rot = wrap > Math.PI / 2 ? wrap - Math.PI : wrap < -Math.PI / 2 ? wrap + Math.PI : wrap;
      const nx = -Math.sin(wrap), ny = Math.cos(wrap), ref = main[0];
      const base = { ...ref, rotation: rot, trackT: t, phase: t * TAU, normalX: nx, normalY: ny, reserve: false, ghost: true };
      if (!at(main, i)) ghosts.push({ ...base, x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) });
      if (bands.length && !at(bands, i)) ghosts.push({ ...base, ...{ relief: true, side: -1, radius: bands[0].radius, layer: 3, size: bands[0].size, alpha: bands[0].alpha }, x: CX + r * Math.cos(a) - nx * bands[0].radius, y: CY + r * Math.sin(a) - ny * bands[0].radius });
    }
  });
  ghosts.forEach((g, i) => { g.id = 10001 + i; });
  return [...slots, ...ghosts].map(s => ({ ...s, particle: isParticle(s) }));
});
await browser.close();
const KINDS = ['leg', 'body', 'face', 'ear', 'cap', 'horn', 'sun'], ROLES = ['', 'detail', 'contour', 'curl', 'ring', 'ray'];
const r3 = v => Math.round((v ?? 0) * 1000) / 1000, r4 = v => Math.round((v ?? 0) * 1e4) / 1e4;
const col = f => data.map(f);
const out = {
  source: 'living-v9.1.html build(dawn)', kinds: KINDS, roles: ROLES, count: data.length,
  id: col(s => s.id), x: col(s => r3(s.x)), y: col(s => r3(s.y)), rot: col(s => r4(s.rotation)), size: col(s => r3(s.size)),
  alpha: col(s => r3(s.alpha)), kind: col(s => KINDS.indexOf(s.kind)), role: col(s => ROLES.indexOf(s.role ?? '')), layer: col(s => s.layer), group: col(s => s.group), stage: col(s => s.stage),
  nx: col(s => r4(s.normalX)), ny: col(s => r4(s.normalY)), t: col(s => r4(s.trackT)), len: col(s => r3(s.trackLength)), side: col(s => (s.relief ? s.side : 0)), radius: col(s => (s.relief ? r3(s.radius) : 0)),
  // bit 1 reserve · 2 particle · 4 ring · 8 ghost
  flags: col(s => (s.reserve ? 1 : 0) | (s.particle ? 2 : 0) | (s.ring ? 4 : 0) | (s.ghost ? 8 : 0)),
};
fs.writeFileSync('src/graphics/sheep/slots.json', '{\n' + Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
console.log(out.count, 'slots', data.filter(s => s.ghost).length, 'ghost', data.filter(s => s.particle).length, 'particles', data.filter(s => s.reserve).length, 'reserve', fs.statSync('src/graphics/sheep/slots.json').size, 'bytes');
const by = {}; for (const s of data) { const k = `${s.kind}/${s.role ?? '-'}/${s.particle ? 'P' : s.relief ? 'band' : 'L' + s.layer}${s.ghost ? '/ghost' : ''}`; by[k] = (by[k] ?? 0) + 1; } console.log(by);
