/**
 * One frame of the artwork: the ONLY thing a renderer sees. Positions are world units (720 square), independent of Canvas/WebGL.
 * Arrays are allocated once per diary change and rewritten in place, so a frame allocates nothing.
 */
export type Frame = {
  n: number;
  x: Float32Array; y: Float32Array; z: Float32Array;
  /** font size in world units after perspective · rotation · thickness across the curve (a band turning edge-on) */
  size: Float32Array; rot: Float32Array; squash: Float32Array;
  alpha: Float32Array; rgb: Uint8Array;
  /** surface normal, used by the lighting only */ nx: Float32Array; ny: Float32Array; nz: Float32Array;
  /** extra light from motion (glint along a fibre, sun pulse) */ glow: Float32Array;
  /** back-to-front drawing order */ order: Uint16Array;
};
export const createFrame = (n: number): Frame => {
  const f = () => new Float32Array(n);
  return { n, x: f(), y: f(), z: f(), size: f(), rot: f(), squash: f(), alpha: f(), rgb: new Uint8Array(n * 3), nx: f(), ny: f(), nz: f(), glow: f(), order: new Uint16Array(n) };
};

const BUCKETS = 512, Z0 = -90, Z1 = 130, counts = new Uint32Array(BUCKETS * 2 + 1);
/** Stable counting sort by depth; the sun always lies behind the sheep. O(n), no allocation. */
export function sortFrame(f: Frame, sun: Uint8Array) {
  counts.fill(0);
  const key = (i: number) => (sun[i] ? 0 : BUCKETS) + Math.max(0, Math.min(BUCKETS - 1, ((f.z[i]! - Z0) / (Z1 - Z0)) * BUCKETS | 0));
  for (let i = 0; i < f.n; i++) counts[key(i) + 1]!++;
  for (let b = 1; b < counts.length; b++) counts[b]! += counts[b - 1]!;
  for (let i = 0; i < f.n; i++) f.order[counts[key(i)]!++] = i;
}

/** Everything the motion modules need to know about "now". */
export type Beat = {
  /** presentation time (s) */ t: number;
  /** 0 = the still sculpture, 1 = full motion; eases in so nothing jumps when motion starts */ ramp: number;
  /** ∫ramp dt: turning angles use this, so they start from rest */ turn: number;
  /** 15일 완성 study: radius of the light wave leaving the sun (< 0 = none) and its strength */ wave: number; waveGain: number;
};
/** Light wave of the completion moment at distance r from the sun. */
export const waveAt = (b: Beat, r: number) => { if (b.wave < 0) return 0; const d = (r - b.wave) / 58; return b.waveGain * Math.exp(-d * d); };

export type MotionParams = {
  /** amplitude of each character, 1 = designed strength (lab sliders 0…1.5) */
  structure: number; ribbon: number; particles: number; solar: number;
  /** fibre wave travel speed (rad/s) */ fibreSpeed: number;
  /** ribbon: seconds per turn around the fibre, world units per twist, depth reach, tilt of the orbit */ turnSeconds: number; pitch: number; bandDepth: number; tilt: number;
  /** particles: free roaming radius and speed (world units, units/s) */ roam: number; flowSpeed: number;
};
/** Comparable directions, not decisions. M4–M6 are ports of v0.9 / v0.9.1 and live in src/dev/januaryLab/legacy.ts. */
export const PRESETS = {
  M7: { structure: 1, ribbon: 1, particles: 1, solar: 1, fibreSpeed: 0.62, turnSeconds: 17, pitch: 128, bandDepth: 34, tilt: 0.9, roam: 46, flowSpeed: 10 },
  M8: { structure: 1.35, ribbon: 1.15, particles: 1, solar: 1.2, fibreSpeed: 0.85, turnSeconds: 10.5, pitch: 84, bandDepth: 46, tilt: 0.75, roam: 42, flowSpeed: 11 },
  M9: { structure: 0.7, ribbon: 0.8, particles: 1.25, solar: 0.85, fibreSpeed: 0.45, turnSeconds: 24, pitch: 170, bandDepth: 28, tilt: 1, roam: 72, flowSpeed: 17 },
} satisfies Record<string, MotionParams>;
export type PresetId = keyof typeof PRESETS;
