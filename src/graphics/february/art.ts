/**
 * February 2027 has two artworks and each person keeps one of them. Both are data: glyph positions baked from the study
 * (scripts/bake-february-slots.mjs) plus a palette. Coordinates are the 720 square; every mark is a letter of a diary.
 */
export const KINDS = ['stem', 'leaf', 'bud', 'petal', 'eye', 'core', 'moon', 'rab', 'cloud'] as const;
export const [STEM, LEAF, BUD, PETAL, EYE, CORE, MOON, RABBIT, CLOUD] = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
export const GOAL = 15, NEVER = 99;

type Column = number[];
type Common = {
  kind: Column; /** day that writes the glyph */ stage: Column; x: Column; y: Column; rot: Column; size: Column; alpha: Column;
  /** place on its own line, 0…1: a line is written from its first letter to its last */ t: Column;
  bold: Column; /** day from which this glyph is left out (99 = never). What a flower merely covers is worked out live (figure.ts, `under`) */ cover: Column;
  /** the whole picture is moved by this so that it LOOKS centred (AGENTS.md, 시각 보정) */ optical: number[];
  /** centres of the small flowers of days 16+, in the frame's own coordinates */ floats: number[][];
};
export type Bloom = { x: number; y: number; r: number; tilt: number; face: number; spin: number; stage: number; /** outline, part of r, in equal turns; one per day it opens */ reach: number[][] };
/** one flower that opens over several days, all petals together: per letter [x, y, rot, size] on each of those days */
export type Opening = { flower: number; r: Column; tilt: Column; slots: Column; way: number[][] };
export type FlowerData = Common & {
  flower: Column; petal: Column; rim: Column; nx: Column; ny: Column; grain: Column; under: Column;
  path: Column; flip: Column; lit: Column; /** 1 main stem · 2 leaf vein · 3 leaf rib */ role: Column;
  bx: Column; by: Column; open: Column; layer: Column; paths: number[][]; flowers: Bloom[]; bloom: Opening;
};
export type MoonData = Common & { /** place across the disc */ mu: Column; grain: Column; light: Column; pestle: Column; /** which cloud */ band: Column; moon: { x: number; y: number; R: number } };

export type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** 맑은 하늘 (confirmed 2026-12-25) */
export const SKY = { edge: rgb('#D3E9FF'), mid: rgb('#8ABFFF'), deep: rgb('#4C82F2'), rim: rgb('#D9ECFF'), throat: rgb('#FFFFFF'), eye: rgb('#FFD93D'), core: rgb('#E8932A'),
  bud: rgb('#E3A5DC'), young: rgb('#EDB8E0'), stem: rgb('#A3D07F'), leaf: rgb('#4F9A66'), vein: rgb('#B9DE97') };
export const MOONLIGHT = { edge: rgb('#FFF3D2'), mid: rgb('#FFD98F'), deep: rgb('#D79A5B'), young: rgb('#E9DDFF'), cloud: rgb('#D9D2F2') };
/** the rabbit is a shadow on the moon: three close violets, no face */
export const FUR: readonly [Rgb, Rgb, Rgb] = [[61, 54, 97], [97, 89, 143], [135, 125, 184]];

export type Art = { id: 'forget-me-not'; data: FlowerData; /** strength of the light the letters spread */ glow: number }
  | { id: 'moon-rabbit'; data: MoonData; glow: number };
