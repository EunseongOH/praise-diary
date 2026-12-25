/**
 * Colour and light. A material is a ramp from its shadow to its highlight, interpolated in OKLab; light only decides WHERE on the
 * ramp a glyph sits. So brighter never means paler red: the ramp itself goes deep rose → vermilion → coral → apricot.
 * Ramps are baked to 64-step tables, so a frame does table lookups instead of colour math.
 * The sun is a point light at its real place in the scene; before any ring exists (days 1–9) a neutral light from above is used.
 */
import { SUN_X, SUN_Y, clamp, type Slot } from './geometry';
import type { Frame } from './motion/frame';
import { sunkAt } from './motion/sunrise';

export const MATERIALS = ['wool', 'curl', 'band', 'drift', 'face', 'horn', 'ring', 'ringBand', 'ray'] as const;
export type Material = (typeof MATERIALS)[number];
export function materialOf(s: Slot): number {
  const m: Material = s.kind === 'sun' ? (s.role === 'ray' ? 'ray' : s.side ? 'ringBand' : 'ring') : s.particle ? 'drift' : s.kind === 'horn' || (s.fleece && s.kind === 'leg' && s.role === 'detail') ? 'horn'
    : s.kind === 'face' || s.kind === 'ear' || (s.fleece && s.kind === 'leg') ? 'face' : s.side ? 'band' : s.layer < 2 ? 'drift' : s.role === 'curl' ? 'curl' : 'wool';
  return MATERIALS.indexOf(m);
}

type Lab = [number, number, number];
const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const encode = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export function hexLab(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16))) as Lab;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const lch = (L: number, C: number, h: number): Lab => [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
/** OKLab → sRGB bytes; out-of-gamut colours lose chroma, not lightness or hue. */
export function labRgb([L, a, b]: Lab, step = 0.95): Lab {
  for (let left = 1; ; left *= step) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (left < 0.28 || c.every(v => v > -0.0005 && v < 1.0005)) return c.map(v => Math.round(encode(clamp(v)))) as Lab;
    a *= step; b *= step;
  }
}

type Ramp = [Lab, Lab, Lab, Lab];
const STOPS = [0, 0.35, 0.7, 1];
const hexRamp = (...h: [string, string, string, string]) => h.map(hexLab) as Ramp;
/** C1–C4: the v0.9 / v0.9.1 palettes (shadow, main, main light, highlight, gold, gold light). Kept for comparison. */
export const V9 = {
  C1: ['#C95A50', '#FF887B', '#FFAC96', '#FFD1A6', '#F2B94B', '#FFE29A'], C2: ['#B86A86', '#F08EAA', '#D9A1AE', '#F7C2A9', '#E7B56A', '#FFF0C0'],
  C3: ['#D34B59', '#FF766B', '#FF9E85', '#FFD0A4', '#F5B33D', '#FFE6A0'], C4: ['#B93B59', '#FF665C', '#FF9B7D', '#FFCD9B', '#F9B93D', '#FFF0B2'],
} as const;
const fromV9 = (p: readonly string[]): Record<Material, Ramp> => {
  const [a, b, c, d, g, h] = p as [string, string, string, string, string, string];
  const red = hexRamp(a, b, c, d), gold = hexRamp(g, g, h, h);
  return { wool: red, curl: red, band: red, drift: red, face: red, horn: hexRamp(b, c, d, d), ring: gold, ringBand: gold, ray: gold };
};
const r = (...s: [number, number, number][]) => s.map(v => lch(...v)) as Ramp;
/** New studies, OKLCH [lightness, chroma, hue]. None is approved. */
const NEW: Record<'C5' | 'C6' | 'C7', Record<Material, Ramp>> = {
  // C5 Ember Coral — the clearest red: vermilion in front, deep rose behind, apricot only where the sun really reaches
  C5: {
    wool: r([0.52, 0.185, 14], [0.655, 0.225, 25], [0.755, 0.17, 37], [0.895, 0.095, 66]), curl: r([0.5, 0.185, 10], [0.64, 0.225, 23], [0.745, 0.175, 35], [0.905, 0.095, 68]),
    band: r([0.4, 0.14, 1], [0.575, 0.195, 14], [0.73, 0.175, 32], [0.88, 0.105, 62]), drift: r([0.44, 0.125, 358], [0.6, 0.15, 12], [0.76, 0.125, 38], [0.9, 0.08, 72]),
    face: r([0.57, 0.175, 19], [0.7, 0.175, 29], [0.81, 0.115, 47], [0.93, 0.055, 75]), horn: r([0.6, 0.12, 42], [0.75, 0.125, 58], [0.86, 0.1, 74], [0.955, 0.05, 88]),
    ring: r([0.62, 0.135, 66], [0.77, 0.16, 77], [0.87, 0.15, 88], [0.96, 0.075, 98]), ringBand: r([0.48, 0.1, 56], [0.65, 0.135, 68], [0.8, 0.14, 82], [0.94, 0.085, 96]), ray: r([0.6, 0.145, 56], [0.76, 0.165, 70], [0.87, 0.14, 85], [0.97, 0.06, 98]),
  },
  // C6 Camellia — a truer, cooler red with wine shadows; the sun is the only warm thing
  C6: {
    wool: r([0.49, 0.19, 12], [0.62, 0.235, 22], [0.7, 0.2, 26], [0.87, 0.09, 48]), curl: r([0.47, 0.185, 8], [0.605, 0.23, 20], [0.695, 0.2, 25], [0.88, 0.09, 50]),
    band: r([0.37, 0.135, 352], [0.54, 0.195, 8], [0.68, 0.19, 20], [0.85, 0.11, 42]), drift: r([0.42, 0.13, 345], [0.58, 0.165, 2], [0.72, 0.14, 18], [0.88, 0.08, 50]),
    face: r([0.55, 0.185, 16], [0.68, 0.18, 22], [0.79, 0.12, 34], [0.92, 0.055, 65]), horn: r([0.6, 0.1, 30], [0.74, 0.105, 45], [0.85, 0.085, 65], [0.95, 0.045, 85]),
    ring: r([0.64, 0.14, 72], [0.79, 0.16, 83], [0.89, 0.14, 94], [0.97, 0.065, 102]), ringBand: r([0.48, 0.1, 60], [0.66, 0.135, 74], [0.82, 0.135, 88], [0.95, 0.08, 98]), ray: r([0.62, 0.145, 62], [0.78, 0.16, 76], [0.89, 0.13, 90], [0.97, 0.06, 100]),
  },
  // C7 First Light — softer and lighter: coral-orange wool, peach light
  C7: {
    wool: r([0.56, 0.165, 22], [0.69, 0.185, 32], [0.79, 0.14, 46], [0.92, 0.075, 74]), curl: r([0.54, 0.17, 18], [0.68, 0.19, 30], [0.785, 0.145, 44], [0.925, 0.075, 76]),
    band: r([0.43, 0.125, 6], [0.6, 0.17, 20], [0.76, 0.15, 40], [0.91, 0.085, 70]), drift: r([0.47, 0.11, 2], [0.63, 0.135, 20], [0.79, 0.11, 46], [0.92, 0.065, 78]),
    face: r([0.6, 0.15, 26], [0.73, 0.15, 38], [0.84, 0.1, 56], [0.94, 0.05, 80]), horn: r([0.64, 0.11, 50], [0.78, 0.115, 64], [0.88, 0.09, 78], [0.96, 0.045, 90]),
    ring: r([0.66, 0.13, 70], [0.8, 0.15, 80], [0.9, 0.13, 90], [0.97, 0.065, 100]), ringBand: r([0.52, 0.1, 58], [0.68, 0.13, 70], [0.83, 0.13, 84], [0.95, 0.08, 97]), ray: r([0.64, 0.14, 60], [0.79, 0.155, 74], [0.89, 0.125, 88], [0.97, 0.055, 99]),
  },
};
export const PALETTES: Record<string, Record<Material, Ramp>> = { C1: fromV9(V9.C1), C2: fromV9(V9.C2), C3: fromV9(V9.C3), C4: fromV9(V9.C4), ...NEW };
export type PaletteId = 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7';

const RES = 64, baked = new Map<string, Uint8Array>();
/** MATERIALS × 64 × rgb */
export function paletteTable(id: PaletteId) {
  let t = baked.get(id);
  if (!t) {
    t = new Uint8Array(MATERIALS.length * RES * 3);
    MATERIALS.forEach((m, k) => { const ramp = PALETTES[id]![m]; for (let i = 0; i < RES; i++) {
      const u = i / (RES - 1), j = u < STOPS[1]! ? 0 : u < STOPS[2]! ? 1 : 2, f = (u - STOPS[j]!) / (STOPS[j + 1]! - STOPS[j]!);
      t!.set(labRgb(ramp[j]!.map((v, c) => v + (ramp[j + 1]![c]! - v) * f) as Lab, 0.995), (k * RES + i) * 3);
    } });
    baked.set(id, t);
  }
  return t;
}

const BASE: Record<Material, number> = { wool: 0.3, curl: 0.28, band: 0.32, drift: 0.3, face: 0.36, horn: 0.34, ring: 0.54, ringBand: 0.42, ray: 0.46 };
const BASES = MATERIALS.map(m => BASE[m]);
/**
 * Fills frame.rgb (and lowers alpha with depth). sunPower: share of the sun that already exists, 0…1.
 * `light` scales everything that light adds; 0 leaves the flat material colour, which must still read as sheep and sun.
 */
export function lightFrame(f: Frame, material: Uint8Array, table: Uint8Array, sunPower: number, light: number, sunY = SUN_Y) {
  for (let i = 0; i < f.n; i++) {
    const m = material[i]!, dx = SUN_X - f.x[i]!, dy = sunY - f.y[i]!, dz = 118 - f.z[i]!, d = Math.sqrt(dx * dx + dy * dy + dz * dz), nx = f.nx[i]!, ny = f.ny[i]!, nz = f.nz[i]!;
    const sun = Math.max(0, (nx * dx + ny * dy + nz * dz) / d) / (1 + (d / 330) ** 2), above = Math.max(0, -0.55 * ny + 0.28 * nx + 0.79 * nz) * 0.5, depth = clamp((f.z[i]! - 8) / 70, -0.55, 0.6);
    const lit = m >= 6 ? 0.22 * depth : sunPower * 1.05 * sun + (1 - 0.72 * sunPower) * 0.3 * above - 0.1 + 0.3 * depth;
    const u = clamp(BASES[m]! + light * (lit + 0.42 * f.glow[i]!)), k = (m * RES + ((u * (RES - 1) + 0.5) | 0)) * 3;
    f.rgb[i * 3] = table[k]!; f.rgb[i * 3 + 1] = table[k + 1]!; f.rgb[i * 3 + 2] = table[k + 2]!;
  }
}

/** Soft air around the work: only as strong as the work itself, zero at the canvas edge, dithered so it cannot band. */
export function paintAtmosphere(canvas: HTMLCanvasElement, stages: number, on: boolean, palette: PaletteId) {
  const S = 240; canvas.width = canvas.height = S;
  const g = canvas.getContext('2d'); if (!g) return;
  g.clearRect(0, 0, S, S);
  if (!on || stages <= 0) return; // no diary: no sheep, no sun, no halo
  const t = paletteTable(palette), red = MATERIALS.indexOf('band') * RES + 24, gold = MATERIALS.indexOf('ring') * RES + 24, image = g.createImageData(S, S);
  const sunY = SUN_Y + sunkAt(stages); // the glow rises with the sun
  const wool = 0.075 * Math.min(1, stages / 9), sun = 0.1 * clamp((stages - 9) / 5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = (x + 0.5) * 3, Y = (y + 0.5) * 3, edge = clamp(Math.min(X, Y, 720 - X, 720 - Y) / 90), e = edge * edge * (3 - 2 * edge);
    const a = wool * Math.exp(-(((X - 372) / 190) ** 2) - ((Y - 410) / 130) ** 2) * e, b = sun * Math.exp(-((X - SUN_X) ** 2 + (Y - sunY) ** 2) / 130 ** 2) * e, sum = a + b;
    if (sum < 0.001) continue;
    const i = (y * S + x) * 4; for (let c = 0; c < 3; c++) image.data[i + c] = (t[red * 3 + c]! * a + t[gold * 3 + c]! * b) / sum;
    image.data[i + 3] = Math.floor(sum * 255 + ((x * 0.754877 + y * 0.569840) % 1));
  }
  g.putImageData(image, 0, 0);
}
