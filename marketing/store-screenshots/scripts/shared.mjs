import { storeEntries, READING_REFLECTION } from '../fixtures/diaries.mjs';

/** Real GPU (not SwiftShader): the 3D jar and its transmission pass need it, and frame timing becomes meaningful. */
// Windows prefers native D3D11. CI uses ANGLE SwiftShader on headless Linux,
// and the resulting screenshots need a visual-parity review before store upload.
export const GPU_ARGS = ['--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'swiftshader'),
  '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--font-render-hinting=none'];

/** Review-only markers (journey badge, devtools panel) are not product UI; they never appear in a store image. */
export const HIDE_REVIEW_UI = '.journey-review-badge,.ait-panel-root{display:none!important}'; // + the dev-only devtools panel

const SCENARIO = 'return';
/**
 * Init script for the journey review build: the scenario's state key holds the store fixture, and the device visit
 * markers say "already seen the introduction", exactly what a returning user's device holds.
 */
export function seedScript({ withoutWriter = false, reflections = true } = {}) {
  const prefix = `praise-diary:journey:${SCENARIO}:`;
  const entries = storeEntries({ withoutWriter });
  const state = { entries, reflections: reflections ? [READING_REFLECTION] : [], letterDrawUnlockedAt: '2026-12-15T20:30:00+09:00',
    postGoalCopyCounter: 0, boundaryHour: 0, reducedMotion: false, ideas: [] };
  const items = {
    [prefix + 'state:v1']: JSON.stringify(state), [prefix + 'seeded']: '1',
    [prefix + 'dajeongrok:sandbox-visit:v1:first']: '1', [prefix + 'dajeongrok:sandbox-visit:v1:month:2026-12']: '1',
    [prefix + 'dajeongrok:sandbox-visit:v1:home-hint']: '1',
  };
  return `(() => { if (sessionStorage.getItem('store-seeded')) return; sessionStorage.setItem('store-seeded', '1');
    const items = ${JSON.stringify(items)}; for (const k in items) sessionStorage.setItem(k, items[k]); })();`;
}
