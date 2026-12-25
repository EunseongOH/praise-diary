import { expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
/* Text → slots, growth and 60 s of motion, checked on frame data (no pixels). Runs in the page so it uses the shipped modules. */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Lab = any;
const open = async (page: Page, q = 't=0') => { await page.goto(`/january-lab.html?${q}`); await page.waitForFunction(() => (window as Lab).__january?.hosts.a.sculpture); };

test('every glyph is a whole grapheme of a real diary body, at its original offset', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = (window as any).__january, mk = (i: number, body: string, more = {}) => ({ id: `e${i}`, entryDate: `2027-01-${String(i).padStart(2, '0')}`, createdAt: `2027-01-${String(i).padStart(2, '0')}T21:00:00+09:00`, body, ...more });
    const bodies = ['오늘도 잘했어 😊👨‍👩‍👧‍👦🇰🇷', 'Good job 2027!', '각 é ñ', '👍🏽❤️ 고마워', '...?!'];
    const es = bodies.map((b, i) => mk(i + 1, b)), a = L.assign([...es, mk(6, '숨긴 일기', { artworkExcluded: true }), mk(7, '  \n ')]);
    const by = new Map(es.map(e => [e.id, e.body]));
    return { bad: a.glyphs.filter((g: any) => by.get(g.entryId)?.substr(g.offset, g.glyph.length) !== g.glyph).length, days: a.days, n: a.glyphs.length, unique: new Set(a.glyphs.map((g: any) => g.slot)).size,
      sets: bodies.map(b => L.graphemesOf(b).map((g: any) => g.glyph)), ids: [...new Set(a.glyphs.map((g: any) => g.entryId))] };
  });
  expect(r.bad).toBe(0); expect(r.unique).toBe(r.n); expect(r.days).toBe(5); expect(r.ids).not.toContain('e6'); expect(r.ids).not.toContain('e7');
  expect(r.sets[0]).toEqual(['오', '늘', '도', '잘', '했', '어', '😊', '👨‍👩‍👧‍👦', '🇰🇷']); // emoji sequences stay whole
  expect(r.sets[1]).toEqual([...'Goodjob2027']);
  expect(r.sets[2]).toEqual(['각', 'é', 'ñ']); expect(r.sets[3]!.slice(0, 2)).toEqual(['👍🏽', '❤️']);
  expect(r.sets[4]).toEqual([...'...?!']); // punctuation only when there is nothing else
});

test('the eye is the roundest glyph of its own diary, at its own offset', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = (window as any).__january, eye = L.EYE_SLOT, mk = (i: number, body: string) => ({ id: `e${i}`, entryDate: `2027-01-${String(i).padStart(2, '0')}`, createdAt: `2027-01-${String(i).padStart(2, '0')}T21:00:00+09:00`, body });
    const pick = (b7: string) => { const es = Array.from({ length: 7 }, (_, i) => mk(i + 1, i === 6 ? b7 : '오늘 하루도 고생했다')), g = L.assign(es).glyphs.find((x: any) => x.slot === eye); return g && { glyph: g.glyph, ok: b7.substr(g.offset, g.glyph.length) === g.glyph && g.entryId === 'e7' }; };
    return { eye, a: pick('퇴근길에 붕어빵을 샀다'), b: pick('가나다라마바사') };
  });
  expect(r.eye).toBeGreaterThan(0); expect(r.a).toEqual({ glyph: '붕', ok: true }); expect(r.b?.ok).toBe(true);
});

test('growth 0–31: dates open regions, same-day text only adds density, nothing already placed moves', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = (window as any).__january, all = L.entries(), keys = (es: any[], o = {}) => new Set(L.assign(es, o).glyphs.map(L.glyphKey)), missing = (a: Set<string>, b: Set<string>) => [...a].filter(k => !b.has(k)).length;
    const counts: number[] = [], lost: number[] = [];
    for (let d = 0; d <= 31; d++) { counts.push(L.assign(all.slice(0, d)).glyphs.length); if (d) lost.push(missing(keys(all.slice(0, d - 1)), keys(all.slice(0, d)))); }
    const ten = all.slice(0, 10), first = { ...ten[2] }, more = { ...first, id: 'same-day', createdAt: first.createdAt.replace(/T.*/, 'T23:59:00+09:00'), body: '같은 날 하나 더 남긴 기록' };
    const A = L.assign(ten), B = L.assign([...ten, more]);
    const edited = ten.map((e: any, i: number) => (i === 4 ? { ...e, body: '고쳐 쓴 문장' } : e)), E = L.assign(edited), others = (x: any) => new Set(x.glyphs.filter((g: any) => g.entryId !== ten[4].id).map(L.glyphKey));
    const last = L.assign(ten.slice(0, 9)), gone = L.assign(ten.filter((_: any, i: number) => i !== 4));
    const back = { id: 'late-writing', entryDate: ten[0].entryDate.replace(/-\d\d$/, '-31'), createdAt: '2027-01-31T22:00:00+09:00', body: '나중에 적은 이전 날' }, five = all.slice(1, 6), bf = { ...back, entryDate: all[0].entryDate };
    const late = (p: string) => { const at15 = keys(all.slice(0, 15), { late: p }); let moved = 0, changed: number[] = []; let prev = L.assign(all.slice(0, 15), { late: p }); for (let d = 16; d <= 31; d++) { const n = L.assign(all.slice(0, d), { late: p }); const k = new Set(n.glyphs.map(L.glyphKey)); changed.push([...k].filter(x => !new Set(prev.glyphs.map(L.glyphKey)).has(x as string)).length); if (n.glyphs.length < prev.glyphs.length) moved++; prev = n; } return { moved, changed, kept: missing(at15, new Set(prev.glyphs.map(L.glyphKey))), n: prev.glyphs.length, at15: at15.size }; };
    return { counts, lost, same: { stages: [A.stages, B.stages], lost: missing(keys(ten), keys([...ten, more])), added: B.glyphs.length - A.glyphs.length, from: [...new Set(B.glyphs.filter((g: any) => g.entryId === 'same-day').map((g: any) => L.SLOTS[g.slot].stage))] },
      edit: { others: missing(others(A), others(E)), stages: E.stages, text: E.glyphs.filter((g: any) => g.entryId === ten[4].id).every((g: any) => '고쳐 쓴 문장'.includes(g.glyph)) }, removed: { last: last.stages, mid: gone.stages, any: gone.glyphs.some((g: any) => g.entryId === ten[4].id) },
      backfill: missing(keys(five), keys([...five, bf])), hold: late('hold'), density: late('density'), weave: late('weave'), flurry: late('flurry'),
      air: (() => { const A = L.assign(all, { late: 'flurry' }), S = new L.Sculpture(A), air = S.slots.map((s: any, i: number) => (s.air ? i : -1)).filter((i: number) => i >= 0), v = { params: L.PRESETS.M7, palette: 'C7', light: 1, still: false, moment: null };
        let jump = 0, prev: number[] | null = null, travel = 0, first: number[] = []; for (let f = 0; f < 30 * 40; f++) { const F = S.compose(10 + f / 30, v), xy = air.flatMap((i: number) => [F.x[i], F.y[i]]); if (!f) first = xy; if (prev) for (let k = 0; k < xy.length; k += 2) jump = Math.max(jump, Math.hypot(xy[k] - prev[k], xy[k + 1] - prev[k + 1])); prev = xy; }
        for (let k = 0; k < first.length; k += 2) travel += Math.hypot(prev![k] - first[k], prev![k + 1] - first[k + 1]) / (first.length / 2);
        const inside = air.filter((i: number) => S.frame.x[i] < 0 || S.frame.x[i] > 720 || S.frame.y[i] < 0 || S.frame.y[i] > 720).length;
        return { n: air.length, jump, travel, inside }; })() };
  });
  expect(r.counts[0]).toBe(0);
  for (let d = 1; d <= 15; d++) { expect(r.counts[d]!, `day ${d} adds a region`).toBeGreaterThan(r.counts[d - 1]!); expect(r.lost[d - 1], `day ${d} keeps what was there`).toBe(0); }
  expect(new Set(r.counts.slice(15)).size).toBe(1); // after day 15 the default holds the finished form
  expect(r.same.stages).toEqual([10, 10]); expect(r.same.lost).toBe(0); expect(r.same.added).toBeGreaterThan(0); expect(r.same.from).toEqual([3]);
  expect(r.edit).toEqual({ others: 0, stages: 10, text: true }); expect(r.removed).toEqual({ last: 9, mid: 9, any: false });
  expect(r.backfill).toBe(0); // a diary written later for an earlier date does not renumber the others
  expect(r.hold.changed.every((c: number) => c === 0)).toBe(true);
  expect(r.density.kept).toBe(0); expect(r.density.moved).toBe(0); expect(r.density.changed.some((c: number) => c > 0)).toBe(true);
  expect(r.flurry.kept).toBe(0); expect(r.flurry.moved).toBe(0); expect(r.flurry.changed.every((c: number) => c > 0 && c <= 36)).toBe(true); // flies around; the form never changes
  expect(r.air.n).toBe(r.flurry.changed.reduce((a: number, b: number) => a + b, 0)); expect(r.air.jump).toBeLessThan(3); expect(r.air.travel).toBeGreaterThan(40); expect(r.air.inside).toBe(0);
  expect(r.weave.n).toBe(r.weave.at15); expect(r.weave.changed.some((c: number) => c > 0)).toBe(true);
  console.log('counts', r.counts.join(' '), '| density +', r.density.changed.join(' '), '| weave ~', r.weave.changed.join(' '), '| flurry', JSON.stringify(r.air));
});

test('the wool closes without stray glyphs, and the sun rises from behind the back to its place', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = (window as any).__january, all = L.entries(), v = { params: L.PRESETS.M7, palette: 'C7', light: 1, still: false, moment: null }, at = (n: number) => L.assign(all.slice(0, n));
    const lines = (n: number) => { const s = new L.Sculpture(at(n)); return s.slots.filter((o: any) => o.fleece && o.layer === 2 && !o.side && !o.particle && !(o.until && o.until <= n)); };
    // a line glyph with no other line glyph within 60 units would float on its own
    const alone = Array.from({ length: 9 }, (_, i) => { const l = lines(i + 1); return l.filter((a: any) => l.filter((b: any) => b !== a && Math.hypot(a.x - b.x, a.y - b.y) < 60).length < 2).length; });
    // a tuft that grows in front covers letters; it never takes them out of the picture's data, and before that day they are visible
    const cover = (() => { const a = at(9), s = new L.Sculpture(a), f = s.compose(30, v), hid = s.slots.map((o: any, i: number) => (o.until && o.until <= 9 ? i : -1)).filter((i: number) => i >= 0); const shown = hid.filter((i: number) => f.alpha[i] > 0.02).length;
      const early = Math.min(...hid.map((i: number) => s.slots[i].until - s.slots[i].stage)); return { n: hid.length, shown, early }; })();
    const rest = [10, 11, 12, 13, 14, 15].map(n => new L.Sculpture(at(n)).sunrise.sunk(100));
    // one save a day apart, then the 0 → 15 replay: the sun only ever goes up, without a step
    const run = (step: number, tempo: number) => { let s = new L.Sculpture(at(9)), worst = 0, back = 0, prev = s.sunrise.sunk(20, tempo), day = 9; for (let f = 1; f <= 30 * (6 * step + 4); f++) { const t = 20 + f / 30; if (day < 15 && f / 30 >= (day - 9) * step) { day++; s = new L.Sculpture(at(day), s, t, tempo); } const y = s.sunrise.sunk(t, tempo); worst = Math.max(worst, Math.abs(y - prev)); back = Math.max(back, y - prev); prev = y; } return { worst, back, end: prev }; };
    const s = new L.Sculpture(at(10), new L.Sculpture(at(9)), 20), f = s.compose(30, v), seen = s.slots.filter((o: any, i: number) => o.kind === 'sun' && f.alpha[i] > 0.2).length, own = s.slots.filter((o: any) => o.kind === 'sun').length;
    return { alone, cover, rest, saves: run(3, 1), replay: run(0.19, 2.5), seen, own, nine: at(9).glyphs.some((g: any) => L.SLOTS[g.slot].kind === 'sun'), ten: at(10).glyphs.filter((g: any) => g.entryId === all[9].id).every((g: any) => L.SLOTS[g.slot].kind === 'sun') };
  });
  expect(r.alone).toEqual(Array(9).fill(0));
  expect(r.cover.n).toBeGreaterThan(50); expect(r.cover.shown).toBe(0); expect(r.cover.early).toBeGreaterThan(0);
  expect(r.rest).toEqual([...r.rest].sort((a, b) => b - a)); expect(r.rest[5]).toBe(0); expect(r.rest[0]!).toBeGreaterThan(r.rest[1]!);
  for (const run of [r.saves, r.replay]) { expect(run.back).toBeLessThan(1e-6); expect(run.worst).toBeLessThan(8); expect(run.end).toBeCloseTo(0, 5); }
  expect(r.nine).toBe(false); expect(r.ten).toBe(true); // the back is closed on day 9; day 10 belongs to the sun
  expect(r.seen).toBeGreaterThan(15); expect(r.seen).toBeLessThan(r.own); // the first edge of the sun is readable, the rest is behind the sheep
});

for (const ids of [['M7'], ['M8'], ['M9'], ['M4', '@review'], ['M5', '@review'], ['M6', '@review']]) test(`72 s of motion ${ids.join(' ')}: inside the silhouette, no jumps, varied speeds, no gap in the rings, no still clones`, async ({ page }) => {
  test.setTimeout(600000); await open(page);
  const rows = await page.evaluate((id) => {
    const L = (window as any).__january, F = L.fields(), a = L.assign(L.entries().slice(0, 15)), out: any[] = [];
    {
      const old = id < 'M7', sc = new L.Sculpture(old ? L.assign(L.entries().slice(0, 15), { study: true }) : a), v = { params: old ? { ...L.PRESETS.M7, structure: 1, ribbon: 1, particles: 1, solar: 1 } : L.PRESETS[id], palette: 'C5', light: 1, still: false, moment: null }, f = old ? L.legacyCompose(id) : null;
      const n = sc.n, fps = 30, S = sc.slots, px = new Float32Array(n), py = new Float32Array(n), pa = new Float32Array(n), ps = new Float32Array(n), pc = new Uint8Array(n * 3), path = new Float32Array(n), minX = new Float32Array(n).fill(1e9), maxX = new Float32Array(n).fill(-1e9), minY = new Float32Array(n).fill(1e9), maxY = new Float32Array(n).fill(-1e9), minZ = new Float32Array(n).fill(1e9), maxZ = new Float32Array(n).fill(-1e9);
      let jump = 0, jumpWho = '', alphaJump = 0, sizeJump = 0, colourJump = 0, outside = 0, worst = 0, gap = 0, touch = 0, pairs = 0, nan = 0;
      const parts = S.map((s: any, i: number) => (s.particle ? i : -1)).filter((i: number) => i >= 0);
      for (let k = 0; k <= 75 * fps; k++) {
        const t = k / fps, fr = f ? f(sc, t, v) : sc.compose(t, v); if (t < 3) { for (let i = 0; i < n; i++) { px[i] = fr.x[i]; py[i] = fr.y[i]; pa[i] = fr.alpha[i]; ps[i] = fr.size[i]; } pc.set(fr.rgb); continue; }
        for (let i = 0; i < n; i++) {
          const s = S[i]; if (s.ghost && old) continue;
          if (!Number.isFinite(fr.x[i] + fr.y[i] + fr.size[i] + fr.alpha[i])) nan++;
          const d = Math.hypot(fr.x[i] - px[i], fr.y[i] - py[i]); path[i] += d; if (d > jump) { jump = d; jumpWho = `${s.kind}/${s.role}${s.particle ? '/particle' : s.side ? '/band' : ''} t=${t.toFixed(2)}`; }
          alphaJump = Math.max(alphaJump, Math.abs(fr.alpha[i] - pa[i])); sizeJump = Math.max(sizeJump, Math.abs(fr.size[i] - ps[i]) / ps[i]); for (let c = 0; c < 3; c++) colourJump = Math.max(colourJump, Math.abs(fr.rgb[i * 3 + c] - pc[i * 3 + c]));
          minX[i] = Math.min(minX[i], fr.x[i]); maxX[i] = Math.max(maxX[i], fr.x[i]); minY[i] = Math.min(minY[i], fr.y[i]); maxY[i] = Math.max(maxY[i], fr.y[i]); minZ[i] = Math.min(minZ[i], fr.z[i]); maxZ[i] = Math.max(maxZ[i], fr.z[i]);
          if (s.kind !== 'sun') { const o = -L.sample(F.sheep, fr.x[i], fr.y[i]); const rest = Math.max(0, -L.sample(F.sheep, s.x, s.y)); worst = Math.max(worst, o - rest); }
          px[i] = fr.x[i]; py[i] = fr.y[i]; pa[i] = fr.alpha[i]; ps[i] = fr.size[i];
        }
        pc.set(fr.rgb);
        // the swimming itself, before the whole fleece (outline and particles together) breathes by up to ~3 units
        if (!old) parts.forEach((i: number, q: number) => { if (L.sample(F.sheep, sc.particles.x[q], sc.particles.y[q]) < 0) outside++; });
        if (k % 15 === 0) {
          for (let ring = 0; ring < 5; ring++) { // widest empty angle in the open sky
            const at = S.flatMap((s: any, i: number) => (s.ring && !s.side && Math.round((s.len / (Math.PI * 2) - 45) / 20) === ring ? [Math.atan2(fr.y[i] - 198, fr.x[i] - 484) * (fr.alpha[i] > 0.1 ? 1 : NaN)] : [])).filter((x: number) => x < -0.05 && x > -Math.PI + 0.05).sort((x: number, y: number) => x - y);
            for (let i = 1; i < at.length; i++) gap = Math.max(gap, (at[i] - at[i - 1]) * (45 + ring * 20));
          }
          for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) { const A = parts[i], B = parts[j]; if (Math.abs(fr.x[A] - fr.x[B]) < 12 && fr.alpha[A] > 0.2 && fr.alpha[B] > 0.2) { const d = Math.hypot(fr.x[A] - fr.x[B], fr.y[A] - fr.y[B]); if (d < (S[A].size + S[B].size) * 0.5) touch++; } }
          pairs += parts.length;
        }
      }
      const med = (x: number[]) => x.sort((p, q) => p - q)[x.length >> 1] ?? 0, pick = (g: (s: any) => boolean, h: (i: number) => number) => med(S.flatMap((s: any, i: number) => (g(s) && !(s.ghost && old) ? [h(i)] : [])));
      const span = (i: number) => Math.hypot(maxX[i]! - minX[i]!, maxY[i]! - minY[i]!), isP = (s: any) => s.particle, isB = (s: any) => s.side && s.kind !== 'sun', isS = (s: any) => !s.particle && !s.side && s.kind !== 'sun';
      const speeds = parts.map((i: number) => path[i]! / 72), mean = speeds.reduce((x: number, y: number) => x + y, 0) / speeds.length, sd = Math.sqrt(speeds.reduce((x: number, y: number) => x + (y - mean) ** 2, 0) / speeds.length);
      const r = (x: number) => +x.toFixed(2);
      out.push({ id, nan, jump: r(jump), jumpWho, alphaJump: r(alphaJump), sizeJump: r(sizeJump), colourJump, outside, worst: r(worst), ringGap: r(gap), touchPct: r((100 * touch) / pairs), particleSpan: r(pick(isP, span)), particleStill: parts.filter((i: number) => span(i) < 3).length, particleSpeed: r(mean), speedSpread: r(sd / mean), particleZ: r(pick(isP, i => maxZ[i]! - minZ[i]!)), bandSpan: r(pick(isB, span)), bandZ: r(pick(isB, i => maxZ[i]! - minZ[i]!)), lineSpan: r(pick(isS, span)), lineZ: r(pick(isS, i => maxZ[i]! - minZ[i]!)) });
    }
    return out;
  }, ids[0]!);
  for (const r of rows) console.log(JSON.stringify(r));
  for (const r of rows.filter(x => x.id >= 'M7')) {
    expect(r.nan, r.id).toBe(0); expect(r.jump, `${r.id} ${r.jumpWho}`).toBeLessThan(3); expect(r.alphaJump, r.id).toBeLessThan(0.08); expect(r.sizeJump, r.id).toBeLessThan(0.05); expect(r.colourJump, r.id).toBeLessThan(16);
    expect(r.outside, r.id).toBe(0); expect(r.worst, `${r.id} any glyph beyond its resting outline`).toBeLessThan(8.5); expect(r.touchPct, `${r.id} overlapping particles`).toBeLessThan(15); expect(r.ringGap, `${r.id} largest hole in a ring`).toBeLessThan(26); expect(r.speedSpread, r.id).toBeGreaterThan(0.15); expect(r.particleStill, r.id).toBe(0);
  }
});

test('the same time always gives the same picture, forwards or after a jump back', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => { const L = (window as any).__january, sc = new L.Sculpture(L.assign(L.entries().slice(0, 15))), v = { params: L.PRESETS.M7, palette: 'C5', light: 1, still: false, moment: null }; const a = Array.from(sc.compose(12.34, v).x); sc.compose(31, v); const b = Array.from(sc.compose(12.34, v).x); return Math.max(...a.map((x: any, i) => Math.abs(x - (b[i] as number)))); })).toBe(0);
});

test('adding a diary mid-motion moves nothing that is already there', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = (window as any).__january, v = { params: L.PRESETS.M7, palette: 'C5', light: 1, still: false, moment: null }, A = L.assign(L.entries().slice(0, 9)), B = L.assign(L.entries().slice(0, 10)), one = new L.Sculpture(A); one.compose(20, v);
    const at = new Map(A.glyphs.map((g: any, i: number) => [L.glyphKey(g), [one.frame.x[i], one.frame.y[i]]])), two = new L.Sculpture(B, one, 20), f = two.compose(20, v); let worst = 0, born = 0;
    B.glyphs.forEach((g: any, i: number) => { const o = at.get(L.glyphKey(g)) as number[] | undefined; if (o) worst = Math.max(worst, Math.hypot(f.x[i] - o[0]!, f.y[i] - o[1]!)); else born = Math.max(born, f.alpha[i]); }); return { worst, born };
  });
  expect(r.worst).toBeLessThan(0.01); expect(r.born).toBeLessThan(0.01); // new glyphs start invisible
});

test('the 15-day completion study returns to exactly the normal motion', async ({ page }) => {
  await open(page);
  const d = await page.evaluate(() => { const L = (window as any).__january, sc = new L.Sculpture(L.assign(L.entries().slice(0, 15))), v = { params: L.PRESETS.M7, palette: 'C5', light: 1, still: false, moment: null }; const snap = (m: number | null) => { const f = sc.compose(20, { ...v, moment: m }); return S.map((i: number) => [f.x[i], f.y[i]]); }, S = sc.slots.flatMap((s: any, i: number) => (s.kind !== 'sun' ? [i] : [])); const a = snap(null), b = snap(6.01); return Math.max(...a.map((p: number[], i: number) => Math.hypot(p[0]! - b[i]![0]!, p[1]! - b[i]![1]!))); });
  expect(d).toBe(0);
});

// The v0.9 / v0.9.1 studies stay untouched; the ports used for comparison must match them glyph by glyph.
for (const [file, style, id] of [['living-v9', 'all', 'M4'], ['living-v9', 'express', 'M5'], ['living-v9.1', 'weave', 'M6']] as const) test(`${id} port equals ${file}.html`, async ({ page, context }) => {
  test.setTimeout(400000);
  const study = await context.newPage(); await study.goto(pathToFileURL(`design-system/labs/dajeongrok/january-code-art/${file}.html`).href); await study.waitForTimeout(800); await open(page);
  for (const day of [1, 8, 15]) {
    const src = await study.evaluate(([day, style]) => { /* page globals */ const run = (0, eval) as (s: string) => any; return run(`(()=>{ frame=performance.now()+1e9; $('day').value=${day}; $('day').oninput({target:$('day')}); $('motionStyle').value='${style}'; $('pAmount').value=100; $('wAmount').value=100; $('sAmount').value=100; $('motionAmount').value=100; const t=Math.round(performance.now()+25000); draw(t); return { t, f: v9Frames.map(f=>[f.s.id,f.worldX,f.worldY,f.z,f.rot,f.sz,f.opacity,f.s.glyph,f.s.entryId,f.s.index,...f.color.match(/[\\d.]+/g).slice(0,3).map(Number)]) }; })()`); }, [day, style] as const);
    const diff = await page.evaluate(([src, day, id]) => {
      const L = (window as any).__january, sc = new L.Sculpture(L.assign(L.studyEntries.slice(0, day as number), { study: true })), f = L.legacyCompose(id)(sc, (src as any).t / 1000, { params: { ...L.PRESETS.M7, structure: 1, ribbon: 1, particles: 1, solar: 1 }, palette: 'C1', light: 1, still: false, moment: null });
      const at = new Map(sc.slots.map((s: any, i: number) => [s.id, i])), worst = { missing: 0, off: 0, xy: 0, z: 0, rot: 0, size: 0, alpha: 0, glyph: 0 };
      for (const r of (src as any).f) { const i = at.get(r[0]) as number | undefined; if (i == null) { worst.missing++; continue; } const d = Math.hypot(f.x[i] - r[1], f.y[i] - r[2]); worst.xy = Math.max(worst.xy, d); if (d > 0.1 || Math.abs(f.alpha[i] - r[6]) > 0.03) worst.off++; worst.z = Math.max(worst.z, Math.abs(f.z[i] - r[3])); worst.rot = Math.max(worst.rot, Math.abs(f.rot[i] - r[4])); worst.size = Math.max(worst.size, Math.abs(f.size[i] - r[5])); worst.alpha = Math.max(worst.alpha, Math.abs(f.alpha[i] - r[6])); if (sc.glyphs[i].glyph !== r[7]) worst.glyph++; }
      return { ...worst, n: (src as any).f.length };
    }, [src, day, id] as const);
    console.log(id, 'day', day, JSON.stringify(diff));
    expect(diff.n).toBeGreaterThan(50); expect(diff.missing).toBe(0); expect(diff.glyph).toBe(0); 
    // slots are stored to 0.01 units; a glyph exactly on an outline can fall on the other side of the study's inside/outside test
    expect(diff.off / diff.n).toBeLessThan(0.005); expect(diff.xy).toBeLessThan(12); expect(diff.z).toBeLessThan(0.1); expect(diff.rot).toBeLessThan(0.01); expect(diff.size).toBeLessThan(0.05);
  }
});
