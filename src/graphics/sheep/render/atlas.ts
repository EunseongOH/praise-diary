/**
 * Glyph atlas, shared by both renderers: every (grapheme, weight) of the month once, as coverage in 64 px cells, with halved
 * copies (64 → 32 → 16 → 8). Both renderers read the same coverage, so they show the same letter shapes; and at phone size
 * (4–10 px) the halved copies keep whole strokes — without them the v0.9 GPU output lost about a third of its ink.
 * Cells keep ≥ 4 px of air on each side (bleed margin). Plain arrays: no GPU object, nothing to lose.
 */
import { EM, fontOf, ink, isEmoji, toMask, type Type } from './glyph';

export const CELL_PX = 64, QUAD = CELL_PX / EM, LEVELS = 4, MAX_PAGES = 4, PAGE_PX = 2048;
/** u, v: cell corner in level-0 pixels · hx, hy: half size of the inked part around the cell centre, level-0 pixels */
export type Cell = { page: number; u: number; v: number; hx: number; hy: number };
export class Atlas {
  /** pages[p][level] = coverage, size >> level pixels square */
  readonly pages: Uint8Array[][] = [];
  readonly cells = new Map<string, Cell>();
  readonly size: number;
  constructor(keys: readonly { glyph: string; heavy: boolean }[], readonly type: Type) {
    const unique = [...new Map(keys.map(k => [Atlas.key(k.glyph, k.heavy), k]))];
    let size = 512; while (size < PAGE_PX && (size / CELL_PX) ** 2 < unique.length) size *= 2;
    this.size = size;
    const cols = size / CELL_PX, per = cols * cols, c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d', { willReadFrequently: true }); if (!g) throw new Error('canvas-2d-unavailable');
    for (let p = 0; p * per < unique.length; p++) {
      g.clearRect(0, 0, size, size); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      const here = unique.slice(p * per, (p + 1) * per).map(([key, k], i) => ({ key, k, x: (i % cols) * CELL_PX, y: Math.floor(i / cols) * CELL_PX }));
      for (const { k, x, y } of here) {
        g.save(); g.beginPath(); g.rect(x + 1, y + 1, CELL_PX - 2, CELL_PX - 2); g.clip(); // nothing can reach a neighbour
        g.font = fontOf(type, k.heavy); ink(g, k.glyph, x + CELL_PX / 2, y + CELL_PX / 2); g.restore();
        if (isEmoji(k.glyph)) toMask(g, x, y, CELL_PX, CELL_PX);
      }
      const rgba = g.getImageData(0, 0, size, size).data, full = new Uint8Array(size * size); for (let i = 0; i < full.length; i++) full[i] = rgba[i * 4 + 3]!;
      const levels = [full];
      for (let l = 1; l < LEVELS; l++) { const a = levels[l - 1]!, S = size >> (l - 1), s = size >> l, b = new Uint8Array(s * s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = y * 2 * S + x * 2; b[y * s + x] = (a[i]! + a[i + 1]! + a[i + S]! + a[i + S + 1]! + 2) >> 2; } levels.push(b); }
      this.pages.push(levels);
      for (const { key, x, y } of here) {
        let hx = 0, hy = 0;
        for (let j = 0; j < CELL_PX; j++) for (let i = 0; i < CELL_PX; i++) if (full[(y + j) * size + x + i]! > 8) { hx = Math.max(hx, Math.abs(i - 31.5) + 0.5); hy = Math.max(hy, Math.abs(j - 31.5) + 0.5); }
        this.cells.set(key, { page: p, u: x, v: y, hx, hy });
      }
    }
    c.width = c.height = 0;
  }
  static key(glyph: string, heavy: boolean) { return (heavy ? 'b' : 'r') + glyph; }
  /** the month still fits this atlas → no rebuild */
  covers(keys: readonly { glyph: string; heavy: boolean }[], type: Type) { const t = this.type; return t.family === type.family && t.regular === type.regular && t.bold === type.bold && keys.every(k => this.cells.has(Atlas.key(k.glyph, k.heavy))); }
}
