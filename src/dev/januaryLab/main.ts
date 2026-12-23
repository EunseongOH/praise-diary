/**
 * Comparison lab for the January artwork (dev/review only; january-lab.html is not part of the app build).
 * URL options, all optional: a / b = motion · pa / pb = palette · cmp=1 · days · t (frozen time, s) · gpu=0 · phone=1 · still=1 · late
 */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './lab.css';
import type { DiaryEntry } from '../../data/types';
import { assign, glyphKey, graphemesOf, type LatePolicy } from '../../graphics/sheep/assign';
import { SLOTS, fields, sample } from '../../graphics/sheep/geometry';
import { Sculpture } from '../../graphics/sheep/sculpture';
import { EYE_SLOT } from '../../graphics/sheep/refine';
import { ArtworkHost, type HostOptions } from '../../graphics/sheep/host';
import type { PaletteId } from '../../graphics/sheep/lighting';
import { PRESETS, type PresetId } from '../../graphics/sheep/motion/frame';
import { REPLAY, SheepArtwork, replayMomentAt, sheepOptions } from '../../graphics/sheep/SheepArtwork';
import { JANUARY_LAB_ENTRIES, STUDY_ENTRIES, day as dateOf } from './fixtures';
import { legacyCompose, type LegacyId } from './legacy';

const MOTIONS = { M4: 'M4 · v0.9 Living Sculpture', M5: 'M5 · v0.9 Expressive', M6: 'M6 · v0.9.1 Luminous Weave', M7: 'M7 · 숨 쉬는 양털', M8: 'M8 · 깊은 직조', M9: 'M9 · 넓은 유영' } as const;
const COLOURS = { C1: 'C1 · Scarlet Dawn', C2: 'C2 · Rose Silk', C3: 'C3 · Crimson & Gold', C4: 'C4 · Vermilion & Honey', C5: 'C5 · Ember Coral', C6: 'C6 · Camellia', C7: 'C7 · First Light' } as const;
type MotionId = keyof typeof MOTIONS;
const q = new URLSearchParams(location.search), options = (o: Record<string, string>, at: string) => Object.entries(o).map(([k, v]) => `<option value="${k}"${k === at ? ' selected' : ''}>${v}</option>`).join('');
const slider = (id: string, name: string, max = 150, value = 100) => `<label>${name}<input id="${id}" type="range" min="0" max="${max}" value="${value}"></label>`;

document.getElementById('root')!.innerHTML = `<main><h1>붉은 양과 해 · 엔진 비교</h1><p>가상의 일기로만 그린 연구 화면입니다. 최종안은 정해지지 않았습니다.</p>
<div class="lab"><section><div class="panes">${['a', 'b'].map(k => `<div class="pane" id="pane-${k}"><div class="stage" id="stage-${k}"></div><p class="status" id="status-${k}" role="status"></p></div>`).join('')}</div>
<p class="source" id="source">글자를 누르면 원래 일기를 보여줍니다.</p></section>
<aside>
<fieldset><legend>왼쪽</legend><label>움직임<select id="motion-a">${options(MOTIONS, q.get('a') ?? 'M7')}</select></label><label>색<select id="palette-a">${options(COLOURS, q.get('pa') ?? 'C7')}</select></label></fieldset>
<fieldset><legend>오른쪽</legend><label class="check"><input id="cmp" type="checkbox"> 나란히 비교</label><label>움직임<select id="motion-b">${options(MOTIONS, q.get('b') ?? 'M6')}</select></label><label>색<select id="palette-b">${options(COLOURS, q.get('pb') ?? 'C4')}</select></label><label class="check"><input id="canvas-b" type="checkbox"> Canvas로만 그리기</label></fieldset>
<fieldset><legend>세기</legend>${slider('structure', '구조선')}${slider('ribbon', '문자 띠')}${slider('particles', '파티클')}${slider('solar', '해')}${slider('light', '조명')}</fieldset>
<fieldset><legend>화면</legend><label class="check"><input id="gpu" type="checkbox" checked> WebGL 사용</label><label class="check"><input id="relief" type="checkbox"> 글자 가장자리 빛 (WebGL 전용)</label><label class="check"><input id="air" type="checkbox" checked> 주변 분위기광</label><label class="check"><input id="phone" type="checkbox"> 340px로 보기</label><label class="check"><input id="still" type="checkbox"> 움직임 줄이기</label><label class="check"><input id="fps60" type="checkbox"> 60fps</label>${slider('zoom', '확대', 400, 100).replace('min="0"', 'min="100"')}<div class="row"><button id="lose">WebGL 연결 끊기</button><button id="restore">다시 연결</button></div></fieldset>
<fieldset><legend>시간</legend><label><span id="clock">0.0초</span><input id="time" type="range" min="0" max="60" step="0.1" value="0"></label><div class="row"><button id="toggle">멈추기</button><button id="moment">15일 완성 연출</button></div></fieldset>
<fieldset><legend>기록</legend><label><span id="day-label"></span><input id="days" type="range" min="0" max="31" value="15"></label><label>15일 이후<select id="late">${options({ hold: '형태 유지만', density: '빈자리 채우기', weave: '반복 글자 바꾸기', flurry: '주위로 휘날리기' }, q.get('late') ?? 'flurry')}</select></label><div class="row"><button id="grow">15일 완성 재생 (앱과 같은 흐름)</button></div><textarea id="body" aria-label="시험할 문장" placeholder="시험할 문장"></textarea><div class="row"><button id="add">이날 추가</button><button id="edit">이날 수정</button><button id="del">이날 삭제</button><button id="reset">처음으로</button></div></fieldset>
</aside></div><section class="surfaces" id="surfaces"><h2>서비스 화면별 확인</h2></section></main>`;

const el = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
const on = (id: string) => el(id).checked, value = (id: string) => Number(el(id).value) / 100;
let entries: DiaryEntry[] = JANUARY_LAB_ENTRIES, serial = 0;
el('days').value = q.get('days') ?? '15'; el('cmp').checked = q.get('cmp') === '1'; el('gpu').checked = q.get('gpu') !== '0'; el('phone').checked = q.get('phone') === '1'; el('still').checked = q.get('still') === '1';

const base = sheepOptions('home', false);
function optionsFor(k: 'a' | 'b'): HostOptions {
  const motion = el<HTMLSelectElement>(`motion-${k}`).value as MotionId, old = motion === 'M4' || motion === 'M5' || motion === 'M6', preset = PRESETS[(old ? 'M7' : motion) as PresetId];
  const gain = { structure: value('structure'), ribbon: value('ribbon'), particles: value('particles'), solar: value('solar') };
  const params = old ? { ...preset, ...gain } : { ...preset, structure: preset.structure * gain.structure, ribbon: preset.ribbon * gain.ribbon, particles: preset.particles * gain.particles, solar: preset.solar * gain.solar };
  return { ...base, type: old ? { ...base.type, regular: 400, bold: 600 } : base.type, view: { params, palette: el<HTMLSelectElement>(`palette-${k}`).value as PaletteId, light: value('light'), still: on('still'), moment: null },
    gpu: on('gpu') && !(k === 'b' && on('canvas-b')), fps: on('fps60') ? 60 : 30, atmosphere: on('air'), compose: old ? legacyCompose(motion as LegacyId) : undefined,
    onStatus: s => { el(`status-${k}`).textContent = `${MOTIONS[motion]} · ${s.renderer === 'webgl' ? 'WebGL' : 'Canvas'} (${s.reason}) · ${s.glyphs}글자 · ${s.px}px`; } };
}
const hosts = { a: new ArtworkHost(el('stage-a'), optionsFor('a')), b: new ArtworkHost(el('stage-b'), optionsFor('b')) };
const each = (f: (h: ArtworkHost, k: 'a' | 'b') => void) => { f(hosts.a, 'a'); f(hosts.b, 'b'); };
const shown = () => entries.filter(e => e.entryDate <= dateOf(Number(el('days').value)) && Number(el('days').value) > 0);
function content(animate = false) {
  const late = el<HTMLSelectElement>('late').value as LatePolicy, list = shown();
  each((h, k) => { if (k === 'b' && !on('cmp')) return; const m = el<HTMLSelectElement>(`motion-${k}`).value; h.setContent(assign(list, { late, study: m === 'M4' || m === 'M5' || m === 'M6' }), animate); });
  el('day-label').textContent = `${el('days').value}일`;
}
function sync() { const b = on('cmp'); el('pane-b').hidden = !b; document.body.classList.toggle('phone', on('phone')); each((h, k) => { h.paused = paused || (k === 'b' && !b); h.setOptions(optionsFor(k)); h.setRelief(on('relief') ? 1 : 0); h.setCamera({ zoom: value('zoom'), x: focus.x, y: focus.y }); }); hosts.b.clock.t = hosts.a.clock.t; hosts.b.run(); }
let paused = false; const focus = { x: 360, y: 360 };
function pause(v: boolean) { paused = v; el('toggle').textContent = v ? '이어서 보기' : '멈추기'; each((h, k) => { h.paused = v || (k === 'b' && !on('cmp')); h.run(); }); }
function seek(t: number) { pause(true); each(h => h.seek(t)); el('time').value = String(t); el('clock').textContent = `${t.toFixed(1)}초`; }

el('cmp').addEventListener('input', () => content());
for (const id of ['cmp', 'canvas-b', 'structure', 'ribbon', 'particles', 'solar', 'light', 'gpu', 'relief', 'air', 'phone', 'still', 'fps60', 'zoom', 'palette-a', 'palette-b']) el(id).addEventListener('input', sync);
for (const id of ['motion-a', 'motion-b']) el(id).addEventListener('input', () => { sync(); content(); });
el('late').addEventListener('input', () => content()); el('days').addEventListener('input', () => { growTimers.forEach(t => window.clearTimeout(t)); growTimers = []; each(h => { h.tempo = 1; h.fadeTo(1, 0); }); content(); });
el('time').addEventListener('input', () => seek(Number(el('time').value))); el('toggle').onclick = () => pause(!paused);
el('moment').onclick = () => { pause(false); each(h => h.playMoment()); };
/** the app's 15일 완성 flow (SheepArtwork saved/complete): the day-14 picture, rewind, day 1 → 15, then the moment */
let growTimers: number[] = [];
el('grow').onclick = () => {
  growTimers.forEach(t => window.clearTimeout(t)); growTimers = []; pause(false);
  el('days').value = '15'; const full = shown(), later = (x: number, f: () => void) => growTimers.push(window.setTimeout(f, x * 1000));
  const old = (k: 'a' | 'b') => ['M4', 'M5', 'M6'].includes(el<HTMLSelectElement>(`motion-${k}`).value), late = el<HTMLSelectElement>('late').value as LatePolicy;
  const dates = assign(full).dates, upTo = (n: number, k: 'a' | 'b') => assign(full.filter(e => dates.indexOf(e.entryDate) < n), { late, study: old(k) });
  el('days').value = '14'; content(); each((h, k) => h.warm(upTo(15, k)));
  later(REPLAY.rewind[0], () => each(h => h.fadeTo(0, (REPLAY.rewind[1] - REPLAY.rewind[0]) * 1000)));
  later(REPLAY.rewind[1], () => { el('days').value = '0'; el('day-label').textContent = '0일'; each((h, k) => { if (k === 'b' && !on('cmp')) return; h.setContent(upTo(0, k)); h.fadeTo(1, 0); h.tempo = REPLAY.tempo; }); });
  dates.forEach((_, d) => later(REPLAY.first + d * REPLAY.step, () => { el('days').value = String(d + 1); el('day-label').textContent = `${d + 1}일`; each((h, k) => { if (k === 'b' && !on('cmp')) return; h.setContent(upTo(d + 1, k), true); }); }));
  later(replayMomentAt(dates.length), () => each(h => { h.tempo = 1; h.playMoment(); }));
};
const lost = { a: null as WEBGL_lose_context | null, b: null as WEBGL_lose_context | null };
el('lose').onclick = () => each((h, k) => { const c = h.layers().webgl, gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGL2RenderingContext | null; lost[k] = gl?.getExtension('WEBGL_lose_context') ?? lost[k]; lost[k]?.loseContext(); });
el('restore').onclick = () => each((_, k) => lost[k]?.restoreContext());
const today = () => dateOf(Math.max(1, Number(el('days').value))), text = () => el<HTMLTextAreaElement>('body').value;
el('add').onclick = () => { if (text().trim()) { entries = [...entries, { id: `local-${++serial}`, entryDate: today(), createdAt: `${today()}T21:00:0${serial % 10}+09:00`, body: text() }]; content(true); } };
el('edit').onclick = () => { const e = entries.find(x => x.entryDate === today()); if (e && text().trim()) { entries = entries.map(x => (x === e ? { ...e, body: text() } : x)); content(true); } };
el('del').onclick = () => { entries = entries.filter(e => e.entryDate !== today()); content(); };
el('reset').onclick = () => { entries = JANUARY_LAB_ENTRIES; el('days').value = '15'; content(); };
for (const k of ['a', 'b'] as const) el(`stage-${k}`).addEventListener('click', ev => {
  const r = el(`stage-${k}`).getBoundingClientRect(), g = hosts[k].pick(ev.clientX - r.left, ev.clientY - r.top), box = el('source'), e = g && entries.find(x => x.id === g.entryId);
  if (!g || !e) { box.textContent = '글자를 누르면 원래 일기를 보여줍니다.'; return; }
  const m = document.createElement('mark'); m.textContent = g.glyph; box.replaceChildren(`${Number(e.entryDate.slice(8))}일  `, e.body.slice(0, g.offset), m, e.body.slice(g.offset + g.glyph.length));
  const i = hosts[k].sculpture!.glyphs.indexOf(g); focus.x = hosts[k].sculpture!.frame.x[i]!; focus.y = hosts[k].sculpture!.frame.y[i]!; if (value('zoom') > 1) sync();
});
hosts.a.clock.subscribe(t => { if (hosts.a.clock.playing) { el('time').value = String(t % 60); el('clock').textContent = `${t.toFixed(1)}초`; } });

// The same component ArtworkSlot would mount, at the sizes the app uses.
const surfaces = [['home', 343], ['saved', 300], ['detail', 400], ['preview', 300], ['tile', 156]] as const;
if (q.get('surfaces') === '1') for (const [variant, width] of surfaces) {
  const f = document.createElement('figure'); f.style.width = `${width}px`; f.dataset.surface = variant; const d = document.createElement('div'); f.append(d, Object.assign(document.createElement('figcaption'), { textContent: variant })); el('surfaces').append(f);
  createRoot(d).render(createElement(SheepArtwork, { entries: JANUARY_LAB_ENTRIES.slice(0, 15), reducedMotion: on('still'), variant, label: '붉은 양과 해', playback: variant === 'saved' ? { kind: 'complete', eventId: 'sample-14' } : undefined, onPlaybackState: variant === 'saved' ? p => { f.dataset.phase = p; } : undefined }));
} else el('surfaces').hidden = true;

content(); sync(); if (q.has('t')) seek(Number(q.get('t')));
declare global { interface Window { __january: unknown } }
// for tests/january-lab
window.__january = { hosts, seek, pause, assign, entries: () => entries, studyEntries: STUDY_ENTRIES, EYE_SLOT, ArtworkHost, SheepArtwork, sheepOptions, Sculpture, PRESETS, legacyCompose, fields, sample, SLOTS, graphemesOf, glyphKey, createElement, createRoot, set: (id: string, v: string | boolean) => { const x = el(id); if (typeof v === 'boolean') x.checked = v; else x.value = v; x.dispatchEvent(new Event('input')); } };
