// Glass-jar lab (dev only): one parameter model for the cork and the jar mouth, drawn by both the SVG study and the 3D study.
// Units are V10 SVG px (viewBox 320×330); the V10 neck is x 126–194 (outer radius 34) with the rim at y 91.
import { jarMarkup, type JarLayout } from '../../graphics/rediscover-motion.mjs';

export type Cork = {
  height: number;      // visible height above the rim
  dome: number;        // 0 flat top … 1 rounded top
  taper: number;       // top radius minus contact radius (px)
  insert: number;      // depth below the rim (px)
  pores: number;       // lenticel density multiplier
  rough: number;       // 0 smooth … 1 coarse (pore size, edge irregularity, 3D bump)
  tone: number;        // -1 cool/grey … +1 warm/honey
  contrast: number;    // top face vs side material difference
  bulge: number;       // compressed mushroom just above the lip
  irregular: number;   // hand-cut asymmetry
};
export type Rim = {
  bead: number;        // lip bead width beyond the neck (px)
  height: number;      // lip bead height (px)
  wall: number;        // glass wall thickness at the neck (px)
  round: number;       // 0 flat ground lip … 1 rolled bead
  inner: number;       // inner opening ellipse (edge line strength)
  shadow: number;      // shadow inside the neck below the cork
  highlight: number;   // glass highlight on the lip
  contact: number;     // shadow where cork meets glass
  depth: number;       // how visible the inserted cork is through the neck
  persp: number;       // ellipse ratio ry/rx (camera elevation)
};

export const CORKS: Record<string, { label: string; note: string; p: Cork }> = {
  slender: { label: 'K1 슬림', note: '길고 곧은 몸, 깊이 꽂힘', p: { height: 34, dome: 0.12, taper: 1.5, insert: 22, pores: 1, rough: 0.3, tone: -0.1, contrast: 0.45, bulge: 0, irregular: 0 } },
  rounded: { label: 'K2 둥근 윗면', note: '낮은 몸, 부드러운 윗면', p: { height: 25, dome: 0.85, taper: 4.5, insert: 16, pores: 0.8, rough: 0.22, tone: 0.15, contrast: 0.35, bulge: 0.15, irregular: 0 } },
  compressed: { label: 'K3 눌려 끼워짐', note: '입구 위로 살짝 부푼 몸', p: { height: 24, dome: 0.25, taper: 3, insert: 18, pores: 1.1, rough: 0.35, tone: 0, contrast: 0.55, bulge: 0.85, irregular: 0.1 } },
  artisan: { label: 'K4 수공예', note: '고르지 않은 단면과 결', p: { height: 28, dome: 0.45, taper: 4, insert: 15, pores: 1.5, rough: 0.8, tone: -0.05, contrast: 0.7, bulge: 0.3, irregular: 0.75 } },
};
export const RIMS: Record<string, { label: string; note: string; p: Rim }> = {
  fine: { label: 'R1 얇은 림', note: '가는 입술, 얇은 벽', p: { bead: 2.5, height: 3.5, wall: 2.5, round: 0.5, inner: 0.45, shadow: 0.4, highlight: 0.6, contact: 0.5, depth: 0.35, persp: 0.21 } },
  rolled: { label: 'R2 말린 림', note: '둥글게 말린 두툼한 입술', p: { bead: 5, height: 6.5, wall: 3.5, round: 1, inner: 0.55, shadow: 0.55, highlight: 0.85, contact: 0.65, depth: 0.45, persp: 0.21 } },
  ground: { label: 'R3 두꺼운 연마 림', note: '평평한 윗면, 두꺼운 벽', p: { bead: 2.5, height: 5, wall: 5.5, round: 0, inner: 0.7, shadow: 0.7, highlight: 0.5, contact: 0.7, depth: 0.55, persp: 0.21 } },
  chosen: { label: 'R2* 12/06 선택안', note: '사용자 조정값 (R2 기반, 원근 0.16)', p: { bead: 6.2, height: 6.1, wall: 3.1, round: 1, inner: 0.49, shadow: 0.5, highlight: 0.75, contact: 0.76, depth: 0.51, persp: 0.16 } },
};

export const CX = 160, RIM_Y = 91, NECK_R = 34;
/** The top-of-bottle crop used by every "확대" view, in SVG px. */
// Crops for the zoom views: the bottle top (neck) and the notes at the bottom (notes), all 120 × 75.
export const CROPS = { neck: { x: 100, y: 46, w: 120, h: 75 }, notes: { x: 100, y: 236, w: 120, h: 75 } };
export type Crop = false | keyof typeof CROPS;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// Same easing helpers as V10 rediscover-motion.mjs (not in its type declarations).
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const seg = (t: number, a: number, b: number) => { const u = clamp((t - a) / (b - a)); return u * u * (3 - 2 * u); };
export const rand = (i: number, k: number) => { const q = Math.sin(i * 127.1 + k * 311.7 + 4.23) * 43758.5453; return q - Math.floor(q); };
/** Smooth 1-D value noise in about [-1, 1]. */
export const noise = (x: number, seed: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (rand(i, seed) * (1 - u) + rand(i + 1, seed) * u) * 2 - 1; };

function hsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1)), h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function hex(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
/** V10 cork colours shifted by tone (warm ↔ cool) and lightness. */
export function corkColor(base: string, tone: number, light = 0) {
  const [h, s, l] = hsl(base);
  return hex((h + tone * 6 + 360) % 360, clamp(s * (1 + tone * 0.25)), clamp(l + tone * 0.04 + light));
}

/** Derived neck geometry shared by SVG and 3D. */
export function neckGeometry(c: Cork, r: Rim) {
  const inner = NECK_R - r.wall, outer = NECK_R + r.bead, top = RIM_Y - 1, bottom = top + r.height;
  const contact = inner - 0.3, corkTop = top - c.height;
  // Radius of the cork at height u (0 = rim level, 1 = top) on one side (side = 0 left, 1 right).
  const radius = (u: number, side = 0) => {
    const mushroom = c.bulge * Math.min(outer - contact, 4) * (1 - Math.exp(-u * 12)) * (1 - 0.4 * u);
    return (contact + c.taper * u + mushroom) * (1 + c.irregular * 0.035 * noise(u * 3.2, 7 + side));
  };
  return { inner, outer, top, bottom, contact, corkTop, radius, topR: radius(1), k: r.persp };
}

const f = (n: number) => n.toFixed(2);
const arc = (rx: number, ry: number, x1: number, y1: number, x2: number, y2: number, sweep: 0 | 1) => `M${f(x1)} ${f(y1)}A${f(rx)} ${f(ry)} 0 0 ${sweep} ${f(x2)} ${f(y2)}`;
/** Front (lower) half of an ellipse from left to right. */
const front = (cy: number, rx: number, k: number) => arc(rx, rx * k, CX - rx, cy, CX + rx, cy, 0);
const back = (cy: number, rx: number, k: number) => arc(rx, rx * k, CX - rx, cy, CX + rx, cy, 1);

/** The parts that replace V10's rim (behind the notes), cork (moving lid) and front lip. */
export function neckSvg(gid: (x: string) => string, c: Cork, r: Rim) {
  const g = neckGeometry(c, r), k = g.k, { inner, outer, top, bottom, corkTop } = g;
  const sideTone = (h: string) => corkColor(h, c.tone, -c.contrast * 0.05), topTone = (h: string) => corkColor(h, c.tone, c.contrast * 0.07);
  // Cork silhouette: inserted part (constant radius), above-rim part (taper/bulge/irregular), front arcs closing it.
  const N = 24, yAt = (u: number) => top - u * c.height, low = top + c.insert;
  const left: string[] = [], right: string[] = [];
  for (let i = 0; i <= N; i++) { const u = i / N; left.push(`${f(CX - g.radius(u, 0))} ${f(yAt(u))}`); right.unshift(`${f(CX + g.radius(u, 1))} ${f(yAt(u))}`); }
  const rl = g.radius(1, 0), rr = g.radius(1, 1), tr = (rl + rr) / 2, dome = c.dome * tr * k * 1.6; // asymmetry comes from rl ≠ rr; rotating the top opened a seam
  const side = `M${f(CX - g.contact)} ${f(low)}L${left.join('L')}A${f(tr)} ${f(tr * k)} 0 0 0 ${right[0]}L${right.join('L')}L${f(CX + g.contact)} ${f(low)}A${f(g.contact)} ${f(g.contact * k)} 0 0 1 ${f(CX - g.contact)} ${f(low)}Z`;
  const topFace = `M${f(CX - rl)} ${f(corkTop)}A${f(tr)} ${f(tr * k)} 0 0 0 ${f(CX + rr)} ${f(corkTop)}C${f(CX + rr)} ${f(corkTop - (tr * k + dome) * 4 / 3)} ${f(CX - rl)} ${f(corkTop - (tr * k + dome) * 4 / 3)} ${f(CX - rl)} ${f(corkTop)}Z`;
  const poreCount = Math.round(60 * c.pores), size = 0.6 + c.rough * 1.1;
  const pores = Array.from({ length: poreCount }, (_, i) => {
    const x = CX - tr + 1.5 + rand(i, 1) * (tr * 2 - 3), y = corkTop + 2 + rand(i, 2) * (low - corkTop - 2), len = (0.5 + rand(i, 3) ** 2 * 3.4) * size, ht = (0.22 + rand(i, 4) * 0.45) * size, a = (rand(i, 5) - 0.5) * 60;
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(len / 2)}" ry="${f(ht / 2)}" transform="rotate(${a.toFixed(1)} ${f(x)} ${f(y)})" fill="${i % 7 ? sideTone('#6c5145') : sideTone('#d9c5ab')}" opacity="${f(i % 7 ? 0.2 + rand(i, 6) * 0.3 : 0.28)}"/>`;
  }).join('');
  const topPores = Array.from({ length: Math.round(26 * c.pores) }, (_, i) => {
    const a = rand(i, 7) * Math.PI * 2, d = Math.sqrt(rand(i, 8)) * 0.88, x = CX + Math.cos(a) * tr * d, y = corkTop - dome * 0.6 * (1 - d * d) + Math.sin(a) * tr * k * d;
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f((0.3 + rand(i, 9) * 0.9) * size)}" ry="${f((0.18 + rand(i, 10) * 0.22) * size)}" fill="${topTone('#74574a')}" opacity="${f(0.2 + rand(i, 11) * 0.22)}"/>`;
  }).join('');
  const lid = `<g class="jar-lid" style="--lid-y:${RIM_Y}px"><defs>
<clipPath id="${gid('kside')}"><path d="${side}"/></clipPath><clipPath id="${gid('ktop')}"><path d="${topFace}"/></clipPath>
<linearGradient id="${gid('kfill')}" gradientUnits="userSpaceOnUse" x1="${f(CX - tr)}" x2="${f(CX + tr)}" y1="0" y2="0"><stop stop-color="${sideTone('#8f7867')}"/><stop offset=".3" stop-color="${sideTone('#b8a08a')}"/><stop offset=".62" stop-color="${sideTone('#ab927d')}"/><stop offset="1" stop-color="${sideTone('#7f6a5b')}"/></linearGradient>
<radialGradient id="${gid('ktopfill')}" cx=".42" cy=".38" r=".7"><stop stop-color="${topTone('#d8c2a6')}"/><stop offset=".7" stop-color="${topTone('#c0a78e')}"/><stop offset="1" stop-color="${topTone('#a88f79')}"/></radialGradient>
</defs>
<path d="${side}" fill="url(#${gid('kfill')})"/>
<g clip-path="url(#${gid('kside')})">${pores}<path d="M${f(CX - tr)} ${f(corkTop + 3)}L${f(CX + tr)} ${f(corkTop + 3)}" stroke="${topTone('#e6d2b6')}" stroke-width="${f(1.2 + c.contrast)}" opacity=".18"/></g>
<g><path d="${topFace}" fill="url(#${gid('ktopfill')})" stroke="${topTone('#d3bda3')}" stroke-width=".7"/><g clip-path="url(#${gid('ktop')})">${topPores}</g>
<path d="${front(corkTop, tr - 0.8, k)}" fill="none" stroke="${topTone('#ead6bb')}" stroke-width=".7" opacity="${f(0.25 + c.contrast * 0.35)}"/></g>
</g>`;
  // Behind the notes: back half of the lip ring and the dark opening (only seen once the cork is out).
  const ring = (cy: number) => `M${f(CX - outer)} ${f(cy)}A${f(outer)} ${f(outer * k)} 0 1 0 ${f(CX + outer)} ${f(cy)}A${f(outer)} ${f(outer * k)} 0 1 0 ${f(CX - outer)} ${f(cy)}ZM${f(CX - inner)} ${f(cy)}A${f(inner)} ${f(inner * k)} 0 1 1 ${f(CX + inner)} ${f(cy)}A${f(inner)} ${f(inner * k)} 0 1 1 ${f(CX - inner)} ${f(cy)}Z`;
  const back$ = `<ellipse cx="${CX}" cy="${f(top)}" rx="${f(inner)}" ry="${f(inner * k)}" fill="#1a1622"/><path d="${ring(top)}" fill-rule="evenodd" fill="#cbbde0" fill-opacity=".1"/><path d="${back(top, outer, k)}" fill="none" stroke="#b7a9c9" stroke-width="1"/><path d="${back(top, inner, k)}" fill="none" stroke="#7e718f" stroke-width=".75" opacity="${f(0.4 + r.inner * 0.5)}"/>`;
  // In front of the cork: neck glass over the inserted cork, inner shadow, wall thickness, lip band, top crescent, highlights.
  const lipSide = `M${f(CX - outer)} ${f(top)}${front(top, outer, k).replace(/^M[^A]+/, '')}L${f(CX + outer - (1 - r.round) * 0.3)} ${f(bottom)}A${f(outer)} ${f(outer * k)} 0 0 1 ${f(CX - outer + (1 - r.round) * 0.3)} ${f(bottom)}Z`;
  const crescent = `M${f(CX - outer)} ${f(top)}${front(top, outer, k).replace(/^M[^A]+/, '')}L${f(CX + inner)} ${f(top)}A${f(inner)} ${f(inner * k)} 0 0 1 ${f(CX - inner)} ${f(top)}Z`;
  const neckIn = `M${f(CX - inner)} ${f(top)}L${f(CX + inner)} ${f(top)}L${f(CX + inner)} 122L${f(CX - inner)} 122Z`;
  const wallX = [CX - inner, CX + inner], h = r.highlight;
  const front$ = `<g class="jar-body" fill="none"><defs>
<linearGradient id="${gid('lip')}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e6daef" stop-opacity="${f(0.35 + r.round * 0.25)}"/><stop offset=".45" stop-color="#b9a8cf" stop-opacity="${f(0.08 + (1 - r.round) * 0.1)}"/><stop offset="1" stop-color="#8e7e9f" stop-opacity="${f(0.2 + r.round * 0.2)}"/></linearGradient>
<linearGradient id="${gid('nshade')}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#120f18" stop-opacity="${f(r.shadow * 0.55)}"/><stop offset="1" stop-color="#120f18" stop-opacity="0"/></linearGradient>
<linearGradient id="${gid('contact')}" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#2a1f1a" stop-opacity="${f(r.contact * 0.6)}"/><stop offset="1" stop-color="#2a1f1a" stop-opacity="0"/></linearGradient>
<linearGradient id="${gid('wall')}" gradientUnits="userSpaceOnUse" x1="${f(CX - NECK_R)}" x2="${f(CX + NECK_R)}" y1="0" y2="0"><stop stop-color="#d8cbe8" stop-opacity="${f(0.1 + r.wall * 0.02)}"/><stop offset="${f(r.wall / 68)}" stop-color="#d8cbe8" stop-opacity="0.03"/><stop offset="${f(1 - r.wall / 68)}" stop-color="#d8cbe8" stop-opacity="0.02"/><stop offset="1" stop-color="#d8cbe8" stop-opacity="${f(0.06 + r.wall * 0.015)}"/></linearGradient>
<clipPath id="${gid('neck')}"><path d="${neckIn}"/></clipPath></defs>
<g clip-path="url(#${gid('neck')})"><rect x="${f(CX - inner)}" y="${f(bottom)}" width="${f(inner * 2)}" height="${f(c.insert + 2)}" fill="#bfb2d3" opacity="${f(0.12 + (1 - r.depth) * 0.4)}"/><rect class="neck-shadow" x="${f(CX - inner)}" y="${f(top + c.insert)}" width="${f(inner * 2)}" height="14" fill="url(#${gid('nshade')})"/></g>
<path d="M${f(CX - NECK_R)} ${f(bottom)}L${f(CX - NECK_R)} 119L${f(wallX[0]!)} 119L${f(wallX[0]!)} ${f(bottom)}ZM${f(CX + NECK_R)} ${f(bottom)}L${f(CX + NECK_R)} 119L${f(wallX[1]!)} 119L${f(wallX[1]!)} ${f(bottom)}Z" fill="url(#${gid('wall')})"/>
<path d="M${f(wallX[0]!)} ${f(bottom)}V120Q${f(wallX[0]!)} 130 ${f(wallX[0]! - 11)} 139M${f(wallX[1]!)} ${f(bottom)}V120Q${f(wallX[1]!)} 130 ${f(wallX[1]! + 11)} 139" stroke="#c9b9dc" stroke-width=".6" opacity=".26"/>
<path class="contact-shadow" d="M${f(CX - g.contact)} ${f(top)}${front(top, g.contact, k).replace(/^M[^A]+/, '')}L${f(CX + g.contact)} ${f(top - 5)}A${f(g.contact)} ${f(g.contact * k)} 0 0 1 ${f(CX - g.contact)} ${f(top - 5)}Z" fill="url(#${gid('contact')})"/>
<path d="${lipSide}" fill="url(#${gid('lip')})" stroke="#b7a9c9" stroke-width=".5" stroke-opacity=".5"/>
<path d="${crescent}" fill="#ddd0ea" fill-opacity="${f(0.22 + r.wall * 0.03)}"/>
<path d="${front(top, inner, k)}" stroke="#4c4158" stroke-width="${f(0.6 + r.inner * 0.6)}" opacity="${f(0.3 + r.inner * 0.6)}"/>
<path d="${front(top, outer, k)}" stroke="#d0c1df" stroke-width="1.2" stroke-linecap="round"/>
<path d="${front(bottom, outer, k)}" stroke="#8e7e9f" stroke-width=".8"/>
<path d="${arc(outer, outer * k, CX - outer * 0.97, top + outer * k * 0.25, CX - outer * 0.62, top + outer * k * 0.79, 0)}" stroke="#fbf7ff" stroke-width="${f(0.8 + h * 0.9)}" stroke-linecap="round" opacity="${f(h * 0.85)}"/>
<path d="M${f(CX - NECK_R + 1.6)} ${f(bottom + 2)}V${f(bottom + 14)}" stroke="#f1e9f8" stroke-width="1" stroke-linecap="round" opacity="${f(h * 0.5)}"/></g>`;
  return { back: back$, lid, front: front$ };
}

// V10 markup markers this study replaces. tests/glass-lab/neck-markup.test.mjs fails if V10 changes them.
const V10_RIM = /<ellipse cx="160" cy="91" rx="38"[^>]*\/><ellipse cx="160" cy="91" rx="32"[^>]*\/>/;
const V10_WALL = /<path d="M130 103 Q160 110 190 103"[^>]*\/>\s*<path d="M130 110 L130 120 Q130 130 119 139"[^>]*\/>/;
const LID = '<g class="jar-lid"', FRONT = '<g class="jar-body" fill="none">';

/** V10 jar with the cork and mouth swapped for the study's parts; everything else (notes, body, motion hooks) is V10's own. */
export function improvedJarMarkup(count: number, pick: number, prefix: string, c: Cork, r: Rim, layout?: JarLayout) {
  const v10 = jarMarkup(count, pick, prefix, layout), gid = (x: string) => 'jar' + prefix.replace(/[^a-zA-Z0-9_-]/g, '') + '-' + x;
  const lid = v10.indexOf(LID), frontAt = v10.lastIndexOf(FRONT);
  if (!V10_RIM.test(v10) || !V10_WALL.test(v10) || lid < 0 || frontAt < lid) throw new Error('V10 jar markup changed; update the glass lab markers');
  const parts = neckSvg(gid, c, r);
  return (v10.slice(0, lid) + parts.lid + parts.front + '</svg>').replace(V10_RIM, parts.back).replace(V10_WALL, '');
}
