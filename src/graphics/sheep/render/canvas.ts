/**
 * Canvas 2D: the first frame, the fallback, and the still tile. It fills pixels itself from the shared atlas. Measured on the
 * 15-day month (2,192 glyphs, each at its own angle): fillText reached 3–9 frames a second and sprites were no better, because the
 * browser re-rasterises every rotated letter; this loop needs no GPU and its cost depends only on the inked area.
 */
import type { Sculpture } from '../sculpture';
import type { Frame } from '../motion/frame';
import { Atlas, CELL_PX, LEVELS, type Cell } from './atlas';
import { EM, INVISIBLE, contrast, type Camera, type Renderer } from './glyph';

/** contrast() as 16 lookup tables over byte coverage, so the inner loop stays a table read */
const LIFT = Array.from({ length: 16 }, (_, j) => Float32Array.from({ length: 257 }, (_, c) => 255 * (Math.min(c, 255) / 255) ** (0.7 + (0.3 * j) / 15)));

export class CanvasRenderer implements Renderer {
  private g: CanvasRenderingContext2D;
  private image: ImageData | null = null;
  private atlas: Atlas | null = null; private cells: Cell[] = [];
  constructor(readonly canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d'); if (!g) throw new Error('canvas-2d-unavailable');
    this.g = g;
  }
  setContent(s: Sculpture, atlas: Atlas) { this.atlas = atlas; this.cells = s.glyphs.map((g, i) => atlas.cells.get(Atlas.key(g.glyph, !!s.heavy[i]))!); }
  resize(px: number) { if (this.canvas.width !== px || this.canvas.height !== px) { // a new canvas is 300 × 150
      this.canvas.width = this.canvas.height = px; this.image = null; } }
  draw(f: Frame, cam: Camera) {
    const W = this.canvas.width, atlas = this.atlas; if (!W || !atlas) return;
    const image = (this.image ??= this.g.createImageData(W, W)), out = image.data, k = (W / 720) * cam.zoom; out.fill(0);
    for (let o = 0; o < f.n; o++) {
      const i = f.order[o]!, alpha = f.alpha[i]!; if (alpha < INVISIBLE) continue;
      const cell = this.cells[i]!, scale = (f.size[i]! * k) / EM, q = f.squash[i]!, cos = Math.cos(f.rot[i]!), sin = Math.sin(f.rot[i]!), x = (f.x[i]! - cam.x) * k + W / 2, y = (f.y[i]! - cam.y) * k + W / 2;
      const hx = (cell.hx + 1) * scale, hy = (cell.hy + 1) * scale * q, bw = Math.abs(cos) * hx + Math.abs(sin) * hy, bh = Math.abs(sin) * hx + Math.abs(cos) * hy;
      const x0 = Math.max(0, Math.floor(x - bw)), x1 = Math.min(W - 1, Math.ceil(x + bw)), y0 = Math.max(0, Math.floor(y - bh)), y1 = Math.min(W - 1, Math.ceil(y + bh)); if (x0 > x1 || y0 > y1) continue;
      const level = Math.max(0, Math.min(LEVELS - 1, Math.floor(-Math.log2(scale)))), map = atlas.pages[cell.page]![level]!, S = atlas.size >> level, t = 1 / (scale * (1 << level)), cx = (cell.u + CELL_PX / 2) / (1 << level) - 0.5, cy = (cell.v + CELL_PX / 2) / (1 << level) - 0.5;
      const lift = LIFT[Math.round(((contrast(scale * EM) - 0.7) / 0.3) * 15)]!, ux = cos * t, uy = sin * t, vx = (-sin * t) / q, vy = (cos * t) / q, mx = (cell.hx + 1) / (1 << level), my = (cell.hy + 1) / (1 << level), R = f.rgb[i * 3]!, G = f.rgb[i * 3 + 1]!, B = f.rgb[i * 3 + 2]!, A = alpha / 255;
      for (let py = y0; py <= y1; py++) {
        const dy = py + 0.5 - y; let dx = x0 + 0.5 - x, u = dx * ux + dy * uy, v = dx * vx + dy * vy, p = (py * W + x0) * 4;
        for (let px = x0; px <= x1; px++, u += ux, v += vx, p += 4) {
          if (u < -mx || u > mx || v < -my || v > my) continue;
          const sx = cx + u, sy = cy + v, ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, m = iy * S + ix;
          const a = A * lift[((map[m]! * (1 - fx) + map[m + 1]! * fx) * (1 - fy) + (map[m + S]! * (1 - fx) + map[m + S + 1]! * fx) * fy + 0.5) | 0]!;
          if (a < 0.004) continue;
          const under = out[p + 3]!;
          if (!under) { out[p] = R; out[p + 1] = G; out[p + 2] = B; out[p + 3] = a * 255; continue; }
          const d = (under / 255) * (1 - a), w = a + d; // "over", straight alpha
          out[p] = (R * a + out[p]! * d) / w; out[p + 1] = (G * a + out[p + 1]! * d) / w; out[p + 2] = (B * a + out[p + 2]! * d) / w; out[p + 3] = w * 255;
        }
      }
    }
    this.g.putImageData(image, 0, 0);
  }
  dispose() { this.atlas = null; this.cells = []; this.image = null; this.canvas.width = this.canvas.height = 0; }
}
