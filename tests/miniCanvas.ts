import { vi } from 'vitest';

/**
 * A tiny software 2D canvas for tests (jsdom has none). Real pixels (premultiplied RGBA floats), real compositing
 * (source-over/atop/in/out/over and the separable blend modes), real clipping, transforms, polygon fills (non-zero
 * winding) and strokes. Simplifications: gradients and patterns paint their average colour, text fills its estimated
 * box, filters (blur) are ignored. Good enough to tell whether a layer is actually visible in the final picture.
 *
 * `installMiniCanvas()` makes every `HTMLCanvasElement#getContext('2d')` return one of these.
 */

type Paint = { r: number; g: number; b: number; a: number }; // premultiplied
type Pt = [number, number];
type M = [number, number, number, number, number, number];
/** Coverage inside a device-pixel box (inclusive bounds); mask is (x1-x0+1)×(y1-y0+1). */
interface Cover { mask: Uint8Array; x0: number; y0: number; x1: number; y1: number }
const covered = (c: Cover, x: number, y: number) => x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1 && c.mask[(y - c.y0) * (c.x1 - c.x0 + 1) + (x - c.x0)] === 1;
/** Internal resolution factor (set by installMiniCanvas): 0.5 renders at half size, 4× faster. */
let K = 1;

interface State {
  m: M;
  alpha: number;
  op: string;
  fill: unknown;
  stroke: unknown;
  lineWidth: number;
  dash: number[];
  clip: Cover | null;
  font: string;
  textAlign: string;
  textBaseline: string;
}

export function parseColor(c: string): Paint | null {
  const s = c.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1]!;
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
    const a = h.length === 8 ? n(6) : 1;
    return { r: n(0) * a, g: n(2) * a, b: n(4) * a, a };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1]!.split(/[,\s/]+/).filter(Boolean).map(Number);
    const a = p[3] ?? 1;
    return { r: (p[0]! / 255) * a, g: (p[1]! / 255) * a, b: (p[2]! / 255) * a, a };
  }
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (s === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  if (s === 'white') return { r: 1, g: 1, b: 1, a: 1 };
  return null;
}

class MiniGradient {
  stops: Paint[] = [];
  addColorStop(_at: number, color: string) {
    const p = parseColor(color);
    if (!p) throw new SyntaxError('bad colour');
    this.stops.push(p);
  }
  average(): Paint {
    const n = this.stops.length || 1;
    const s = this.stops.reduce((a, p) => ({ r: a.r + p.r, g: a.g + p.g, b: a.b + p.b, a: a.a + p.a }), { r: 0, g: 0, b: 0, a: 0 });
    return { r: s.r / n, g: s.g / n, b: s.b / n, a: s.a / n };
  }
}
class MiniPattern {
  constructor(public avg: Paint) {}
}

const contexts = new WeakMap<object, MiniContext>();
const sizeOf = (src: { width?: number; height?: number }) => ({ w: src.width ?? 0, h: src.height ?? 0 });

const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const apply = (m: M, x: number, y: number): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const invert = (m: M): M => {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
};

function blendChannel(op: string, cb: number, cs: number): number {
  switch (op) {
    case 'multiply':
      return cb * cs;
    case 'screen':
      return cb + cs - cb * cs;
    case 'darken':
      return Math.min(cb, cs);
    case 'lighten':
      return Math.max(cb, cs);
    case 'overlay':
      return cb <= 0.5 ? 2 * cb * cs : 1 - 2 * (1 - cb) * (1 - cs);
    case 'soft-light':
      return cs <= 0.5 ? cb - (1 - 2 * cs) * cb * (1 - cb) : cb + (2 * cs - 1) * (Math.sqrt(cb) - cb);
    case 'hard-light':
      return cs <= 0.5 ? 2 * cb * cs : 1 - 2 * (1 - cb) * (1 - cs);
    case 'color-dodge':
      return cs >= 1 ? 1 : Math.min(1, cb / (1 - cs));
    case 'color-burn':
      return cs <= 0 ? 0 : 1 - Math.min(1, (1 - cb) / cs);
    case 'difference':
      return Math.abs(cb - cs);
    case 'exclusion':
      return cb + cs - 2 * cb * cs;
    default:
      return cs;
  }
}

/** Ops that clear the destination where the source is transparent (they affect the whole clip area). */
const WHOLE_AREA = new Set(['destination-in', 'source-in', 'destination-atop', 'source-out', 'copy']);

export class MiniContext {
  data: Float32Array;
  width: number;
  height: number;
  private st: State;
  private stack: State[] = [];
  private paths: Pt[][] = [];
  imageSmoothingEnabled = true;
  imageSmoothingQuality = 'low';
  lineCap = 'butt';
  lineJoin = 'miter';
  filter = 'none';
  /** Every draw call, for tests that want to know what was drawn. */
  log: string[] = [];

  constructor(public canvas: HTMLCanvasElement) {
    // Small canvases (pattern tiles) keep full resolution so thin lines in a tile still count.
    this.k = canvas.width >= 64 || canvas.height >= 64 ? K : 1;
    this.srcW = canvas.width;
    this.srcH = canvas.height;
    this.width = Math.max(0, Math.ceil(canvas.width * this.k));
    this.height = Math.max(0, Math.ceil(canvas.height * this.k));
    this.data = new Float32Array(this.width * this.height * 4);
    this.st = this.fresh();
  }
  k: number;
  private srcW: number;
  private srcH: number;
  private fresh(): State {
    return { m: [this.k, 0, 0, this.k, 0, 0], alpha: 1, op: 'source-over', fill: '#000000', stroke: '#000000', lineWidth: 1, dash: [], clip: null, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic' };
  }
  /** Re-syncs with the element's size (setting width/height clears a real canvas). */
  sync() {
    if (this.canvas.width !== this.srcW || this.canvas.height !== this.srcH) {
      this.srcW = this.canvas.width;
      this.srcH = this.canvas.height;
      this.width = Math.max(0, Math.ceil(this.canvas.width * this.k));
      this.height = Math.max(0, Math.ceil(this.canvas.height * this.k));
      this.data = new Float32Array(this.width * this.height * 4);
      this.st = this.fresh();
      this.stack = [];
    }
  }

  // ----- state -----
  get globalAlpha() { return this.st.alpha; }
  set globalAlpha(v: number) { if (Number.isFinite(v) && v >= 0 && v <= 1) this.st.alpha = v; }
  get globalCompositeOperation() { return this.st.op; }
  set globalCompositeOperation(v: string) { this.st.op = v; }
  get fillStyle(): string | CanvasGradient | CanvasPattern { return this.st.fill as string; }
  set fillStyle(v: string | CanvasGradient | CanvasPattern) { this.st.fill = v; }
  get strokeStyle(): string | CanvasGradient | CanvasPattern { return this.st.stroke as string; }
  set strokeStyle(v: string | CanvasGradient | CanvasPattern) { this.st.stroke = v; }
  get lineWidth() { return this.st.lineWidth; }
  set lineWidth(v: number) { if (v > 0) this.st.lineWidth = v; }
  get font() { return this.st.font; }
  set font(v: string) { this.st.font = v; }
  get textAlign() { return this.st.textAlign; }
  set textAlign(v: string) { this.st.textAlign = v; }
  get textBaseline() { return this.st.textBaseline; }
  set textBaseline(v: string) { this.st.textBaseline = v; }
  setLineDash(d: number[]) { this.st.dash = [...d]; }
  getLineDash() { return this.st.dash; }
  save() { this.stack.push({ ...this.st, m: [...this.st.m] as M, dash: [...this.st.dash] }); }
  restore() { const s = this.stack.pop(); if (s) this.st = s; }

  // ----- transforms -----
  translate(x: number, y: number) { this.st.m = mul(this.st.m, [1, 0, 0, 1, x, y]); }
  scale(x: number, y: number) { this.st.m = mul(this.st.m, [x, 0, 0, y, 0, 0]); }
  rotate(a: number) { const c = Math.cos(a), s = Math.sin(a); this.st.m = mul(this.st.m, [c, s, -s, c, 0, 0]); }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) { this.st.m = mul(this.st.m, [a, b, c, d, e, f]); }
  setTransform(a: number, b = 0, c = 0, d = 1, e = 0, f = 0) { const k = this.k; this.st.m = [a * k, b * k, c * k, d * k, e * k, f * k]; }
  resetTransform() { this.st.m = [this.k, 0, 0, this.k, 0, 0]; }

  // ----- paths -----
  beginPath() { this.paths = []; }
  private pt(x: number, y: number) { return apply(this.st.m, x, y); }
  private cur(): Pt[] { let p = this.paths[this.paths.length - 1]; if (!p) { p = []; this.paths.push(p); } return p; }
  moveTo(x: number, y: number) { this.paths.push([this.pt(x, y)]); }
  lineTo(x: number, y: number) { this.cur().push(this.pt(x, y)); }
  closePath() { /* polygons are closed implicitly */ }
  rect(x: number, y: number, w: number, h: number) { this.paths.push([this.pt(x, y), this.pt(x + w, y), this.pt(x + w, y + h), this.pt(x, y + h)]); }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number) {
    const pts: Pt[] = [];
    const n = 32;
    const span = Math.abs(a1 - a0) >= Math.PI * 2 ? Math.PI * 2 : a1 - a0;
    for (let i = 0; i <= n; i++) {
      const a = a0 + (span * i) / n;
      const ex = rx * Math.cos(a), ey = ry * Math.sin(a);
      pts.push(this.pt(x + ex * Math.cos(rot) - ey * Math.sin(rot), y + ex * Math.sin(rot) + ey * Math.cos(rot)));
    }
    this.cur().push(...pts);
  }
  arc(x: number, y: number, r: number, a0: number, a1: number) { this.ellipse(x, y, r, r, 0, a0, a1); }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
    const p = this.cur();
    const last = p[p.length - 1];
    const [x0, y0] = last ? apply(invert(this.st.m), last[0], last[1]) : [x, y];
    for (let i = 1; i <= 8; i++) {
      const t = i / 8, u = 1 - t;
      p.push(this.pt(u * u * u * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x, u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y));
    }
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) { this.bezierCurveTo(cx, cy, cx, cy, x, y); }

  /** Coverage mask (1 byte per pixel) of polygons, non-zero winding at pixel centres. */
  private cover(polys: Pt[][], evenOdd = false): Cover {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const bx0 = Math.max(0, Math.floor(x0)), by0 = Math.max(0, Math.floor(y0));
    const bx1 = Math.min(this.width - 1, Math.ceil(x1)), by1 = Math.min(this.height - 1, Math.ceil(y1));
    const bw = Math.max(0, bx1 - bx0 + 1);
    const mask = new Uint8Array(bw * Math.max(0, by1 - by0 + 1));
    const edges: [number, number, number, number][] = [];
    for (const p of polys) {
      if (p.length < 3) continue;
      for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!; if (a[1] !== b[1]) edges.push([a[0], a[1], b[0], b[1]]); }
    }
    for (let y = by0; y <= by1; y++) {
      const cy = y + 0.5;
      const xs: [number, number][] = [];
      for (const [ax, ay, bx, by] of edges) {
        if ((cy >= ay && cy < by) || (cy >= by && cy < ay)) xs.push([ax + ((cy - ay) / (by - ay)) * (bx - ax), by > ay ? 1 : -1]);
      }
      if (!xs.length) continue;
      xs.sort((a, b) => a[0] - b[0]);
      let wind = 0;
      for (let i = 0; i < xs.length - 1; i++) {
        wind += evenOdd ? 1 : xs[i]![1];
        const inside = evenOdd ? wind % 2 === 1 : wind !== 0;
        if (!inside) continue;
        const from = Math.max(bx0, Math.ceil(xs[i]![0] - 0.5)), to = Math.min(bx1, Math.ceil(xs[i + 1]![0] - 0.5) - 1);
        for (let x = from; x <= to; x++) mask[(y - by0) * bw + (x - bx0)] = 1;
      }
    }
    return { mask, x0: bx0, y0: by0, x1: bx1, y1: by1 };
  }

  private paintOf(style: unknown): Paint | null {
    if (typeof style === 'string') return parseColor(style);
    if (style instanceof MiniGradient) return style.average();
    if (style instanceof MiniPattern) return style.avg;
    return null;
  }

  /** Composites a source onto the canvas inside `area` (device pixels), sampling `src(x, y)` (premultiplied). */
  private composite(cov: Cover | null, src: (x: number, y: number) => Paint | null) {
    const op = this.st.op;
    const whole = WHOLE_AREA.has(op);
    const clip = this.st.clip;
    let [X0, Y0, X1, Y1] = whole || !cov ? [0, 0, this.width - 1, this.height - 1] : [cov.x0, cov.y0, cov.x1, cov.y1];
    if (clip) { X0 = Math.max(X0, clip.x0); Y0 = Math.max(Y0, clip.y0); X1 = Math.min(X1, clip.x1); Y1 = Math.min(Y1, clip.y1); }
    const d = this.data;
    for (let y = Y0; y <= Y1; y++) {
      for (let x = X0; x <= X1; x++) {
        const i = y * this.width + x;
        if (clip && !covered(clip, x, y)) continue;
        const inShape = !cov || covered(cov, x, y);
        let s: Paint = { r: 0, g: 0, b: 0, a: 0 };
        if (inShape) {
          const p = src(x, y);
          if (p) { const k = this.st.alpha; s = { r: p.r * k, g: p.g * k, b: p.b * k, a: p.a * k }; }
        } else if (!whole) continue;
        const o = i * 4;
        const dr = d[o]!, dg = d[o + 1]!, db = d[o + 2]!, da = d[o + 3]!;
        let r: number, g: number, b: number, a: number;
        switch (op) {
          case 'source-atop': r = s.r * da + dr * (1 - s.a); g = s.g * da + dg * (1 - s.a); b = s.b * da + db * (1 - s.a); a = da; break;
          case 'destination-in': r = dr * s.a; g = dg * s.a; b = db * s.a; a = da * s.a; break;
          case 'destination-out': r = dr * (1 - s.a); g = dg * (1 - s.a); b = db * (1 - s.a); a = da * (1 - s.a); break;
          case 'destination-over': r = dr + s.r * (1 - da); g = dg + s.g * (1 - da); b = db + s.b * (1 - da); a = da + s.a * (1 - da); break;
          case 'source-in': r = s.r * da; g = s.g * da; b = s.b * da; a = s.a * da; break;
          case 'copy': r = s.r; g = s.g; b = s.b; a = s.a; break;
          case 'source-over': r = s.r + dr * (1 - s.a); g = s.g + dg * (1 - s.a); b = s.b + db * (1 - s.a); a = s.a + da * (1 - s.a); break;
          default: {
            const un = (c: number, al: number) => (al > 0 ? c / al : 0);
            const mix = (cs: number, cb: number) => cs * (1 - da) + cb * (1 - s.a) + s.a * da * blendChannel(op, un(cb, da), un(cs, s.a));
            r = mix(s.r, dr); g = mix(s.g, dg); b = mix(s.b, db); a = s.a + da - s.a * da;
          }
        }
        d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a;
      }
    }
  }

  private fillPolys(polys: Pt[][], style: unknown, evenOdd = false) {
    const paint = this.paintOf(style);
    if (!paint) return;
    const cov = this.cover(polys, evenOdd);
    this.composite(cov, () => paint);
  }

  fill(rule?: unknown) {
    this.log.push('fill');
    this.fillPolys(this.paths, this.st.fill, rule === 'evenodd');
  }
  private strokePolys(): Pt[][] {
    const out: Pt[][] = [];
    // Stroke width in device units (uniform scale assumed).
    const w = this.st.lineWidth * Math.hypot(this.st.m[0], this.st.m[1]) / 2;
    for (const p of this.paths) {
      for (let i = 0; i + 1 < p.length; i++) {
        const [ax, ay] = p[i]!, [bx, by] = p[i + 1]!;
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const nx = (-(by - ay) / len) * w, ny = ((bx - ax) / len) * w;
        const ex = ((bx - ax) / len) * w * 0.5, ey = ((by - ay) / len) * w * 0.5;
        out.push([[ax + nx - ex, ay + ny - ey], [bx + nx + ex, by + ny + ey], [bx - nx + ex, by - ny + ey], [ax - nx - ex, ay - ny - ey]]);
      }
      if (p.length > 2) {
        const [ax, ay] = p[p.length - 1]!, [bx, by] = p[0]!;
        const len = Math.hypot(bx - ax, by - ay);
        if (len > 0) { const nx = (-(by - ay) / len) * w, ny = ((bx - ax) / len) * w; out.push([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]); }
      }
    }
    return out;
  }
  stroke() {
    this.log.push('stroke');
    const paint = this.paintOf(this.st.stroke);
    if (!paint) return;
    const [on, off] = this.st.dash;
    const k = on !== undefined && off !== undefined && on + off > 0 ? on / (on + off) : 1;
    const cov = this.cover(this.strokePolys());
    this.composite(cov, () => ({ r: paint.r * k, g: paint.g * k, b: paint.b * k, a: paint.a * k }));
  }
  clip(rule?: unknown) {
    const cov = this.cover(this.paths, rule === 'evenodd');
    const prev = this.st.clip;
    if (!prev) { this.st.clip = cov; return; }
    const x0 = Math.max(cov.x0, prev.x0), y0 = Math.max(cov.y0, prev.y0), x1 = Math.min(cov.x1, prev.x1), y1 = Math.min(cov.y1, prev.y1);
    const w = Math.max(0, x1 - x0 + 1);
    const mask = new Uint8Array(w * Math.max(0, y1 - y0 + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (covered(cov, x, y) && covered(prev, x, y)) mask[(y - y0) * w + (x - x0)] = 1;
    this.st.clip = { mask, x0, y0, x1, y1 };
  }
  private rectPoly(x: number, y: number, w: number, h: number): Pt[] { return [this.pt(x, y), this.pt(x + w, y), this.pt(x + w, y + h), this.pt(x, y + h)]; }
  fillRect(x: number, y: number, w: number, h: number) { this.log.push('fillRect'); this.fillPolys([this.rectPoly(x, y, w, h)], this.st.fill); }
  strokeRect(x: number, y: number, w: number, h: number) { const keep = this.paths; this.paths = [this.rectPoly(x, y, w, h)]; this.stroke(); this.paths = keep; }
  clearRect(x: number, y: number, w: number, h: number) {
    const cov = this.cover([this.rectPoly(x, y, w, h)]);
    for (let yy = cov.y0; yy <= cov.y1; yy++) for (let xx = cov.x0; xx <= cov.x1; xx++) {
      const i = yy * this.width + xx;
      if (covered(cov, xx, yy) && (!this.st.clip || covered(this.st.clip, xx, yy))) this.data.fill(0, i * 4, i * 4 + 4);
    }
  }
  measureText(text: string) { return { width: text.length * this.fontSize() * 0.55 }; }
  private fontSize() { const m = /(\d+(?:\.\d+)?)px/.exec(this.st.font); return m ? Number(m[1]) : 10; }
  fillText(text: string, x: number, y: number) {
    this.log.push('fillText');
    const size = this.fontSize();
    const w = this.measureText(text).width;
    const left = this.st.textAlign === 'center' ? x - w / 2 : this.st.textAlign === 'right' || this.st.textAlign === 'end' ? x - w : x;
    const top = this.st.textBaseline === 'top' ? y : this.st.textBaseline === 'middle' ? y - size / 2 : y - size * 0.8;
    // Glyphs cover roughly half of their box.
    const p = this.paintOf(this.st.fill);
    if (!p) return;
    this.composite(this.cover([this.rectPoly(left, top, w, size)]), () => ({ r: p.r * 0.5, g: p.g * 0.5, b: p.b * 0.5, a: p.a * 0.5 }));
  }
  strokeText() { /* outline text is decoration only */ }
  setLineDashOffset() {}

  createLinearGradient() { return new MiniGradient(); }
  createRadialGradient() { return new MiniGradient(); }
  createConicGradient() { return new MiniGradient(); }
  createPattern(img: unknown) {
    const ctx = miniOf(img);
    if (!ctx || !ctx.width || !ctx.height) return null;
    const n = ctx.width * ctx.height;
    const s = { r: 0, g: 0, b: 0, a: 0 };
    for (let i = 0; i < n; i++) { s.r += ctx.data[i * 4]!; s.g += ctx.data[i * 4 + 1]!; s.b += ctx.data[i * 4 + 2]!; s.a += ctx.data[i * 4 + 3]!; }
    return new MiniPattern({ r: s.r / n, g: s.g / n, b: s.b / n, a: s.a / n });
  }
  createImageData(w: number, h: number) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  putImageData(img: { width: number; height: number; data: Uint8ClampedArray }, dx: number, dy: number) {
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      const tx = Math.floor((x + dx) * this.k), ty = Math.floor((y + dy) * this.k);
      if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) continue;
      const s = (y * img.width + x) * 4, o = (ty * this.width + tx) * 4;
      const a = img.data[s + 3]! / 255;
      this.data[o] = (img.data[s]! / 255) * a; this.data[o + 1] = (img.data[s + 1]! / 255) * a; this.data[o + 2] = (img.data[s + 2]! / 255) * a; this.data[o + 3] = a;
    }
  }
  getImageData(x: number, y: number, w: number, h: number) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const sx = Math.floor((x + xx) * this.k), sy = Math.floor((y + yy) * this.k);
      if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) continue;
      const s = (sy * this.width + sx) * 4, o = (yy * w + xx) * 4;
      const a = this.data[s + 3]!;
      out[o] = a > 0 ? (this.data[s]! / a) * 255 : 0; out[o + 1] = a > 0 ? (this.data[s + 1]! / a) * 255 : 0; out[o + 2] = a > 0 ? (this.data[s + 2]! / a) * 255 : 0; out[o + 3] = a * 255;
    }
    return { width: w, height: h, data: out };
  }

  drawImage(img: unknown, ...a: number[]) {
    this.log.push('drawImage');
    const src = miniOf(img);
    if (!src) return;
    const { w: iw, h: ih } = sizeOf(img as { width?: number; height?: number });
    const sk = src.k;
    let sx = 0, sy = 0, sw = iw, sh = ih, dx: number, dy: number, dw: number, dh: number;
    if (a.length >= 8) [sx, sy, sw, sh, dx, dy, dw, dh] = a as [number, number, number, number, number, number, number, number];
    else if (a.length >= 4) [dx, dy, dw, dh] = a as [number, number, number, number];
    else { [dx, dy] = a as [number, number]; dw = iw; dh = ih; }
    if (!sw || !sh || !dw || !dh) return;
    const inv = invert(this.st.m);
    const cov = this.cover([this.rectPoly(dx, dy, dw, dh)]);
    this.composite(cov, (x, y) => {
      const [ux, uy] = apply(inv, x + 0.5, y + 0.5);
      const px = Math.floor((sx + ((ux - dx) / dw) * sw) * sk), py = Math.floor((sy + ((uy - dy) / dh) * sh) * sk);
      if (px < 0 || py < 0 || px >= src.width || py >= src.height) return null;
      const o = (py * src.width + px) * 4;
      return { r: src.data[o]!, g: src.data[o + 1]!, b: src.data[o + 2]!, a: src.data[o + 3]! };
    });
  }

  // ----- test helpers -----
  /** Alpha (0..1) at a pixel. */
  alphaAt(x: number, y: number): number { return this.data[(Math.floor(y * this.k) * this.width + Math.floor(x * this.k)) * 4 + 3] ?? 0; }
  /** Unpremultiplied colour (0..255) at a pixel. */
  rgbAt(x: number, y: number): [number, number, number, number] {
    const o = (Math.floor(y * this.k) * this.width + Math.floor(x * this.k)) * 4;
    const a = this.data[o + 3]!;
    return a > 0 ? [(this.data[o]! / a) * 255, (this.data[o + 1]! / a) * 255, (this.data[o + 2]! / a) * 255, a] : [0, 0, 0, 0];
  }
}

/** The mini context behind a canvas element (or a MiniContext's canvas). */
export function miniOf(img: unknown): MiniContext | null {
  if (!img || typeof img !== 'object') return null;
  const c = contexts.get(img);
  if (c) { c.sync(); return c; }
  return null;
}

/** Makes `getContext('2d')` on every canvas element return a MiniContext; `toDataURL` returns a stub PNG URL. */
export function installMiniCanvas(resolution = 1) {
  K = resolution;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null;
    let c = contexts.get(this);
    if (!c) { c = new MiniContext(this); contexts.set(this, c); }
    c.sync();
    return c as never;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) {
    return `data:image/png;base64,mini${this.width}x${this.height}`;
  });
}
