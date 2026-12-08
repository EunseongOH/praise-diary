import { createRoot } from 'react-dom/client';
import '../../../src/styles/tokens.css';
import './studio.css';
import { CONCEPTS, type Params } from './concepts';
import { storeEntries } from '../fixtures/diaries.mjs';
import { markMounted } from './engine';

const q = new URLSearchParams(location.search);
const params: Params = {
  concept: q.get('concept') ?? 'quiet-editorial',
  pair: q.get('pair') === '34' ? '34' : '12',
  font: q.get('font') === 'sans' ? 'sans' : 'serif',
  season: q.get('season') === 'winter' ? 'winter' : 'rose',
  variant: q.get('variant') ?? '',
};

/** Canvas text never triggers web-font loading by itself: load every glyph the artboards can draw first. */
async function fontsReady() {
  // The @font-face rules live in CDN stylesheets: wait for them, or fonts.load() finds no face and quietly falls back.
  await Promise.all([...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].map(l => l.sheet ? null
    : new Promise(r => { l.addEventListener('load', r, { once: true }); l.addEventListener('error', r, { once: true }); })));
  const text = storeEntries({ season: params.season }).map(e => e.body + (e.title ?? '')).join('') + '나에게남긴칭찬이달마다작품으로오늘도다정한한줄잊고있던을하나씩꺼내요그날의다정함이오늘의행복으로';
  await Promise.all([
    document.fonts.load('480 16px "Pretendard Variable"', text), document.fonts.load('500 16px "Pretendard Variable"', text),
    document.fonts.load('600 16px "Pretendard Variable"', text),
    document.fonts.load('400 16px "Gowun Batang"', text), document.fonts.load('700 16px "Gowun Batang"', text),
  ]);
  await document.fonts.ready;
  const loaded = (family: string, weight?: string) => [...document.fonts].some(face => face.status === 'loaded'
    && face.family.replace(/"/g, '') === family && (!weight || face.weight === weight));
  const missing = [['Gowun Batang', '700'], ['Gowun Batang', '400'], ['Pretendard Variable']].filter(([f, w]) => !loaded(f!, w)).map(x => x.join(' '));
  // A store image with a fallback face is wrong: stop the capture instead of saving it.
  if (missing.length) throw new Error('fonts not loaded: ' + missing.join(', '));
}

const Concept = CONCEPTS[params.concept];
void fontsReady().catch(e => { document.title = "FONT ERROR"; throw e; }).then(() => {
  document.documentElement.dataset.font = params.font;
  createRoot(document.getElementById('root')!).render(Concept
    ? <div id="artboard" className={`artboard artboard--${params.concept}`} data-font={params.font}><Concept {...params} /></div>
    : <p>unknown concept</p>);
  requestAnimationFrame(() => requestAnimationFrame(markMounted));
});
