/**
 * Keeps the artwork inside its frame budget. Starts at the sharpest level the screen can use and steps down only. What to give up
 * depends on what is slow: pixels when drawing them is the cost (GPU waiting, or Canvas), frame rate when the script is the cost
 * (WebGL with a slow CPU — a blurrier picture would not be any faster there). A new level gets a fresh measuring window.
 */
export type Level = { dpr: number; fps: number };
export const MAX_PX = 1280;
export class Quality {
  private gaps: number[] = []; private work: number[] = []; private since = 0; private dprs: number[]; private rates: number[];
  readonly changes: string[] = [];
  constructor(readonly deviceDpr: number, readonly fps: number) {
    const top = Math.min(deviceDpr, 2.5);
    this.dprs = [...new Set([top, 2, 1.5, 1.25].filter(d => d <= top))]; this.rates = [...new Set([fps, 30, 20].filter(r => r <= fps))];
  }
  get level(): Level { return { dpr: this.dprs[0]!, fps: this.rates[0]! }; }
  pixels(css: number) { return Math.max(1, Math.min(MAX_PX, Math.round(css * this.dprs[0]!))); }
  /** gap: ms since the previous drawn frame · work: ms spent on this one. Returns true when the level changed. */
  observe(gap: number, work: number, gpu: boolean) {
    this.gaps.push(gap); this.work.push(work); this.since += gap;
    if (this.gaps.length < 60 && (this.since < 4000 || this.gaps.length < 5)) return false; // a very slow screen is judged after 4 s
    const budget = 1000 / this.rates[0]!, p = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)]!, g = p(this.gaps, 0.9), w = p(this.work, 0.75);
    this.gaps.length = this.work.length = 0; this.since = 0;
    const late = g > budget * 1.45, heavy = w > budget * 0.75; if (!late && !heavy) return false;
    const order = gpu && heavy ? [this.rates, this.dprs] : [this.dprs, this.rates], give = order.find(l => l.length > 1); if (!give) return false;
    give.shift(); this.changes.push(`p90 ${g.toFixed(1)} ms, work ${w.toFixed(1)} ms → dpr ${this.dprs[0]} fps ${this.rates[0]}`); return true;
  }
}
