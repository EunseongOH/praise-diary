/** How one grapheme is inked — shared by the Canvas renderer and the atlas, so both show the same letter shape. */
export type Type = { family: string; regular: number; bold: number };
export const EM = 46; // font px of the reference drawing
export const fontOf = (type: Type, heavy: boolean) => `${heavy ? type.bold : type.regular} ${EM}px ${type.family}`;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
export const isEmoji = (glyph: string) => EMOJI.test(glyph) && !/^\p{N}$/u.test(glyph);
/** Wide clusters (family emoji, ligatures) are squeezed into 1.2 em instead of running into the next cell. */
export const MAX_WIDTH = EM * 1.2;
export function ink(g: CanvasRenderingContext2D, glyph: string, x: number, y: number) { g.fillText(glyph, x, y, MAX_WIDTH); }
/** A colour emoji ignores fillStyle. Keep its drawing as shading in one ink, so it joins the palette like every other glyph. */
export function toMask(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const im = g.getImageData(x, y, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const lum = (0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!) / 255; d[i + 3] = d[i + 3]! * (0.3 + 0.7 * lum); d[i] = d[i + 1] = d[i + 2] = 255; }
  g.putImageData(im, x, y);
}
/** World → canvas pixels. zoom 1 shows the whole 720 square. */
export type Camera = { x: number; y: number; zoom: number };
export const CENTRE: Camera = { x: 360, y: 360, zoom: 1 };
export interface Renderer { resize(px: number): void; draw(frame: import('../motion/frame').Frame, camera: Camera): void; dispose(): void }
export const INVISIBLE = 0.012;
/**
 * Coverage exponent for a glyph `px` pixels tall: below 10 px, partial pixels are lifted (cover^0.7 at 4 px) the way browsers
 * render small text, so small letters keep their weight instead of fading into the background. Same in both renderers.
 */
export const contrast = (px: number) => 1 - 0.3 * Math.max(0, Math.min(1, (10 - px) / 6));
