/**
 * WebGL: one instanced draw call, one quad per glyph, 36 bytes each. WebGL 2, or WebGL 1 with ANGLE_instanced_arrays; anything
 * less throws and the host stays on Canvas. Colours arrive finished from the shared frame, so both renderers show the same picture;
 * `relief` is the only GPU-only effect (a thin lit edge toward the sun) and is off unless asked for.
 */
import type { Sculpture } from '../sculpture';
import type { Frame } from '../motion/frame';
import { SUN_X, SUN_Y } from '../geometry';
import { Atlas, MAX_PAGES, QUAD, CELL_PX } from './atlas';
import { INVISIBLE, type Camera, type Renderer } from './glyph';

const VS = `
attribute vec2 corner; attribute vec4 place; attribute vec4 cell; attribute vec4 ink;
uniform vec4 camera; uniform float cellUV; uniform vec2 sun; uniform float pxScale;
varying vec2 vUV; varying vec4 vInk; varying float vPage; varying vec2 vSun; varying float vGamma;
void main() {
  float c = cos(place.w), s = sin(place.w);
  vec2 q = corner * place.z * ${(QUAD / 2).toFixed(6)} * vec2(1.0, cell.x);
  vec2 world = place.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  gl_Position = vec4((world - camera.xy) * camera.zw, 0.0, 1.0);
  vUV = cell.yz + (corner * 0.5 + 0.5) * cellUV; vInk = ink; vPage = cell.w;
  vGamma = 1.0 - 0.3 * clamp((10.0 - place.z * pxScale) / 6.0, 0.0, 1.0); // glyph.ts contrast()
  vec2 d = normalize(sun - place.xy + vec2(0.001)); vSun = vec2(d.x * c + d.y * s, -d.x * s + d.y * c) * cellUV * 0.035;
}`;
const FS = `
precision mediump float;
uniform sampler2D page0; uniform sampler2D page1; uniform sampler2D page2; uniform sampler2D page3; uniform float relief;
varying highp vec2 vUV; varying vec4 vInk; varying float vPage; varying highp vec2 vSun; varying float vGamma;
float cover(highp vec2 uv) {
  if (vPage < 0.5) return texture2D(page0, uv, -0.5).a;
  if (vPage < 1.5) return texture2D(page1, uv, -0.5).a;
  if (vPage < 2.5) return texture2D(page2, uv, -0.5).a;
  return texture2D(page3, uv, -0.5).a;
}
void main() {
  float a = pow(cover(vUV), vGamma);
  vec3 c = vInk.rgb;
  if (relief > 0.0) { float edge = a - cover(vUV + vSun); c = clamp(c + relief * (max(edge, 0.0) * vec3(0.5, 0.36, 0.2) + min(edge, 0.0) * vec3(0.22, 0.2, 0.12)), 0.0, 1.0); }
  a *= vInk.a;
  gl_FragColor = vec4(c * a, a);
}`;
const STRIDE = 36;
type GL = WebGLRenderingContext | WebGL2RenderingContext;

export class WebGLRenderer implements Renderer {
  readonly version: 1 | 2;
  private gl: GL;
  private inst: { divisor(loc: number, d: number): void; draw(count: number): void };
  private program!: WebGLProgram; private textures: WebGLTexture[] = []; private buffers: WebGLBuffer[] = [];
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private atlas: Atlas | null = null; private n = 0; private bytes = new ArrayBuffer(0); private floats = new Float32Array(0); private u8 = new Uint8Array(0);
  private glyphCells: Float32Array = new Float32Array(0);
  relief = 0;
  /** last verify(): share of ink found in another part of the picture than expected */ apart = 0;
  constructor(readonly canvas: HTMLCanvasElement) {
    const attributes: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
    const gl2 = canvas.getContext('webgl2', attributes), gl = gl2 ?? canvas.getContext('webgl', attributes);
    if (!gl) throw new Error('webgl-unavailable');
    this.gl = gl; this.version = gl2 ? 2 : 1;
    if (gl2) this.inst = { divisor: (l, d) => gl2.vertexAttribDivisor(l, d), draw: c => gl2.drawArraysInstanced(gl2.TRIANGLE_STRIP, 0, 4, c) };
    else { const x = gl.getExtension('ANGLE_instanced_arrays'); if (!x) throw new Error('webgl-instancing-unavailable'); this.inst = { divisor: (l, d) => x.vertexAttribDivisorANGLE(l, d), draw: c => x.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, c) }; }
    this.build();
  }
  private shader(type: number, source: string) {
    const gl = this.gl, s = gl.createShader(type); if (!s) throw new Error('webgl-context-lost');
    gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(`shader-compile: ${log}`); }
    return s;
  }
  private build() {
    const gl = this.gl, vs = this.shader(gl.VERTEX_SHADER, VS), fs = this.shader(gl.FRAGMENT_SHADER, FS), p = gl.createProgram()!;
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getProgramInfoLog(p); gl.deleteProgram(p); throw new Error(`program-link: ${log}`); }
    this.program = p; gl.useProgram(p);
    for (const u of ['camera', 'cellUV', 'sun', 'relief', 'pxScale']) this.uniforms[u] = gl.getUniformLocation(p, u);
    for (let i = 0; i < MAX_PAGES; i++) gl.uniform1i(gl.getUniformLocation(p, `page${i}`), i);
    gl.uniform2f(this.uniforms.sun!, SUN_X, SUN_Y);
    const quad = gl.createBuffer()!, inst = gl.createBuffer()!; this.buffers = [quad, inst];
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(p, 'corner'); gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (const [name, size, type, norm, offset] of [['place', 4, gl.FLOAT, false, 0], ['cell', 4, gl.FLOAT, false, 16], ['ink', 4, gl.UNSIGNED_BYTE, true, 32]] as const) {
      const l = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, type, norm, STRIDE, offset); this.inst.divisor(l, 1);
    }
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
  }
  /** Uploads the atlas only when it is a new one (a glyph it did not hold yet, or the font arrived). */
  setContent(s: Sculpture, atlas: Atlas) {
    const gl = this.gl;
    if (atlas !== this.atlas) {
      const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192); this.dropTextures();
      if (atlas.size > limit || atlas.pages.length > MAX_PAGES) throw new Error(`atlas-too-large: ${atlas.pages.length} × ${atlas.size}, limit ${limit}`);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      atlas.pages.forEach((levels, i) => {
        const t = gl.createTexture()!; this.textures.push(t); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, atlas.size, atlas.size, 0, gl.ALPHA, gl.UNSIGNED_BYTE, levels[0]!); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      });
      this.atlas = atlas; gl.uniform1f(this.uniforms.cellUV!, CELL_PX / atlas.size);
    }
    this.glyphCells = new Float32Array(s.n * 3);
    s.glyphs.forEach((g, i) => { const c = atlas.cells.get(Atlas.key(g.glyph, !!s.heavy[i]))!; this.glyphCells.set([c.u / atlas.size, c.v / atlas.size, c.page], i * 3); });
    if (s.n > this.n) {
      this.n = s.n; this.bytes = new ArrayBuffer(s.n * STRIDE); this.floats = new Float32Array(this.bytes); this.u8 = new Uint8Array(this.bytes);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[1]!); gl.bufferData(gl.ARRAY_BUFFER, this.bytes.byteLength, gl.DYNAMIC_DRAW);
    }
  }
  resize(px: number) { if (this.canvas.width !== px || this.canvas.height !== px) this.canvas.width = this.canvas.height = px; }
  draw(f: Frame, cam: Camera) {
    if (this.gl.isContextLost()) throw new Error('context-lost'); // the browser's event can come half a second later
    const gl = this.gl, F = this.floats, U = this.u8, C = this.glyphCells; let k = 0;
    for (let o = 0; o < f.n; o++) {
      const i = f.order[o]!, a = f.alpha[i]!; if (a < INVISIBLE) continue;
      const b = k * 9, c = k * STRIDE + 32; k++;
      F[b] = f.x[i]!; F[b + 1] = f.y[i]!; F[b + 2] = f.size[i]!; F[b + 3] = f.rot[i]!; F[b + 4] = f.squash[i]!; F[b + 5] = C[i * 3]!; F[b + 6] = C[i * 3 + 1]!; F[b + 7] = C[i * 3 + 2]!;
      U[c] = f.rgb[i * 3]!; U[c + 1] = f.rgb[i * 3 + 1]!; U[c + 2] = f.rgb[i * 3 + 2]!; U[c + 3] = a * 255 + 0.5;
    }
    const W = this.canvas.width, s = cam.zoom / 360;
    gl.viewport(0, 0, W, W); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!k) return;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, F.subarray(0, k * 9));
    gl.uniform4f(this.uniforms.camera!, cam.x, cam.y, s, -s); gl.uniform1f(this.uniforms.relief!, this.relief); gl.uniform1f(this.uniforms.pxScale!, (W / 720) * cam.zoom);
    this.inst.draw(k);
  }
  /**
   * Does the frame just drawn really exist, and is it where it should be? Compares the amount of ink, and how it is spread over an
   * 8×8 grid, with the frame data (an empty, flipped, shifted or scrambled picture fails). Call in the same task as draw(). `area` limits the read for cheap repeats.
   */
  verify(f: Frame, cam: Camera, whole = true): { ok: boolean; reason: string } {
    const gl = this.gl, W = this.canvas.width, k = (W / 720) * cam.zoom;
    if (gl.isContextLost()) return { ok: false, reason: 'context-lost' };
    const error = gl.getError(); if (error) return { ok: false, reason: `gl-error-${error}` };
    const side = whole ? W : Math.min(W, 128), x0 = whole ? 0 : Math.round(this.spot(f, 0, cam, W, side)), y0 = whole ? 0 : Math.round(this.spot(f, 1, cam, W, side));
    const wantAt = new Float64Array(64), gotAt = new Float64Array(64), cell = (x: number, y: number) => (y * 8 / side | 0) * 8 + (x * 8 / side | 0); let want = 0, got = 0;
    for (let i = 0; i < f.n; i++) { const x = (f.x[i]! - cam.x) * k + W / 2 - x0, y = (f.y[i]! - cam.y) * k + W / 2 - y0; if (x < 0 || y < 0 || x >= side || y >= side) continue; const a = f.alpha[i]! * (f.size[i]! * k) ** 2 * 0.3; want += a; wantAt[cell(x, y)]! += a; }
    if (want < 40) return { ok: true, reason: 'nothing-to-see-yet' };
    const px = new Uint8Array(side * side * 4); gl.readPixels(x0, W - y0 - side, side, side, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 3, n = 0; i < px.length; i += 4, n++) { const a = px[i]! / 255; if (a > 0.02) { got += a; gotAt[cell(n % side, side - 1 - Math.floor(n / side))]! += a; } }
    if (got < want * 0.3) return { ok: false, reason: 'blank-frame' };
    let apart = 0; for (let i = 0; i < 64; i++) apart += Math.abs(gotAt[i]! / got - wantAt[i]! / want) / 2; // measured: correct ≤ 0.025, flipped / moved 30 units / wrong scale ≥ 0.11
    this.apart = apart; if (whole && apart > 0.08) return { ok: false, reason: 'misplaced-frame' };
    return { ok: true, reason: 'verified' };
  }
  private spot(f: Frame, axis: 0 | 1, cam: Camera, W: number, side: number) {
    let best = 0; for (let i = 1; i < f.n; i++) if (f.alpha[i]! * f.size[i]! > f.alpha[best]! * f.size[best]!) best = i; // around the strongest glyph
    const v = axis ? f.y[best]! - cam.y : f.x[best]! - cam.x; return Math.max(0, Math.min(W - side, v * (W / 720) * cam.zoom + W / 2 - side / 2));
  }
  private dropTextures() { for (const t of this.textures) this.gl.deleteTexture(t); this.textures = []; this.atlas = null; }
  /** Deletes resources but keeps the context: forcing a loss blocked the main thread for seconds in the glass-jar work (PR #49). */
  dispose() { const gl = this.gl; this.dropTextures(); for (const b of this.buffers) gl.deleteBuffer(b); gl.deleteProgram(this.program); this.n = 0; this.bytes = new ArrayBuffer(0); this.floats = new Float32Array(0); this.u8 = new Uint8Array(0); this.canvas.width = this.canvas.height = 1; }
  info() { return { version: this.version, pages: this.atlas?.pages.length ?? 0, pageSize: this.atlas?.size ?? 0, cells: this.atlas?.cells.size ?? 0 }; }
}
