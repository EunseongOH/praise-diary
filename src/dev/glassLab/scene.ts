// Glass-jar lab (dev only): three.js study of the V10 jar. Not imported by the app.
// World units = V10 SVG px: world (x, y) = (svgX - 160, 165 - svgY); the camera frames the same 320×330 box.
import * as THREE from 'three';
import { notePositions, paperCurve } from '../../graphics/rediscover-motion.mjs';
import { BODY, CORE, ROLL_R, jarInterior, pileFor, chosenExposedRoll, type Layout, type Rest } from './pile';
import { CORKS, RIMS, CROPS, neckGeometry, corkColor, rand, seg, mix, type Cork, type Crop, type Rim } from './neck';

export type Glass = { transmission: number; ior: number; roughness: number; thickness: number; tint: number; highlight: number; light: number; angle: number; dispersion: number; clarity: number };
export const GLASSES: Record<string, { label: string; note: string; p: Glass }> = {
  clear: { label: 'G1 Clear Glass', note: '투명, 또렷한 가장자리', p: { transmission: 1, ior: 1.5, roughness: 0.03, thickness: 2.5, tint: 0.05, highlight: 0.45, light: 1, angle: 0, dispersion: 0, clarity: 0.85 } },
  soft: { label: 'G2 Soft Glass', note: '라벤더 기운, 부드러운 확산', p: { transmission: 0.94, ior: 1.42, roughness: 0.3, thickness: 3, tint: 0.45, highlight: 0.3, light: 0.85, angle: 0, dispersion: 0, clarity: 0.2 } },
  refraction: { label: 'G3 Refraction Glass', note: '두꺼운 벽, 강한 굴절', p: { transmission: 1, ior: 1.6, roughness: 0.06, thickness: 9, tint: 0.25, highlight: 0.6, light: 1.2, angle: -15, dispersion: 0.4, clarity: 0.7 } },
  chosen: { label: 'G* 12/06 선택안', note: '사용자 조정값 (G1 기반, 굴절률 1.0 = 굴절 없이 반사만)', p: { transmission: 1, ior: 1, roughness: 0.04, thickness: 9.7, tint: 0.1, highlight: 0.48, light: 0.98, angle: -10, dispersion: 0.03, clarity: 0 } },
  crisp: { label: 'G4 Crisp (선택안 기반)', note: '굴절률 1.45로 유리는 살리고, 투과 샘플은 또렷하게 (쪽지 선명)', p: { transmission: 1, ior: 1.45, roughness: 0.03, thickness: 3.5, tint: 0.1, highlight: 0.48, light: 0.98, angle: -10, dispersion: 0.03, clarity: 1 } },
};
export type Paper = { grain: number; fiber: number; edge: number; glow: number; depth: number; outline: number };
export const PAPERS: Record<string, { label: string; note: string; p: Paper }> = {
  plain: { label: 'P0 V10 단색', note: '셰이더 효과 없음 (비교용)', p: { grain: 0, fiber: 0, edge: 0, glow: 0, depth: 0, outline: 0 } },
  fiber: { label: 'P1 결 있는 종이', note: '고운 결, 가장자리 톤, 빛을 머금은 면', p: { grain: 0.55, fiber: 0.45, edge: 0.55, glow: 0.45, depth: 0.75, outline: 0.7 } },
  washi: { label: 'P2 한지풍', note: '긴 섬유와 고르지 않은 펄프, 부드럽게 비치는 빛', p: { grain: 0.35, fiber: 1, edge: 0.4, glow: 0.75, depth: 0.6, outline: 0.5 } },
  chosen: { label: 'P2* 12/07 선택안', note: '사용자 조정값 (P2 한지풍 기반: 가장자리 톤·말림 음영·가장자리 선 강화)', p: { grain: 0.35, fiber: 1, edge: 0.62, glow: 0.75, depth: 0.69, outline: 0.77 } },
};
// Note colours. V10: lilac ×3 + greige. Bright: brand-derived pastels (accent lavender, cream, apricot, sky), lifted for the dark backdrop.
// lift = self-light (emissive × base colour): inside the glass the lit paper lands at ~60 %, which turns pale apricot into kraft brown.
export const PALETTES: Record<string, { label: string; note: string; colors: string[]; lift: number }> = {
  v10: { label: 'V10 색', note: '운영 중인 라일락·그레이지 4색', colors: ['#c9bad5', '#d0c2b8', '#c1b2cc', '#c6b5d1'], lift: 0 },
  bright: { label: '밝은 4색', note: '라벤더·크림에 브랜드 살구·하늘 2색 추가, 한 톤 밝게', colors: ['#e4d8f5', '#f4ecdc', '#f8e1c6', '#d2e4ef'], lift: 0.28 },
};
// Contact shading between notes and with the jar floor.
export type Contact = 'none' | 'soft' | 'shadowmap';
export const CONTACTS: Record<Contact, { label: string; note: string }> = {
  none: { label: '없음 (현재)', note: '접촉 그림자 없음 — 운영 중인 상태' },
  soft: { label: '접촉 음영', note: '쪽지 캡슐로 계산한 접촉 AO + 키 조명 방향의 부드러운 그림자 + 바닥에 닿는 면의 어두워짐 (추가 패스 없음)' },
  shadowmap: { label: '섀도맵 (비교)', note: 'three.js 실제 그림자 맵(PCF Soft, 1024²): 깊이 패스 추가, 비교용' },
};
const MAX_NOTES = 15;
// Capsules of all notes (a.xyz + radius, b.xyz + 0); each note skips itself. Floor height of the inner glass every 4 px of ρ.
const CONTACT_GLSL = `uniform vec4 uCapA[${MAX_NOTES}]; uniform vec4 uCapB[${MAX_NOTES}]; uniform int uCapN; uniform float uContact; uniform vec3 uKeyDir; uniform float uFloorY[24];
float floorAt(float rho){ float f = clamp(rho / 4., 0., 22.99); int i = int(f); return mix(uFloorY[i], uFloorY[i + 1], fract(f)); }
// Occlusion of a capsule seen from p with normal n: sphere occlusion at its nearest point (cos × solid angle).
float capOcc(vec3 p, vec3 n, vec3 a, vec3 b, float r){ vec3 ba = b - a; float h = clamp(dot(p - a, ba) / dot(ba, ba), 0., 1.); vec3 d = a + ba * h - p; float l = max(length(d), r * .5); return clamp(dot(n, d / l), 0., 1.) * clamp(r * r / (l * l), 0., 1.); }
// Soft shadow of a capsule on the ray p + tL: closest approach between the ray and its core, penumbra widening with distance.
float capShadow(vec3 p, vec3 L, vec3 a, vec3 b, float r){
  vec3 ba = b - a, w = p - a; float bb = dot(ba, ba), bl = dot(L, ba), d = dot(L, w), e = dot(ba, w), den = bb - bl * bl;
  float s = clamp(den > 1e-4 ? (e * 1. - bl * d) / den : e / bb, 0., 1.); vec3 q = a + ba * s; float t = dot(q - p, L);
  if (t <= 0.) return 1.; float dist = length(p + L * t - q); return smoothstep(r * .7, r + .3 * t + 1.5, dist);
}
float contactShade(vec3 p, vec3 n, int self){
  if (uContact <= 0.) return 1.; // off (the app today): no per-pixel cost
  float occ = 0., sh = 1.;
  for (int k = 0; k < ${MAX_NOTES}; k++) { if (k >= uCapN) break; if (k == self || uCapA[k].w <= 0.) continue;
    occ += capOcc(p, n, uCapA[k].xyz, uCapB[k].xyz, uCapA[k].w); sh = min(sh, capShadow(p, uKeyDir, uCapA[k].xyz, uCapB[k].xyz, uCapA[k].w)); }
  float rho = length(p.xz), h = p.y - floorAt(rho), fl = (1. - smoothstep(0., 9., h)) * (.45 + .55 * clamp(-n.y, 0., 1.));
  return mix(1., (1. - .6 * clamp(occ * 1.2, 0., 1.)) * (.55 + .45 * sh) * (1. - .45 * fl), uContact);
}`;
export type Options = { glass: Glass; cork: Cork; rim: Rim; paper: Paper; palette: string; pile: Layout; contact: Contact; count: number; pick: number; zoom: Crop; dpr: number; transmissionScale: number };
export const defaultOptions = (): Options => ({ glass: { ...GLASSES.crisp!.p }, cork: { ...CORKS.artisan!.p }, rim: { ...RIMS.chosen!.p }, paper: { ...PAPERS.chosen!.p }, palette: 'bright', pile: 'nested', contact: 'soft', count: 5, pick: 0, zoom: false, dpr: 2, transmissionScale: 1 });

const W = (x: number, y: number) => new THREE.Vector2(x - 160, 165 - y);
const NOTE_BASE = 1.15 * 0.83; // V10 NOTE_SCALE × 0.83
const BACKDROP = new THREE.Color('#1E1C27'), DARK = new THREE.Color('#302a3a'); // DARK = --paper, the reading card

/** V10 applyJarFrame timeline as numbers (the lab's e2e test checks it against the real SVG transforms). */
export function v10Pose(n: number, pick: number, t: number) {
  const [x, y, rot] = notePositions(n)[pick] as [number, number, number];
  const c = seg(t, 50, 530), shift = seg(t, 240, 640), rise = seg(t, 640, 1130), center = seg(t, 1120, 1430), unroll = seg(t, 1430, 2070), lift = 2.5 * Math.sin(Math.PI * seg(t, 80, 260));
  let px = mix(x, 160, shift), py = mix(y - lift, 178, shift), angle = mix(rot, -90, shift), scale = NOTE_BASE;
  if (t >= 640) { px = 160; py = mix(178, 42, rise); angle = -90; }
  if (t >= 1120) { px = 160; py = mix(42, 106, center); angle = mix(-90, 0, center); scale = mix(NOTE_BASE, 1.85, center); }
  scale = mix(scale, 2.6, seg(t, 1500, 2070));
  return { px, py: py - 24 * unroll, angle, scale, shift, progress: unroll, dark: seg(t, 1770, 2070), projection: seg(t, 1670, 2070),
    lidX: mix(0, -91, seg(t, 300, 620)), lidY: -33 * c, lidRot: -22 * seg(t, 300, 620), fade: seg(t, 1120, 1530), noteOpacity: 1 - seg(t, 2070, 2480) };
}


/** Closed glass profile (outer up, over the lip, inner down) for LatheGeometry. */
function glassProfile(rim: Rim, thickness: number) {
  const inner = 34 - rim.wall, outer = 34 + rim.bead, top = 90, h = rim.height, cr = (inner + outer) / 2, cy = top + h / 2, ar = (outer - inner) / 2, ay = h / 2;
  const n = mix(10, 2, rim.round), sp = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / n);
  const outerUp = [...BODY].reverse().map(([r, y]) => W(160 + Math.max(r!, 0.01), y!));
  const lip: THREE.Vector2[] = [W(194, top + h + 0.5)];
  for (let a = -60; a <= 180; a += 8) { const p = (a * Math.PI) / 180; lip.push(W(160 + cr + ar * sp(Math.cos(p)), cy - ay * sp(Math.sin(p)))); }
  const innerDown: THREE.Vector2[] = [];
  BODY.forEach(([r, y], i) => {
    const [r2, y2] = BODY[Math.min(i + 1, BODY.length - 1)]!, [r1, y1] = BODY[Math.max(i - 1, 0)]!;
    let nx = -(y2! - y1!), ny = r2! - r1!; const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
    const tk = y! < 125 ? rim.wall : y! > 300 ? Math.min(thickness * 2.2, 6) : mix(rim.wall, thickness, Math.min(1, (y! - 125) / 30));
    innerDown.push(W(160 + Math.max(r! + nx * tk, 0.01), y! + ny * tk));
  });
  innerDown[0] = W(160 + inner, 119);
  return [...outerUp, ...lip, W(160 + inner, cy + 1), ...innerDown];
}

/** Cork profiles: side (bottom of the inserted part up to the top edge) and the top cap. */
function corkProfiles(c: Cork, rim: Rim) {
  const g = neckGeometry(c, rim), side: THREE.Vector2[] = [], M = 40, start = -c.insert / c.height;
  side.push(W(160.01, g.top + c.insert), W(160 + g.contact * 0.9, g.top + c.insert));
  for (let i = 0; i <= M; i++) { const u = mix(start, 1, i / M); side.push(W(160 + (u < 0 ? g.contact : (g.radius(u, 0) + g.radius(u, 1)) / 2), g.top - u * c.height)); }
  const tr = side.at(-1)!.x, top = side.at(-1)!.y, dome = c.dome * tr * 0.34, cap: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) { const s = i / 12; cap.push(new THREE.Vector2(Math.max(tr * (1 - s), 0.01), top + dome * (1 - (1 - s) ** 2))); }
  return { side, cap, rimV: (2 + Math.round((-start / (1 - start)) * M)) / (side.length - 1) };
}

function corkTexture(c: Cork, rim: Rim, face: 'side' | 'top', rimV: number) {
  // Canvas aspect ≈ circumference : height of the lathe, so pores stay round instead of stretching into wood grain.
  const H = face === 'top' ? 96 : 128, cv = document.createElement('canvas'); cv.width = 512; cv.height = H;
  const x = cv.getContext('2d')!, light = face === 'top' ? c.contrast * 0.07 : -c.contrast * 0.05, tone = (h: string) => corkColor(h, c.tone, light);
  const grad = x.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, tone('#b8a08a')); grad.addColorStop(1, tone('#a88f79'));
  x.fillStyle = grad; x.fillRect(0, 0, 512, H);
  const size = 0.6 + c.rough * 1.1, count = Math.round((face === 'top' ? 160 : 420) * c.pores);
  for (let i = 0; i < count; i++) {
    x.globalAlpha = i % 7 ? 0.25 + rand(i, 6) * 0.35 : 0.3; x.fillStyle = i % 7 ? tone('#6c5145') : tone('#e2cfb4');
    x.beginPath(); x.ellipse(rand(i, 1) * 512, rand(i, 2) * H, (1 + rand(i, 3) ** 2 * 5) * size, (0.5 + rand(i, 4)) * size, face === 'top' ? rand(i, 5) * 3 : (rand(i, 5) - 0.5) * 0.5, 0, Math.PI * 2); x.fill();
  }
  if (face === 'side' && rim.contact > 0) { // Contact shadow just above the rim (canvas y grows downward = lower v).
    const row = (1 - rimV) * H, band = x.createLinearGradient(0, row, 0, row - 12);
    band.addColorStop(0, `rgba(42,31,26,${rim.contact * 0.7})`); band.addColorStop(1, 'rgba(42,31,26,0)');
    x.globalAlpha = 1; x.fillStyle = band; x.fillRect(0, row - 12, 512, 12);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 4;
  return tex;
}

function noteGeometry() {
  const steps = 96, g = new THREE.BufferGeometry(), idx: number[] = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((steps + 1) * 2 * 3), 3));
  g.setAttribute('paperConcave', new THREE.BufferAttribute(new Float32Array((steps + 1) * 2), 1));
  g.setAttribute('paperUv', new THREE.BufferAttribute(new Float32Array(Array.from({ length: steps + 1 }, (_, k) => [0, k / steps, 1, k / steps]).flat()), 2)); // u across, v along the sheet
  for (let k = 0; k < steps; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  g.setIndex(idx); return g;
}
/** The V10 PaperSurface ribbon (constant length, curl and turn) as a real 3-D strip. */
function shapeNote(g: THREE.BufferGeometry, progress: number) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute, turn = -2.65 * (1 - seg(progress, 0, 0.42)), cs = Math.cos(turn), sn = Math.sin(turn);
  paperCurve(progress).forEach((p: { y: number; z: number }, k: number) => {
    const dy = p.y - 3, dz = p.z - 8, y = dy * cs - dz * sn + 3, z = dy * sn + dz * cs + 8;
    pos.setXYZ(k * 2, -32, -y + 3, z); pos.setXYZ(k * 2 + 1, 32, -y + 3, z);
  });
  pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  // +1 where the normal side is the concave (inner) side of the curl, -1 convex, 0 flat.
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute, cc = g.getAttribute('paperConcave') as THREE.BufferAttribute, rows = pos.count / 2;
  for (let k = 0; k < rows; k++) {
    const a = Math.max(k - 1, 0) * 2, b = Math.min(k + 1, rows - 1) * 2, i = k * 2;
    const dy = pos.getY(a) + pos.getY(b) - 2 * pos.getY(i), dz = pos.getZ(a) + pos.getZ(b) - 2 * pos.getZ(i), d = nrm.getY(i) * dy + nrm.getZ(i) * dz;
    const v = Math.abs(d) < 1e-4 ? 0 : Math.sign(d); cc.setX(i, v); cc.setX(i + 1, v);
  }
  cc.needsUpdate = true;
}

const EDGE_VERT = `varying vec3 vN; varying vec3 vV;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const EDGE_FRAG = `uniform vec3 uColor; uniform float uStrength; uniform float uPower; uniform float uOpacity; varying vec3 vN; varying vec3 vV;
void main(){ float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), uPower); gl_FragColor = vec4(uColor, f * uStrength * uOpacity); }`;

// Paper: procedural tooth, long fibres, uneven pulp, darker soft edges and two faces, plus light held in the sheet near grazing angles.
const PAPER_GLSL = `uniform float uGrain; uniform float uFiber; uniform float uEdge; uniform float uGlow; uniform float uSeed; uniform float uFade; uniform vec3 uBackdrop; uniform float uDepth; uniform float uOutline; uniform float uProgress; varying vec2 vPaper; varying float vConcave;
float paperHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
float paperNoise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(paperHash(i), paperHash(i + vec2(1., 0.)), u.x), mix(paperHash(i + vec2(0., 1.)), paperHash(i + vec2(1., 1.)), u.x), u.y); }
vec2 paperRot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
// Sheet coordinates in V10 px (64 × 48) so every pattern is isotropic.
float paperAA(vec2 q, float freq){ return clamp(1.3 - length(fwidth(q * freq)) * 1.6, 0., 1.); } // fade detail finer than a pixel
float paperFibres(vec2 q){ // short fibres in mixed directions, not brushed-metal streaks
  return (paperNoise(paperRot(q, .6) * vec2(.6, 7.)) + paperNoise(paperRot(q, -.9) * vec2(.6, 7.)) + paperNoise(paperRot(q, 2.2) * vec2(.5, 5.))) / 3.;
}
float paperHeight(vec2 uv){ vec2 q = uv * vec2(64., 48.);
  return (paperNoise(q * 2.2) * .5 + paperFibres(q) * .5 * uFiber) * paperAA(q, 2.2); }
// v = 0 is the outer free edge, v = 1 the core: inner turns of the coil get less light.
float paperRollShade(vec2 uv){ float q = clamp((uv.y - uProgress) / max(1. - uProgress, .001), 0., 1.); return 1. - uDepth * .55 * smoothstep(.08, 1., q) * (1. - uProgress); }
// 1–2 px ink line on the cut edges, like V10's paper strokes: makes the spiral readable at 20 px.
float paperOutline(vec2 uv){ float e = 1. - smoothstep(0., fwidth(uv.x) * 2., min(uv.x, 1. - uv.x)), f = 1. - smoothstep(0., fwidth(uv.y) * 2., min(uv.y, 1. - uv.y)); return max(e, f); }
// Looking at the inner (concave) face = looking into the coil: it sits in its own shadow.
float paperInside(){ return clamp(gl_FrontFacing ? vConcave : -vConcave, 0., 1.); }
vec3 paperTone(vec2 uv){
  vec2 q = uv * vec2(64., 48.);
  float grain = (paperNoise(q * 2.2) - .5) * .10 * uGrain * paperAA(q, 2.2);
  float fibre = (paperFibres(q) - .5) * .16 * uFiber * paperAA(q, 7.);
  float pulp = (paperNoise(q * .09) - .5) * .10 * uFiber;
  float d = min(min(uv.x, 1. - uv.x) * 1.33, min(uv.y, 1. - uv.y)) + (paperNoise(q * 1.1) - .5) * .03 * uEdge;
  float edge = 1. - (1. - smoothstep(0., .07, d)) * .28 * uEdge;
  return vec3(1. + grain + fibre + pulp) * edge * (gl_FrontFacing ? 1. : 1. - .08 * uEdge) * paperRollShade(uv) * (1. - .38 * uDepth * paperInside() * (1. - uProgress)) * (1. - .6 * uOutline * paperOutline(uv));
}
// Tiny relief so light catches the tooth (same maths as three's perturbNormalArb).
vec3 paperBump(vec3 n, vec3 viewPos, float amount){
  float h = paperHeight(vPaper); vec3 dpdx = dFdx(-viewPos), dpdy = dFdy(-viewPos);
  vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx); float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - grad * amount);
}`;

function environment(renderer: THREE.WebGLRenderer) {
  const env = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer), owned: { dispose(): void }[] = [];
  const add = (geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: [number, number, number], side: THREE.Side = THREE.FrontSide) => {
    const m = new THREE.MeshBasicMaterial({ color, side }), mesh = new THREE.Mesh(geo, m); mesh.position.set(...at); mesh.lookAt(0, 0, 0); env.add(mesh); owned.push(geo, m);
  };
  add(new THREE.SphereGeometry(50, 32, 16), 0x2a2536, [0, 0, 0], THREE.BackSide);
  add(new THREE.PlaneGeometry(10, 38), new THREE.Color(0xffffff).multiplyScalar(3), [-28, 8, 22]);  // tall window, upper left
  add(new THREE.PlaneGeometry(6, 30), new THREE.Color(0xd3c2ef).multiplyScalar(1.2), [30, 0, 14]);  // dim lavender rim light
  add(new THREE.PlaneGeometry(30, 30), new THREE.Color(0xe9e4f2).multiplyScalar(0.7), [0, 40, 0]);   // soft top
  const texture = pmrem.fromScene(env, 0.02).texture;
  owned.forEach(o => o.dispose()); pmrem.dispose();
  return texture;
}

let live = 0;
export const liveScenes = () => live;

export function createJarScene(canvas: HTMLCanvasElement, initial: Options) {
  live++;
  const t0 = performance.now();
  let o = initial, disposed = false, time = 0;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
  renderer.setClearColor('#1E1C27'); // the transmission pass clears with this, not scene.background
  renderer.toneMapping = THREE.NoToneMapping; // Neutral/ACES darken the glass-filtered backdrop but not the cleared background
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = BACKDROP;
  scene.environment = environment(renderer);
  const camera = new THREE.PerspectiveCamera(1, 320 / 330, 10, 5000);
  const hemi = new THREE.HemisphereLight(0xf3ece6, 0x2a2433, 1), key = new THREE.DirectionalLight(0xfff0dc, 2); // warm key so cork stays cork-coloured
  key.position.set(-200, 300, 300); scene.add(hemi, key);

  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff }), clarityU = { value: 0 };
  glassMat.onBeforeCompile = sh => {
    sh.uniforms.uClarity = clarityU;
    const chunk = THREE.ShaderChunk.transmission_pars_fragment, line = 'return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );';
    if (!chunk.includes(line)) throw new Error('three transmission chunk changed');
    sh.fragmentShader = 'uniform float uClarity;\n' + sh.fragmentShader.replace('#include <transmission_pars_fragment>', chunk.replace(line,
      'float l = lod * (1. - uClarity); return mix(textureBicubic( transmissionSamplerMap, fragCoord.xy, l ), textureLod( transmissionSamplerMap, fragCoord.xy, l ), uClarity);'));
  };
  const edgeMat = new THREE.ShaderMaterial({ vertexShader: EDGE_VERT, fragmentShader: EDGE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color('#e6daef') }, uStrength: { value: 0.5 }, uPower: { value: 3 }, uOpacity: { value: 1 } } });
  const glass = new THREE.Mesh(new THREE.BufferGeometry(), glassMat), edge = new THREE.Mesh(glass.geometry, edgeMat);
  edge.renderOrder = 2; scene.add(glass, edge);

  const shadowCv = document.createElement('canvas'); shadowCv.width = shadowCv.height = 128;
  { const x = shadowCv.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(12,10,17,.55)'); g.addColorStop(1, 'rgba(12,10,17,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  const shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCv), transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(92, 48), shadowMat); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 165 - 309.5; scene.add(shadow);

  const lid = new THREE.Group(), corkSide = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()), corkTop = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  lid.add(corkSide, corkTop); scene.add(lid);
  const capA = Array.from({ length: MAX_NOTES }, () => new THREE.Vector4()), capB = Array.from({ length: MAX_NOTES }, () => new THREE.Vector4());
  const contactU = { uCapA: { value: capA }, uCapB: { value: capB }, uCapN: { value: 0 }, uContact: { value: 0 }, uKeyDir: { value: new THREE.Vector3() }, uFloorY: { value: [] as number[] } };
  const paperU = { uGrain: { value: 0 }, uFiber: { value: 0 }, uEdge: { value: 0 }, uGlow: { value: 0 }, uDepth: { value: 0 }, uOutline: { value: 0 } }; // shared by every note
  const pal = () => PALETTES[o.palette] ?? PALETTES.v10!, tone = (i: number) => { const c = pal().colors; return c[i % c.length]!; };
  const paint = (m: THREE.MeshStandardMaterial, i: number, dark = 0) => { m.color.set(tone(i)); m.emissive.copy(m.color).multiplyScalar(pal().lift * (1 - dark)).lerp(DARK, dark); m.color.multiplyScalar(1 - dark); }; // dark: unlit --paper, so it meets the card exactly
  const paperMaterial = (i: number) => {
    const m = new THREE.MeshStandardMaterial({ color: tone(i), roughness: 0.85, side: THREE.DoubleSide });
    m.userData.fade = { value: 0 }; m.userData.progress = { value: 0 }; // fade toward the backdrop inside the shader: stays opaque, so it still shows through the glass
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, paperU, contactU, { uSelf: { value: i }, uSeed: { value: i * 17.31 }, uFade: m.userData.fade, uProgress: m.userData.progress, uBackdrop: { value: BACKDROP } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 paperUv; attribute float paperConcave; varying vec2 vPaper; varying float vConcave; varying vec3 vWorldP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaper = paperUv; vConcave = paperConcave; vWorldP = (modelMatrix * vec4(transformed, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PAPER_GLSL + CONTACT_GLSL + '\nuniform int uSelf; varying vec3 vWorldP;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= paperTone(vPaper);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (paperHeight(vPaper) - .5) * .3 * uGrain, 0., 1.);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = paperBump(normal, vViewPosition, (uGrain + uFiber) * .4);')
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * uGlow * .22 * pow(1. - abs(dot(normal, normalize(vViewPosition))), 1.4);\noutgoingLight *= contactShade(vWorldP, inverseTransformDirection(normal, viewMatrix), uSelf);\noutgoingLight = mix(outgoingLight, uBackdrop, uFade);\n#include <opaque_fragment>');
    };
    return m;
  };
  /** `transparent` is baked into the program (OPAQUE define), so flip it only at the boundary and recompile; opacity alone never fades an opaque program. */
  const fadeTo = (m: THREE.Material, opacity: number) => { const t = opacity < 1; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = opacity; };
  let notes: { root: THREE.Group; yaw: THREE.Group; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; i: number; z: number; yawAt: number }[] = [];

  function buildGlass() {
    glass.geometry.dispose();
    glass.geometry = edge.geometry = new THREE.LatheGeometry(glassProfile(o.rim, o.glass.thickness), 96);
    const p = o.glass;
    glassMat.setValues({ transmission: p.transmission, ior: p.ior, roughness: p.roughness, thickness: p.thickness, // hollow shell: the ray crosses one wall, not a solid jar dispersion: p.dispersion,
      color: new THREE.Color('#ffffff').lerp(new THREE.Color('#e9e0f5'), p.tint), attenuationColor: new THREE.Color('#c3b5d5'), attenuationDistance: p.tint > 0.01 ? mix(600, 50, p.tint) : Infinity,
      specularIntensity: 0.6 + p.highlight * 0.6, // clarity: see onBeforeCompile
      clearcoat: p.highlight * 0.6, clearcoatRoughness: 0.08 });
    clarityU.value = p.clarity;
    const jar = jarInterior(p.thickness); contactU.uFloorY.value = Array.from({ length: 24 }, (_, k) => jar.floor(k * 4));
    edgeMat.uniforms.uStrength!.value = p.highlight * 0.8; edgeMat.uniforms.uPower!.value = mix(4.5, 2.2, o.rim.highlight);
    scene.environmentIntensity = p.light; scene.environmentRotation.y = (p.angle * Math.PI) / 180;
    hemi.intensity = 1.3 * p.light; key.intensity = 1.8 * p.light; key.position.set(-300 * Math.cos((p.angle * Math.PI) / 180) , 300, 300);
    contactU.uKeyDir.value.copy(key.position).normalize();
  }
  function buildCork() {
    const { side, cap, rimV } = corkProfiles(o.cork, o.rim), pivot = W(160, 91);
    const irregular = (geo: THREE.BufferGeometry) => { // hand-cut asymmetry around the axis
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) { const a = Math.atan2(pos.getZ(i), pos.getX(i)), k = 1 + o.cork.irregular * 0.03 * (Math.sin(3 * a + 1) + 0.6 * Math.sin(5 * a + 2) + 0.4 * Math.sin(pos.getY(i) * 0.3)); pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k); }
      geo.translate(-pivot.x, -pivot.y, 0); geo.computeVertexNormals(); return geo;
    };
    for (const [mesh, profile, face] of [[corkSide, side, 'side'], [corkTop, cap, 'top']] as const) {
      mesh.geometry.dispose(); mesh.material.map?.dispose();
      mesh.geometry = irregular(new THREE.LatheGeometry(profile, 72));
      const map = corkTexture(o.cork, o.rim, face, rimV);
      mesh.material.setValues({ map, bumpMap: map, bumpScale: 0.6 + o.cork.rough * 2, roughness: 0.78 + o.cork.rough * 0.2, metalness: 0 });
      mesh.material.needsUpdate = true;
    }
    lid.position.set(pivot.x, pivot.y, 0);
  }
  function buildNotes() {
    notes.forEach(n => { scene.remove(n.root); n.mesh.geometry.dispose(); n.mesh.material.dispose(); });
    notes = (notePositions(o.count) as number[][]).map((_, i) => {
      const mesh = new THREE.Mesh(noteGeometry(), paperMaterial(i));
      const yaw = new THREE.Group(), root = new THREE.Group(); yaw.add(mesh); root.add(yaw); scene.add(root); shapeNote(mesh.geometry, 0);
      return { root, yaw, mesh, i, z: 0, yawAt: 0.675 };
    });
    piles.key = '';
  }
  // Coil centre of a rolled note in its own (unscaled) coordinates: the point a resting roll turns around.
  const coil = (() => { const g = noteGeometry(); shapeNote(g, 0); g.computeBoundingBox(); const c = new THREE.Vector3(); g.boundingBox!.getCenter(c); g.dispose(); c.x = 0; return c; })();
  const piles: { key: string; all: (Rest | null)[]; left: (Rest | null)[]; lift: number } = { key: '', all: [], left: [], lift: -1 };
  const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), tmpM = new THREE.Matrix4();
  /** Rest pose → root transform (position, quaternion) for a note whose coil centre must sit on rest.center. */
  function restPose(r: Rest) {
    const x = new THREE.Vector3(...r.axis), y = UP.clone().addScaledVector(x, -UP.dot(x)).normalize(), z = new THREE.Vector3().crossVectors(x, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(tmpM.makeBasis(x, y, z)).multiply(new THREE.Quaternion().setFromAxisAngle(X, r.spin));
    const pos = new THREE.Vector3(...r.center).sub(coil.clone().multiplyScalar(NOTE_BASE).applyQuaternion(q));
    return { pos, q };
  }
  function frameCamera() {
    const D = 1500, e = Math.asin(Math.min(0.5, Math.max(0.05, o.rim.persp)));
    camera.fov = (2 * Math.atan(165 / D) * 180) / Math.PI; camera.position.set(0, D * Math.sin(e), D * Math.cos(e)); camera.lookAt(0, 0, 0);
    if (o.zoom) { const c = CROPS[o.zoom]; camera.setViewOffset(320, 330, c.x, c.y, c.w, c.h); } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  function pose(t: number) {
    time = t;
    const picked = o.pick >= 0 && o.pick < o.count;
    const key = [o.pile, o.count, o.glass.thickness, o.pick].join(':');
    if (piles.key !== key) {
      piles.key = key; piles.all = pileFor(o.pile, o.count, o.glass.thickness);
      // Keep the randomly chosen diary independent from the representative 3D roll.
      // On B pick an exposed upper/side roll. The same selected diary opens even in SVG fallback.
      piles.lift = !picked ? -1 : o.pile === 'v10' ? o.pick : chosenExposedRoll(piles.all, o.pick);
      piles.left = picked ? pileFor(o.pile, o.count, o.glass.thickness, piles.lift) : piles.all;
    }
    const v = picked ? v10Pose(o.count, piles.lift, t) : null;
    const fade = v?.fade ?? 0;
    lid.position.set(v?.lidX ?? 0, 165 - 91 - (v?.lidY ?? 0), 0);
    lid.rotation.z = -((v?.lidRot ?? 0) * Math.PI) / 180;
    for (const m of [corkSide.material, corkTop.material, glassMat]) fadeTo(m, 1 - fade);
    edgeMat.uniforms.uOpacity!.value = 1 - fade; shadowMat.opacity = 1 - fade;
    for (const m of [glass, edge, lid, shadow]) m.visible = fade < 1;
    for (const n of notes) {
      const isPicked = picked && n.i === piles.lift;
      if (isPicked && v) {
        // V10 path (SVG translate/rotate + a yaw that opens up as it rises), blended from the physical rest pose while V10 "shifts" it.
        const path = { pos: new THREE.Vector3(v.px - 160, 165 - v.py, 0), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, n.yawAt * (1 - v.shift), -(v.angle * Math.PI) / 180, 'ZYX')) };
        const rest = restPose(piles.all[n.i]!), w = t < 640 ? v.shift : 1;
        n.root.position.lerpVectors(rest.pos, path.pos, w);
        // Raise the selected exposed roll before drawing it toward the neck.
        // Avoid sweeping it sideways through the rest of the loose pile.
        const lift = Math.min(1, Math.max(0, t / 170)) * 9 * (1 - w);
        n.root.position.y += lift;
        n.root.quaternion.slerpQuaternions(rest.q, path.q, w); n.root.scale.setScalar(v.scale);
        n.yaw.rotation.y = 0; n.mesh.visible = true;
        shapeNote(n.mesh.geometry, v.progress); n.mesh.material.userData.progress.value = v.progress;
        paint(n.mesh.material, n.i, v.dark);
        fadeTo(n.mesh.material, v.noteOpacity); n.mesh.material.userData.fade.value = 0;
      } else {
        // Others settle into the gap with V10's settle timing (330–800 ms): an accelerating fall, then a tiny bounce.
        const a = restPose(piles.all[n.i]!), b = restPose((piles.left[n.i] ?? piles.all[n.i])!), u = picked ? Math.min(1, Math.max(0, (t - 330) / 470)) : 0;
        const fall = u * u, bounce = t > 800 && t < 970 ? Math.sin(Math.PI * (t - 800) / 170) * 0.8 * Math.min(1, a.pos.distanceTo(b.pos) / 4) : 0;
        n.root.position.lerpVectors(a.pos, b.pos, fall).y += bounce; n.root.quaternion.slerpQuaternions(a.q, b.q, fall); n.root.scale.setScalar(NOTE_BASE); n.yaw.rotation.y = 0;
        // Stay opaque (transparent meshes drop out of the transmission pass and would vanish behind the glass): fade to the backdrop.
        // Final colour blends to the backdrop in the shader (lighting included), the same as alpha over a flat backdrop.
        paint(n.mesh.material, n.i); n.mesh.material.userData.fade.value = fade; n.mesh.material.userData.progress.value = 0; n.mesh.visible = fade < 1;
      }
    }
    // Capsules for contact shading, from the posed notes (an unrolling note no longer is one).
    contactU.uCapN.value = notes.length; contactU.uContact.value = o.contact === 'soft' ? 1 : 0;
    notes.forEach((n, k) => {
      const sc = n.root.scale.x / NOTE_BASE, c = coil.clone().multiplyScalar(n.root.scale.x).applyQuaternion(n.root.quaternion).add(n.root.position), ax = X.clone().applyQuaternion(n.root.quaternion).multiplyScalar(CORE * sc);
      const r = (picked && n.i === piles.lift && (v?.progress ?? 0) > 0) || !n.mesh.visible ? 0 : ROLL_R * sc;
      capA[k]!.set(c.x - ax.x, c.y - ax.y, c.z - ax.z, r); capB[k]!.set(c.x + ax.x, c.y + ax.y, c.z + ax.z, 0);
    });
  }
  const stats = { frames: [] as number[], renderMs: [] as number[] };
  function render() {
    if (disposed || renderer.getContext().isContextLost()) return;
    const s = performance.now(); renderer.render(scene, camera); stats.renderMs.push(performance.now() - s);
    if (stats.renderMs.length > 600) stats.renderMs.shift();
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.dpr)); renderer.setSize(w, h, false);
    renderer.transmissionResolutionScale = o.transmissionScale;
  }
  function update(next: Options) {
    const prev = o; o = next;
    if (prev.glass !== o.glass || prev.rim.wall !== o.rim.wall || prev.rim.bead !== o.rim.bead || prev.rim.height !== o.rim.height || prev.rim.round !== o.rim.round || prev.rim.highlight !== o.rim.highlight || !glass.geometry.attributes.position) buildGlass();
    if (prev.cork !== o.cork || prev.rim !== o.rim || !corkSide.geometry.attributes.position) buildCork();
    if (prev.count !== o.count || !notes.length) buildNotes();
    const maps = o.contact === 'shadowmap';
    if (renderer.shadowMap.enabled !== maps || prev.count !== o.count) {
      renderer.shadowMap.enabled = maps; renderer.shadowMap.type = THREE.PCFSoftShadowMap; key.castShadow = maps;
      Object.assign(key.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 1, far: 1200 }); key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.002; key.shadow.camera.updateProjectionMatrix();
      notes.forEach(n => { n.mesh.castShadow = n.mesh.receiveShadow = maps; });
      scene.traverse(obj => { const m = (obj as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; }); // shadow maps change every lit program
    }
    paperU.uGrain.value = o.paper.grain; paperU.uFiber.value = o.paper.fiber; paperU.uEdge.value = o.paper.edge; paperU.uGlow.value = o.paper.glow; paperU.uDepth.value = o.paper.depth; paperU.uOutline.value = o.paper.outline;
    frameCamera(); resize(); pose(time); render();
  }
  o = { ...initial, glass: { ...initial.glass } }; // force a full first build
  update(initial);
  // Pre-build the faded (transparent) programs too, so the fade at 1120 ms does not stall on a shader compile.
  { const mats = [corkSide.material, corkTop.material, glassMat, ...notes.map(n => n.mesh.material)]; mats.forEach(m => fadeTo(m, 0.5)); renderer.compile(scene, camera); mats.forEach(m => fadeTo(m, 1)); renderer.compile(scene, camera); }
  const createMs = performance.now() - t0; // context + PMREM + geometry + first render (shader compile)
  return {
    createMs,
    update, resize,
    frame(t: number) { pose(t); render(); },
    /** Screen rect (CSS px) of the picked note, for the hand-off to the reading card. */
    noteRect() {
      const n = notes.find(m => m.i === piles.lift); if (!n || o.zoom) return null;
      const b = new THREE.Box3().setFromObject(n.mesh, true), r = canvas.getBoundingClientRect(), xs: number[] = [], ys: number[] = [];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const v = new THREE.Vector3(x, y, z).project(camera); xs.push(r.left + ((v.x + 1) / 2) * r.width); ys.push(r.top + ((1 - v.y) / 2) * r.height); }
      return new DOMRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    },
    stats,
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
      programs: renderer.info.programs?.length ?? 0, drawingBuffer: [renderer.domElement.width, renderer.domElement.height],
      gpu: (() => { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })() }),
    /** keepContext: skip forceContextLoss(), which blocked the main thread 5.2 s on software GL (SwiftShader) right as
     * the drawn diary should open. The app's canvas is removed and never restored, so GC reclaims its context. The lab
     * keeps the forced loss: it rebuilds scenes rapidly and restores lost contexts. */
    dispose(keepContext = false) {
      if (disposed) return; disposed = true; live--;
      scene.traverse(obj => {
        const m = obj as THREE.Mesh; m.geometry?.dispose();
        for (const mat of ([] as THREE.Material[]).concat(m.material ?? [])) { for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose(); mat.dispose(); }
      });
      scene.environment?.dispose(); renderer.dispose(); if (!keepContext) renderer.forceContextLoss();
    },
  };
}
export type JarScene = ReturnType<typeof createJarScene>;
