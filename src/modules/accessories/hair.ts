import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { DEFAULT_HAIR_SHAPE, type AccessoryPart, type HairColor, type HairPartKind, type HairShape } from '../core/schema';
import { ATTACHMENTS } from './attachments';

/**
 * Procedural hair: our own original low-poly shapes, built to sit on AvatarForge's blocky head when the part is at
 * HairAttachment (the top centre of the head). Head-relative space: the head is a 1.2-stud cube from y = -1.2 to 0.
 *
 * Every piece is a closed solid (a shell with an inner surface and rims, a capped tube, or a closed blob), smooth
 * shaded, with a `hairTone` attribute: [t, highlight], t = 0 at the roots and 1 at the tips. Colours are applied
 * from the design's HairColor (two-tone gradient and highlight streaks) when the geometry is shown or exported.
 *
 * Triangle counts are adaptive: segment counts shrink as the strand count grows, so each style stays under
 * STYLE_BUDGET at max sliders (tested), well below Roblox's 4,000 for the whole accessory. Every vertex is kept
 * inside the verified Classic hair box (docs/ROBLOX_REFERENCES.md).
 */

export const HAIR_TONE = 'hairTone';
/** Triangles one style module may use at most (a scalp base adds up to ~700). */
export const STYLE_BUDGET = 2600;

// ---------- head model ----------

/** Head centre relative to HairAttachment (top centre of the head). */
const C = new Vector3(0, -0.6, 0);
/**
 * The scalp is a rounded box (superellipsoid, exponent 10) that hugs the blocky head: at SCALP_R it clears the head's
 * corners (0.6 studs from the centre on each axis: 0.896 × 0.68 ≈ 0.609) and sits only 0.08 off its faces, so caps and
 * locks rest on the head instead of floating around it.
 */
const EXP = 10;
export const SCALP_R = 0.68;
/** Inner surface of shells (inside the head, hidden). */
const INNER_R = 0.56;
/** Outer surface of a default scalp base: style locks start here so they grow out of the cap. */
const CAP_R = SCALP_R + 0.06;
const HALF = Math.PI / 2;
const BOX = ATTACHMENTS.HairAttachment.box;
const MARGIN = 0.03;

const dir = (theta: number, phi: number) => new Vector3(Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta));
function onScalp(d: Vector3, r: number): Vector3 {
  const s = (Math.abs(d.x) ** EXP + Math.abs(d.y) ** EXP + Math.abs(d.z) ** EXP) ** (-1 / EXP);
  return C.clone().addScaledVector(d, s * r);
}
/** Share of the way round to the back: 0 at the face, 1 at the back of the head. */
const back = (theta: number) => (1 - Math.cos(theta)) / 2;
/** Natural hairline (polar angle from the top): high at the forehead, lower at the sides, lowest at the nape. */
const hairline = (theta: number) => 0.95 + 1.1 * back(theta);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Point at (θ, h): for h ≤ π/2 it lies on the scalp at polar angle h; beyond that the hair falls straight down
 * from the side of the head by (h − π/2) studs, splaying outward by `splay` per stud.
 */
function fall(theta: number, h: number, r: number, splay = 0): Vector3 {
  if (h <= HALF) return onScalp(dir(theta, h), r);
  const p = onScalp(dir(theta, HALF), r);
  const drop = h - HALF;
  p.y -= drop;
  p.x += Math.sin(theta) * splay * drop;
  p.z += Math.cos(theta) * splay * drop;
  return p;
}

/** Hair that reaches the shoulders goes in front of them (front locks) or behind them, not through the body. */
function drape(p: Vector3, front: boolean) {
  const w = smooth(-0.8, -1.25, p.y);
  if (w <= 0 || Math.abs(p.x) > 1.55) return;
  const target = front ? Math.max(p.z, 0.64) : Math.min(p.z, -0.64);
  p.z += (target - p.z) * w;
}

// ---------- mesh building ----------

class Solid {
  private pos: number[] = [];
  private tone: number[] = [];
  private idx: number[] = [];
  private n = 0;

  /** A vertex at roots → tips `t`, streak flag `h` and across-the-clump `shade` (0 underneath … 1 on top). */
  v(p: Vector3, t: number, h: number, shade = 0.6): number {
    this.pos.push(p.x, p.y, p.z);
    this.tone.push(clamp(t, 0, 1), clamp(shade, 0, 1), h);
    return this.n++;
  }

  tri(a: number, b: number, c: number) {
    if (a === b || b === c || a === c) return;
    const P = this.pos;
    const ux = P[b * 3]! - P[a * 3]!;
    const uy = P[b * 3 + 1]! - P[a * 3 + 1]!;
    const uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const vx = P[c * 3]! - P[a * 3]!;
    const vy = P[c * 3 + 1]! - P[a * 3 + 1]!;
    const vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-14) return; // collapsed (e.g. at a pole): adds nothing to the surface
    this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  geometry(): BufferGeometry {
    const P = this.pos;
    // Keep every vertex inside the Roblox hair box (by construction the shapes already fit; this is the guarantee).
    for (let i = 0; i < P.length; i += 3) {
      P[i] = clamp(P[i]!, BOX.x[0] + MARGIN, BOX.x[1] - MARGIN);
      P[i + 1] = clamp(P[i + 1]!, BOX.y[0] + MARGIN, BOX.y[1] - MARGIN);
      P[i + 2] = clamp(P[i + 2]!, BOX.z[0] + MARGIN, BOX.z[1] - MARGIN);
    }
    // Faces point outward: flip the winding if the signed volume is negative.
    let vol = 0;
    const I = this.idx;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]! * 3;
      const b = I[i + 1]! * 3;
      const c = I[i + 2]! * 3;
      vol += P[a]! * (P[b + 1]! * P[c + 2]! - P[b + 2]! * P[c + 1]!) - P[a + 1]! * (P[b]! * P[c + 2]! - P[b + 2]! * P[c]!) + P[a + 2]! * (P[b]! * P[c + 1]! - P[b + 1]! * P[c]!);
    }
    if (vol < 0) {
      for (let i = 0; i < I.length; i += 3) {
        const t = I[i + 1]!;
        I[i + 1] = I[i + 2]!;
        I[i + 2] = t;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(P, 3));
    g.setAttribute(HAIR_TONE, new Float32BufferAttribute(this.tone, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  }
}

type Tone = (i: number, j: number) => [number, number];
const ridge = (i: number) => (i % 2 === 0 ? 0.9 : 0.5);

/**
 * Closed slab between an outer and an inner grid (i across, j along), with rims on the open borders. The outer
 * surface shares vertices (smooth); rims get their own (a crisp edge). `wrap` joins column nu back to column 0.
 */
function slab(nu: number, nv: number, wrap: boolean, outer: (i: number, j: number) => Vector3, inner: (i: number, j: number) => Vector3, tone: Tone): BufferGeometry {
  const s = new Solid();
  const cols = wrap ? nu : nu + 1;
  const O: number[][] = [];
  const In: number[][] = [];
  const op: Vector3[][] = [];
  const ip: Vector3[][] = [];
  for (let i = 0; i < cols; i++) {
    O.push([]);
    In.push([]);
    op.push([]);
    ip.push([]);
    for (let j = 0; j <= nv; j++) {
      const [t, h] = tone(i, j);
      const a = outer(i, j);
      const b = inner(i, j);
      op[i]!.push(a);
      ip[i]!.push(b);
      // Alternate columns shade lighter/darker: soft strand ridges painted into the texture.
      O[i]!.push(s.v(a, t, h, ridge(i)));
      In[i]!.push(s.v(b, t, h, 0.15));
    }
  }
  const col = (i: number) => (wrap ? i % nu : i);
  for (let i = 0; i < nu; i++) {
    const A = O[col(i)]!;
    const B = O[col(i + 1)]!;
    const Ai = In[col(i)]!;
    const Bi = In[col(i + 1)]!;
    for (let j = 0; j < nv; j++) {
      s.quad(A[j]!, B[j]!, B[j + 1]!, A[j + 1]!);
      s.quad(Ai[j]!, Ai[j + 1]!, Bi[j + 1]!, Bi[j]!);
    }
  }
  const rv = (p: Vector3, i: number, j: number) => {
    const [t, h] = tone(i, j);
    return s.v(p, t, h, 0.35);
  };
  // Rims along j = 0 and j = nv.
  for (let i = 0; i < nu; i++) {
    const a = col(i);
    const b = col(i + 1);
    for (const j of [0, nv]) {
      const oa = rv(op[a]![j]!, a, j);
      const ob = rv(op[b]![j]!, b, j);
      const ia = rv(ip[a]![j]!, a, j);
      const ib = rv(ip[b]![j]!, b, j);
      if (j === 0) s.quad(ob, oa, ia, ib);
      else s.quad(oa, ob, ib, ia);
    }
  }
  // Rims along i = 0 and i = nu (open slabs only).
  if (!wrap) {
    for (let j = 0; j < nv; j++) {
      for (const i of [0, nu]) {
        const o0 = rv(op[i]![j]!, i, j);
        const o1 = rv(op[i]![j + 1]!, i, j + 1);
        const i0 = rv(ip[i]![j]!, i, j);
        const i1 = rv(ip[i]![j + 1]!, i, j + 1);
        if (i === 0) s.quad(o0, o1, i1, i0);
        else s.quad(o1, o0, i0, i1);
      }
    }
  }
  return s.geometry();
}

/** Closed blob from pole to pole (buns): `point(i, j)` for i around (wrapped), j from top (0) to bottom (nv). */
function blob(nu: number, nv: number, point: (i: number, j: number) => Vector3, tone: Tone): BufferGeometry {
  const s = new Solid();
  const V: number[][] = [];
  for (let i = 0; i < nu; i++) {
    V.push([]);
    for (let j = 0; j <= nv; j++) {
      const [t, h] = tone(i, j);
      V[i]!.push(s.v(point(i, j), t, h, ridge(i)));
    }
  }
  for (let i = 0; i < nu; i++) {
    const A = V[i]!;
    const B = V[(i + 1) % nu]!;
    for (let j = 0; j < nv; j++) s.quad(A[j]!, B[j]!, B[j + 1]!, A[j + 1]!);
  }
  return s.geometry();
}

interface TubeOpts {
  /** Points around the cross-section. */
  ring: number;
  /** Half-width across (along the binormal) and half-depth (along the normal) at s = 0..1. */
  width: (s: number) => number;
  depth: (s: number) => number;
  /** Direction the thin side should face (e.g. away from the head). Without it the frame is transported. */
  hint?: (p: Vector3) => Vector3;
  tone: (s: number) => number;
  highlight: number;
  /** Strand ridges on the surface. */
  ridges?: number;
  ridgeAmp?: number;
  /** Custom cross-section: [across (× width), out (× depth), shade] per point, instead of an ellipse. */
  section?: [number, number, number][];
  /** The tip cap's centre sits this far past the path's end: a soft point instead of a flat end. */
  tipLength?: number;
}

/** Tapered tube along `path` with both ends capped (a closed lock, spike, tail or braid strand). */
function tube(path: Vector3[], o: TubeOpts): BufferGeometry {
  const s = new Solid();
  const m = path.length - 1;
  const rings: number[][] = [];
  let prevN: Vector3 | null = null;
  for (let j = 0; j <= m; j++) {
    const p = path[j]!;
    const T = path[Math.min(m, j + 1)]!.clone().sub(path[Math.max(0, j - 1)]!).normalize();
    let N: Vector3 | null = null;
    if (o.hint) {
      const h = o.hint(p);
      N = h.clone().addScaledVector(T, -h.dot(T));
      if (N.lengthSq() < 0.04) N = null;
    }
    if (!N && prevN) N = prevN.clone().addScaledVector(T, -prevN.dot(T));
    if (!N || N.lengthSq() < 1e-6) {
      const any = Math.abs(T.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
      N = any.addScaledVector(T, -any.dot(T));
    }
    N.normalize();
    prevN = N;
    const B = new Vector3().crossVectors(T, N);
    const sj = j / m;
    const w = o.width(sj);
    const d = o.depth(sj);
    const t = o.tone(sj);
    const ring: number[] = [];
    if (o.section) {
      for (const [across, out, shade] of o.section) ring.push(s.v(p.clone().addScaledVector(N, out * d).addScaledVector(B, across * w), t, o.highlight, shade));
    } else {
      for (let k = 0; k < o.ring; k++) {
        const a = (k / o.ring) * Math.PI * 2;
        const rm = 1 + (o.ridges ? (o.ridgeAmp ?? 0.1) * Math.cos(a * o.ridges) : 0);
        ring.push(s.v(p.clone().addScaledVector(N, Math.cos(a) * d * rm).addScaledVector(B, Math.sin(a) * w * rm), t, o.highlight, 0.5 + 0.5 * Math.cos(a)));
      }
    }
    rings.push(ring);
  }
  const R = rings[0]!.length;
  for (let j = 0; j < m; j++) {
    const A = rings[j]!;
    const B = rings[j + 1]!;
    for (let k = 0; k < R; k++) s.quad(A[k]!, A[(k + 1) % R]!, B[(k + 1) % R]!, B[k]!);
  }
  const end = path[m]!.clone();
  if (o.tipLength) end.addScaledVector(path[m]!.clone().sub(path[m - 1]!).normalize(), o.tipLength);
  const c0 = s.v(path[0]!, o.tone(0), o.highlight, 0.5);
  const c1 = s.v(end, o.tone(1), o.highlight, 0.6);
  const first = rings[0]!;
  const last = rings[m]!;
  for (let k = 0; k < R; k++) {
    s.tri(c0, first[(k + 1) % R]!, first[k]!);
    s.tri(c1, last[k]!, last[(k + 1) % R]!);
  }
  return s.geometry();
}

/** Segments along each of `count` tubes so they fit `budget` triangles together. */
const segmentsFor = (budget: number, count: number, ring: number, max = 14) => clamp(Math.floor(budget / Math.max(1, count) / (2 * ring)) - 1, 2, max);

/** Outward, horizontal direction at a point (for flat locks: their thin side faces away from the head). */
const radial = (p: Vector3) => {
  const v = new Vector3(p.x - C.x, 0, p.z - C.z);
  return v.lengthSq() < 1e-6 ? new Vector3(0, 0, 1) : v.normalize();
};
const outward = (p: Vector3) => p.clone().sub(C).normalize();

interface LockPath {
  theta0: number;
  theta1: number;
  h0: number;
  h1: number;
  r0: number;
  r1: number;
  splay?: number;
  /** Wave amplitude (studs) and number of waves. */
  wave?: number;
  waves?: number;
  /** Ease of θ: >1 moves sideways late, <1 early. */
  thetaEase?: number;
  front?: boolean;
}

/** A path over the scalp (and down past it), sampled evenly by length. */
function lockPath(o: LockPath, segments: number): Vector3[] {
  const arcR = 0.75;
  const up = Math.max(0, Math.min(o.h1, HALF) - o.h0) * arcR;
  const down = Math.max(0, o.h1 - Math.max(o.h0, HALF));
  const total = Math.max(1e-6, up + down);
  const pts: Vector3[] = [];
  for (let j = 0; j <= segments; j++) {
    const f = j / segments;
    const u = f * total;
    const h = u <= up ? o.h0 + u / arcR : Math.max(o.h0, HALF) + (u - up);
    const th = lerp(o.theta0, o.theta1, f ** (o.thetaEase ?? 1));
    const p = fall(th, h, lerp(o.r0, o.r1, f), o.splay ?? 0);
    if (o.wave) {
      const env = smooth(0, 0.3, f);
      const side = new Vector3(Math.cos(th), 0, -Math.sin(th));
      const ph = Math.PI * 2 * (o.waves ?? 2) * f;
      p.addScaledVector(side, Math.sin(ph) * o.wave * env).addScaledVector(radial(p), Math.cos(ph) * o.wave * 0.5 * env);
    }
    drape(p, o.front ?? Math.cos(o.theta0) > 0.3);
    pts.push(p);
  }
  return pts;
}

function slerpDir(a: Vector3, b: Vector3, t: number): Vector3 {
  const an = a.clone().normalize();
  const bn = b.clone().normalize();
  const w = Math.acos(clamp(an.dot(bn), -1, 1));
  if (w < 1e-4) return an;
  const s = Math.sin(w);
  return an.multiplyScalar(Math.sin((1 - t) * w) / s).addScaledVector(bn, Math.sin(t * w) / s);
}

/** A path along the scalp from direction `a` to direction `b` (great arc), then straight down by `drop`. */
function arcPath(a: Vector3, b: Vector3, r: (f: number) => number, drop: number, segments: number, front: boolean): Vector3[] {
  const arcLen = Math.acos(clamp(a.clone().normalize().dot(b.clone().normalize()), -1, 1)) * 0.75;
  const total = Math.max(1e-6, arcLen + drop);
  const end = onScalp(b.clone().normalize(), r(arcLen / total));
  const pts: Vector3[] = [];
  for (let j = 0; j <= segments; j++) {
    const f = j / segments;
    const u = f * total;
    const p = u <= arcLen ? onScalp(slerpDir(a, b, arcLen > 0 ? u / arcLen : 0), r(f)) : end.clone().add(new Vector3(0, -(u - arcLen), 0));
    drape(p, front);
    pts.push(p);
  }
  return pts;
}

function bezier(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, segments: number): Vector3[] {
  const out: Vector3[] = [];
  for (let j = 0; j <= segments; j++) {
    const t = j / segments;
    const u = 1 - t;
    out.push(
      p0
        .clone()
        .multiplyScalar(u * u * u)
        .addScaledVector(p1, 3 * u * u * t)
        .addScaledVector(p2, 3 * u * t * t)
        .addScaledVector(p3, t * t * t),
    );
  }
  return out;
}

const hl = (k: number) => (k % 3 === 1 ? 1 : 0);
const stripe = (i: number) => ((i + 2) % 5 === 0 ? 1 : 0);

/**
 * Lens-shaped cross-section of a hair clump: a raised ridge on top (facing away from the head), thin side edges and a
 * flatter underside. The third value is the shade painted across the clump (the top ridge gets the light band).
 */
const LENS: [number, number, number][] = [
  [0, 1, 1],
  [0.7, 0.5, 0.8],
  [1, -0.05, 0.45],
  [0, -0.6, 0.05],
  [-1, -0.05, 0.45],
  [-0.7, 0.5, 0.8],
];

/**
 * A hair clump: a thick, lofted lock with a lens cross-section, slightly narrower at the root, swelling, then
 * tapering smoothly to a soft point (or, with `taper` ≥ 0.9, cut blunt as in a hime cut). `width` is the half-width.
 */
function flatLock(path: Vector3[], width: number, depth: number, k: number, taper = 0.18, _ring = 6, t0 = 0): BufferGeometry {
  const blunt = taper >= 0.9;
  return tube(path, {
    ring: LENS.length,
    section: LENS,
    width: (s) => width * (0.8 + 0.2 * smooth(0, 0.2, s)) * (blunt ? 1 : Math.max(0.05, (1 - s * s) ** 0.65)),
    depth: (s) => depth * (blunt ? 1 : Math.max(0.15, (1 - s ** 2.4) ** 0.5)),
    hint: radial,
    tone: (s) => lerp(t0, 1, s),
    highlight: hl(k),
    ...(blunt ? {} : { tipLength: width * 0.3 }),
  });
}

/** Round tube with a hair tie at its start (ponytails, twin tails). */
function tail(path: Vector3[], radius: number, curlTip: number, k: number, segments: number): BufferGeometry[] {
  const geo = tube(path, {
    ring: 12,
    width: (s) => radius * (0.85 + 0.5 * Math.sin(Math.PI * Math.min(1, s * 1.5)) * (1 - 0.3 * s)) * lerp(1, 0.12, smooth(0.55, 1, s)),
    depth: (s) => radius * (0.85 + 0.45 * Math.sin(Math.PI * Math.min(1, s * 1.5))) * lerp(1, 0.12 + curlTip * 0.1, smooth(0.55, 1, s)),
    tone: (s) => s,
    highlight: hl(k),
    ridges: 6,
    ridgeAmp: 0.1,
  });
  const a = path[0]!;
  const dirT = path[Math.min(2, segments)]!.clone().sub(a).normalize();
  const tie = tube([a.clone().addScaledVector(dirT, -0.03), a.clone().addScaledVector(dirT, 0.04), a.clone().addScaledVector(dirT, 0.11)], {
    ring: 12,
    width: () => radius * 0.95 + 0.03,
    depth: () => radius * 0.95 + 0.03,
    tone: () => 0,
    highlight: 0,
  });
  return [geo, tie];
}

/** Lumpy round bun. */
function bun(centre: Vector3, R: number, curl: number, nu = 16, nv = 10): BufferGeometry {
  const amp = 0.05 + curl * 0.1;
  return blob(
    nu,
    nv,
    (i, j) => {
      const th = (i / nu) * Math.PI * 2;
      const ph = (j / nv) * Math.PI;
      const d = dir(th, ph);
      const swirl = 1 + amp * Math.sin(5 * th + 4 * ph) * Math.sin(ph);
      return centre.clone().addScaledVector(d, R * swirl);
    },
    (i, j) => [0.15 + 0.5 * (j / nv), stripe(i)],
  );
}

/** Three-strand braid hanging along `centre(s)`; `lateral` and `out` span the plane it weaves in. */
function braid(centre: (s: number) => Vector3, lateral: Vector3, out: Vector3, h: HairShape, crossings: number, budget: number): BufferGeometry[] {
  const ring = 6;
  const seg = clamp(Math.floor(budget / 3 / (2 * ring)) - 1, 8, 48);
  const w = 0.07 + h.volume * 0.04;
  const r = 0.07 + h.volume * 0.04;
  const omega = crossings * Math.PI;
  const pieces: BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const path: Vector3[] = [];
    for (let j = 0; j <= seg; j++) {
      const s = j / seg;
      const ph = omega * s + (k * Math.PI * 2) / 3;
      const taper = 1 - 0.35 * s;
      path.push(
        centre(s)
          .addScaledVector(lateral, Math.sin(ph) * w * taper)
          .addScaledVector(out, Math.sin(2 * ph) * w * 0.55 * taper),
      );
    }
    pieces.push(
      tube(path, {
        ring,
        width: (s) => r * (1 - 0.3 * s),
        depth: (s) => r * 0.85 * (1 - 0.3 * s),
        tone: (s) => s * 0.9,
        highlight: hl(k),
      }),
    );
  }
  // Tie and a short tuft at the end.
  const end = centre(1);
  const below = centre(1).add(new Vector3(0, -(0.16 + h.length * 0.12), 0));
  pieces.push(
    tube([end.clone().add(new Vector3(0, 0.04, 0)), end.clone().add(new Vector3(0, -0.04, 0))], { ring: 10, width: () => r * 1.25, depth: () => r * 1.25, tone: () => 0.9, highlight: 0 }),
  );
  pieces.push(flatLock(bezier(end, end.clone().add(new Vector3(0, -0.05, 0)), below.clone().add(new Vector3(0, 0.05, 0)), below, 5), r * 1.4, r * 0.9, 0, 0.25, 6, 0.9));
  return pieces;
}

/** The scalp base under every style. */
function scalpShell(rOuter: number, length: number, lift: number, nu = 20, nv = 7): BufferGeometry {
  const edge = SCALP_R + 0.01;
  const pm = (th: number) => hairline(th) + length * back(th);
  return slab(
    nu,
    nv,
    true,
    (i, j) => {
      const th = (i / nu) * Math.PI * 2;
      const v = j / nv;
      const r = lerp(rOuter + lift * (1 - v) ** 2, edge, smooth(0.7, 1, v));
      return onScalp(dir(th, pm(th) * v), r);
    },
    (i, j) => {
      const th = (i / nu) * Math.PI * 2;
      return onScalp(dir(th, pm(th) * (j / nv)), INNER_R);
    },
    (i, j) => [0.25 * (j / nv), stripe(i)],
  );
}

/** Thin all-over base used under undercuts, mohawks and side shaves. */
const shortBase = (h: HairShape) => scalpShell(SCALP_R + 0.03 + h.volume * 0.02, 0.15, 0);
/** Where a style's locks run over the scalp: just on the cap's surface (a little more with volume). */
const baseR = (h: HairShape) => CAP_R + 0.02 + h.volume * 0.06;
/** Small, deterministic variation per lock (no random outliers). */
const jitter = (k: number, salt = 0) => {
  const x = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x) - 0.5;
};

// ---------- the styles ----------

type HairGen = (h: HairShape, count: number) => BufferGeometry[];

/** Rows of hanging clumps, outermost first: crown, mid and under-layer, overlapping like roof tiles. */
const ROWS = [
  { h0: 0.1, lift: 0.06, len: 0.92 },
  { h0: 0.55, lift: 0.03, len: 0.97 },
  { h0: 1.0, lift: 0, len: 1 },
];

function hangingLocks(h: HairShape, n: number, o: { spread: number; drop: number; wave: number; waves: number; splay: number; budget?: number }): BufferGeometry[] {
  const seg = segmentsFor(o.budget ?? STYLE_BUDGET, n, LENS.length, 12);
  const rows = n >= 10 ? ROWS : [ROWS[0]!, ROWS[2]!];
  const shares = rows.length === 3 ? [0.38, 0.34, 0.28] : [0.55, 0.45];
  const counts = shares.map((x) => Math.max(2, Math.round(n * x)));
  counts[0] = Math.max(2, n - counts.slice(1).reduce((a, b) => a + b, 0));
  const depth = 0.07 + h.volume * 0.04;
  const pieces: BufferGeometry[] = [];
  let idx = 0;
  rows.forEach((row, r) => {
    const m = counts[r]!;
    // Overlapping clumps: each is about 1.4× as wide as its share of the arc, so no gaps open up.
    const width = clamp(((2 * o.spread * 0.75) / m) * 0.7 + h.volume * 0.03, 0.1, 0.42);
    for (let k = 0; k < m; k++) {
      // Every other row sits half a step over, so its clumps cover the seams of the row above.
      const f = r % 2 ? (k + 0.5) / m : m === 1 ? 0.5 : k / (m - 1);
      const th = Math.PI + (f - 0.5) * 2 * o.spread + h.part * 0.15;
      const len = o.drop * row.len * (1 + 0.05 * jitter(idx));
      const r0 = baseR(h) + row.lift;
      // Below the ears the hair settles in against the head instead of hanging off it.
      const r1 = SCALP_R + 0.04 + depth * 0.6 + row.lift * 0.5 + h.volume * 0.04;
      const path = lockPath({ theta0: th, theta1: th, h0: row.h0, h1: HALF + len, r0, r1, splay: o.splay, wave: o.wave, waves: o.waves }, seg);
      pieces.push(flatLock(path, width, depth, idx++, 0.3));
    }
  });
  return pieces;
}

// ---------- locs ----------

/** Rows of locs (polar angle of the roots from the crown), crown row first; each row lies on top of the one below. */
const LOC_ROWS = [0.32, 0.78, 1.22];
/** Locs sweep aside from the face: none hangs closer to the front centre than this (radians). */
const LOC_FACE_GAP = 1.0;
/** Rounded tip: rings at these fractions of the radius past the end of the loc's body, then the cap's centre. */
const LOC_TIP = [0.55, 0.88];
const LOC_TRIANGLES = 2450;

/** Radius of each loc (studs): the same along the whole loc; volume makes them thicker. */
export const locRadius = (h: HairShape) => 0.042 + h.volume * 0.03;
/** Sides of each loc's round cross-section (6–8: fewer when there are many locs). */
export const locSides = (n: number) => (n <= 14 ? 8 : n <= 20 ? 7 : 6);

interface LocStrand {
  /** Centre line of the body (excluding the rounded tip). */
  path: Vector3[];
  radius: number;
  /** Whether this loc gets a wrap (a band painted in the highlight colour). */
  wrap: boolean;
  k: number;
}

/** Spreads `n` locs over the rows in proportion to how much room each row has (rows near the face are shorter). */
function locLayout(n: number): { h0: number; thetas: number[] }[] {
  const rows = LOC_ROWS.map((h0) => {
    // The row runs where the hairline is below it (roots never sit on the forehead).
    const b = (h0 + 0.12 - 0.95) / 1.1;
    const thMin = b <= 0 ? 0 : Math.acos(clamp(1 - 2 * b, -1, 1));
    return { h0, thMin, room: Math.sin(h0) * (1 - thMin / Math.PI) };
  });
  const sum = rows.reduce((t, r) => t + r.room, 0);
  const counts = rows.map((r) => Math.max(2, Math.round((n * r.room) / sum)));
  counts[0] = Math.max(2, counts[0]! + n - counts.reduce((t, c) => t + c, 0));
  return rows.map((r, i) => {
    const m = counts[i]!;
    const thetas: number[] = [];
    for (let k = 0; k < m; k++) {
      if (r.thMin === 0) {
        // Full circle, mirror-symmetric about the face/back line, never exactly at the front centre.
        thetas.push(Math.PI + (2 * Math.PI * (m % 2 ? k : k + 0.5)) / m);
      } else thetas.push(r.thMin + ((k + 0.5) / m) * (2 * Math.PI - 2 * r.thMin));
    }
    return { h0: r.h0, thetas };
  });
}

/** Centre lines of the locs: rooted in even rows on the scalp cap, lying over the head, then hanging with gravity. */
export function locStrands(h: HairShape, n: number): LocStrand[] {
  const rad = locRadius(h);
  const sides = locSides(n);
  const wraps = Math.max(0, h.tilt);
  const wrapped = (k: number) => wraps > 0 && (k * 0.618034) % 1 < wraps * 0.5;
  // Each wrap is a one-segment band (4 × sides triangles); the locs share what's left of the budget.
  let wrapTris = 0;
  for (let k = 0; k < n; k++) if (wrapped(k)) wrapTris += 4 * sides;
  const seg = clamp(Math.floor((LOC_TRIANGLES - wrapTris) / n / (2 * sides)) - 1 - LOC_TIP.length, 4, 16);
  const drop = 0.2 + h.length * 1.45;
  const out: LocStrand[] = [];
  let k = 0;
  const layout = locLayout(n);
  layout.forEach((row, ri) => {
    // Outer rows (nearer the crown) lie over the rows below them.
    const r = SCALP_R + 0.025 + rad * (1 + 0.8 * (layout.length - 1 - ri));
    // Roots sit in the cap, then the loc rises onto its row within the first few tenths of a stud.
    const rootScale = (SCALP_R + 0.01 + rad * 0.6) / r;
    for (const raw of row.thetas) {
      const th0 = Math.atan2(Math.sin(raw), Math.cos(raw));
      const side = Math.sign(th0) || 1;
      // Locs over the face sweep aside to a parting at the sides, keeping their order.
      const th1 = Math.abs(th0) < LOC_FACE_GAP ? side * (LOC_FACE_GAP + Math.abs(th0) * 0.45) : th0;
      // Small, controlled variation: a few per cent of length, a gentle sideways sway and a soft wave.
      const j = jitter(k, 3);
      const len = drop * (1 + 0.04 * jitter(k, 1)) * (1 + 0.12 * back(th1));
      const path = lockPath(
        { theta0: th0, theta1: th1, h0: row.h0, h1: HALF + len, r0: r, r1: r, splay: 0.06 + h.volume * 0.06, thetaEase: 0.55, wave: h.curl * 0.045, waves: 1.5 + 0.2 * j, front: Math.cos(th1) > 0.3 },
        seg,
      );
      // Gravity: below the head the loc eases back in a soft curve and sways a touch to one side.
      const sway = new Vector3(Math.cos(th1), 0, -Math.sin(th1)).multiplyScalar(0.05 * j);
      let walked = 0;
      path.forEach((p, i) => {
        if (i > 0) walked += p.distanceTo(path[i - 1]!);
        const lift = lerp(rootScale, 1, smooth(0, 0.3, walked));
        p.sub(C).multiplyScalar(lift).add(C);
        const below = smooth(-0.6, -0.6 - len, p.y);
        p.addScaledVector(sway, below * below);
        p.addScaledVector(radial(p), -0.05 * below * below);
      });
      out.push({ path, radius: rad * (1 + 0.04 * jitter(k, 2)), wrap: wrapped(k), k });
      k++;
    }
  });
  return out;
}

/**
 * Locs: uniformly thick round tubes with rounded tips, plus an optional wrap band (the "Wraps" slider) on some of them,
 * painted in the highlight colour; the locs themselves are never highlight streaks, so the wraps stand out.
 */
function locs(h: HairShape, n: number): BufferGeometry[] {
  const sides = locSides(n);
  const pieces: BufferGeometry[] = [];
  for (const strand of locStrands(h, n)) {
    const { path: body, radius: rad, k } = strand;
    const m0 = body.length - 1;
    const end = body[m0]!;
    const T = end.clone().sub(body[m0 - 1]!).normalize();
    const path = [...body, ...LOC_TIP.map((f) => end.clone().addScaledVector(T, rad * f))];
    const m = path.length - 1;
    // Constant radius along the body; the tip rings follow a quarter circle (a rounded end).
    const radii = path.map((_, i) => (i <= m0 ? rad : rad * Math.sqrt(Math.max(0, 1 - LOC_TIP[i - m0 - 1]! ** 2))));
    const at = (s: number) => radii[Math.round(s * m)]!;
    pieces.push(tube(path, { ring: sides, width: at, depth: at, tone: (s) => Math.min(1, (s * m) / m0), highlight: 0, tipLength: rad * (1 - LOC_TIP[LOC_TIP.length - 1]!) }));
    if (strand.wrap) {
      // A short band wrapped around the loc, a little proud of it, painted in the highlight colour.
      const at0 = Math.round(m0 * (0.45 + 0.15 * jitter(k, 5)));
      const c = body[at0]!;
      const d = body[Math.min(m0, at0 + 1)]!.clone().sub(body[Math.max(0, at0 - 1)]!).normalize();
      const w = rad * 1.16;
      pieces.push(tube([c.clone().addScaledVector(d, -rad * 0.9), c.clone().addScaledVector(d, rad * 0.9)], { ring: sides, width: () => w, depth: () => w, tone: () => 0.5, highlight: 1 }));
    }
  }
  return pieces;
}

export const HAIR_GENERATORS: Record<HairPartKind, HairGen> = {
  'hair-cap': (h) => [scalpShell(SCALP_R + 0.03 + h.volume * 0.1, h.length * 0.45, h.volume * 0.06)],
  'hair-buzz': (h) => [scalpShell(SCALP_R + 0.012 + h.volume * 0.03, h.length * 0.3, 0, 18, 6)],
  'hair-crop': (h, n) => {
    const pieces = [scalpShell(SCALP_R + 0.03 + h.volume * 0.04, 0.1 + h.length * 0.15, 0)];
    const seg = segmentsFor(1000, n, 5, 4);
    for (let k = 0; k < n; k++) {
      const phi = 0.12 + 0.9 * Math.sqrt((k + 0.5) / n);
      const th = k * 2.39996;
      const root = onScalp(dir(th, phi), SCALP_R + 0.02);
      const D = outward(root)
        .add(new Vector3(h.fringe * 0.5, 0.25, 0.35 + h.tilt * 0.45))
        .normalize();
      const L = 0.12 + h.length * 0.26;
      const path: Vector3[] = [];
      for (let j = 0; j <= seg; j++) {
        const s = j / seg;
        path.push(root.clone().addScaledVector(D, L * s).add(new Vector3(0, -0.3 * L * s * s * (1 + h.curl), 0)));
      }
      pieces.push(flatLock(path, 0.16 + h.volume * 0.08, 0.06 + h.volume * 0.03, k, 0.15, 5));
    }
    return pieces;
  },
  'hair-spikes': (h, n) => {
    const seg = segmentsFor(STYLE_BUDGET - 700, n, LENS.length, 6);
    const pieces: BufferGeometry[] = [];
    for (let k = 0; k < n; k++) {
      const phi = 0.2 + 1.05 * ((k + 0.5) / n) ** 0.8;
      const th = k * 2.39996 + h.part * 0.4;
      const root = onScalp(dir(th, phi), SCALP_R + 0.02);
      const front = Math.cos(th) > 0.55 && phi > 0.5;
      const D = front
        ? outward(root).multiplyScalar(0.45).add(new Vector3(h.fringe * 0.4, -1, 0.25)).normalize()
        : outward(root).add(new Vector3(0, 0.55 - phi * 0.35, 0)).normalize().applyAxisAngle(new Vector3(1, 0, 0), h.tilt * 0.45);
      const L = (0.3 + 0.48 * h.length) * (front ? 0.55 : 1);
      const path: Vector3[] = [];
      for (let j = 0; j <= seg; j++) {
        const s = j / seg;
        path.push(root.clone().addScaledVector(D, L * s).add(new Vector3(0, -0.35 * h.curl * L * s * s, 0)));
      }
      // A chunky lens-shaped spike: wide at the root, straight sides, a sharp tip.
      const w = 0.17 + h.volume * 0.09;
      pieces.push(
        tube(path, {
          ring: LENS.length,
          section: LENS,
          width: (s) => w * Math.max(0.04, 1 - s ** 1.15),
          depth: (s) => (0.08 + h.volume * 0.04) * Math.max(0.15, 1 - s * 0.85),
          hint: outward,
          tone: (s) => s,
          highlight: hl(k),
          tipLength: w * 0.15,
        }),
      );
    }
    return pieces;
  },
  'hair-side-fringe': (h, n) => {
    const seg = segmentsFor(1000, n, 6, 10);
    const r = baseR(h) + 0.02;
    const width = clamp(1.25 / n + 0.08 + h.volume * 0.05, 0.16, 0.42);
    const pieces: BufferGeometry[] = [];
    for (let k = 0; k < n; k++) {
      const f = n === 1 ? 0.5 : k / (n - 1);
      const th0 = (f - 0.5) * 1.4 + h.part * 0.35;
      const th1 = th0 * 1.2 + h.fringe * (0.55 + 0.25 * h.curl);
      const path = lockPath({ theta0: th0, theta1: th1, h0: 0.4, h1: 1.0 + h.length * 0.42 - Math.abs(f - 0.5) * 0.1, r0: r, r1: r + 0.03 + h.curl * 0.06, thetaEase: 1.4, front: true }, seg);
      pieces.push(flatLock(path, width, 0.06 + h.volume * 0.02, k, 0.2));
    }
    return pieces;
  },
  'hair-curtain': (h, n) => {
    const seg = segmentsFor(1300, n, 6, 12);
    const r = baseR(h) + 0.02;
    const per = [Math.ceil(n / 2), Math.floor(n / 2)];
    const pieces: BufferGeometry[] = [];
    let idx = 0;
    for (const [si, side] of [-1, 1].entries()) {
      const m = per[si]!;
      for (let k = 0; k < m; k++) {
        const th0 = h.part * 0.3 + side * 0.08 * (k + 1);
        const th1 = side * (0.95 + 0.25 * (k / Math.max(1, m)) + h.volume * 0.15);
        const path = lockPath({ theta0: th0, theta1: th1, h0: 0.35 + 0.05 * k, h1: 1.3 + h.length * 1.2, r0: r, r1: r + 0.04 + h.curl * 0.08, thetaEase: 0.55, front: true, splay: h.curl * 0.2 }, seg);
        pieces.push(flatLock(path, 0.2 + h.volume * 0.08, 0.06 + h.volume * 0.02, idx++, 0.25));
      }
    }
    return pieces;
  },
  'hair-undercut': (h, n) => {
    const pieces = [shortBase(h)];
    const seg = segmentsFor(1300, n, 6, 10);
    const width = clamp(1.9 / n + 0.1, 0.18, 0.5);
    for (let k = 0; k < n; k++) {
      const f = n === 1 ? 0.5 : k / (n - 1);
      const a = dir(Math.PI + (f - 0.5) * 2.2, 0.55);
      const b = dir((f - 0.5) * 1.3 + h.part * 0.45, 0.62 + h.length * 0.5);
      const lift = 0.1 + 0.16 * Math.max(0, h.tilt);
      const path = arcPath(a, b, (s) => SCALP_R + 0.08 + h.volume * 0.14 + lift * smooth(0.4, 1, s) - 0.05 * smooth(0.85, 1, s) * (1 - h.curl), 0, seg, true);
      pieces.push(flatLock(path, width, 0.1 + h.volume * 0.06, k, 0.35));
    }
    return pieces;
  },
  'hair-mohawk': (h, n) => {
    const pieces = [shortBase(h)];
    const seg = segmentsFor(STYLE_BUDGET - 700, n, 4, 6);
    for (let k = 0; k < n; k++) {
      const f = n === 1 ? 0.5 : k / (n - 1);
      const psi = 0.75 - f * 2.6;
      const d = new Vector3(0, Math.cos(psi), Math.sin(psi));
      const root = onScalp(d, SCALP_R + 0.02);
      const D = d.clone().add(new Vector3(0, 0.6, 0)).normalize().applyAxisAngle(new Vector3(1, 0, 0), -h.tilt * 0.5);
      const L = (0.25 + 0.6 * h.length) * (1 - 0.35 * Math.abs(f - 0.45));
      const path: Vector3[] = [];
      for (let j = 0; j <= seg; j++) {
        const s = j / seg;
        path.push(root.clone().addScaledVector(D, L * s).add(new Vector3(0, 0, -0.3 * h.curl * L * s * s)));
      }
      const w = 0.12 + 1.4 / n;
      pieces.push(tube(path, { ring: 4, width: (s) => w * lerp(1, 0.08, s), depth: (s) => (0.05 + h.volume * 0.06) * lerp(1, 0.3, s), hint: () => new Vector3(1, 0, 0), tone: (s) => s, highlight: hl(k) }));
    }
    return pieces;
  },
  'hair-side-shave': (h, n) => {
    const side = h.part < 0 ? -1 : 1;
    const seg = segmentsFor(1400, n, 6, 12);
    const width = clamp(1.8 / n + 0.12, 0.2, 0.5);
    const pieces: BufferGeometry[] = [];
    for (let k = 0; k < n; k++) {
      const f = n === 1 ? 0.5 : k / (n - 1);
      const z = 0.75 - 1.6 * f;
      const a = new Vector3(-side * 0.35, 0.9, z * 0.9);
      const b = new Vector3(side, -0.05, z * 0.8);
      const r0 = SCALP_R + 0.06 + h.volume * 0.12;
      const path = arcPath(a, b, (s) => r0 + 0.04 * Math.sin(Math.PI * s) + h.curl * 0.06 * s, h.length * 0.9, seg, z > 0.2);
      pieces.push(flatLock(path, width, 0.08 + h.volume * 0.03, k, 0.3));
    }
    return pieces;
  },
  'hair-wolf': (h, n) => {
    const nA = Math.ceil(n / 2);
    const nB = Math.max(1, n - nA);
    const seg = segmentsFor(1700, n, 6, 10);
    const r = baseR(h);
    const pieces: BufferGeometry[] = [];
    for (let k = 0; k < nA; k++) {
      const th = (k / nA) * Math.PI * 2 + 0.3 + h.part * 0.2;
      const front = Math.cos(th) > 0.45;
      const path = lockPath({ theta0: th, theta1: th + (front ? h.fringe * 0.35 : 0), h0: 0.12, h1: front ? 1.05 + h.length * 0.3 : 1.35 + h.length * 0.35, r0: r + 0.03, r1: r + 0.05 + h.curl * 0.08 }, seg);
      pieces.push(flatLock(path, clamp(2.8 / nA + 0.1, 0.2, 0.5), 0.07 + h.volume * 0.03, k, 0.2));
    }
    for (let k = 0; k < nB; k++) {
      const th = Math.PI + (nB === 1 ? 0 : (k / (nB - 1) - 0.5) * 3.4);
      const path = lockPath({ theta0: th, theta1: th, h0: 0.85, h1: HALF + 0.25 + h.length * 0.85, r0: r, r1: r, splay: 0.12 + h.curl * 0.22 }, seg);
      pieces.push(flatLock(path, clamp(2.6 / nB + 0.12, 0.2, 0.5), 0.06 + h.volume * 0.03, k + nA, 0.2));
    }
    return pieces;
  },
  'hair-wavy': (h, n) => hangingLocks(h, n, { spread: 2.3, drop: 0.3 + h.length * 1.1, wave: 0.03 + h.curl * 0.07, waves: 2, splay: h.volume * 0.15, budget: 1700 }),
  'hair-long': (h, n) => hangingLocks(h, n, { spread: 2.2, drop: 0.8 + h.length * 1.5, wave: h.curl * 0.05, waves: 1.3, splay: h.volume * 0.08, budget: 1700 }),
  'hair-long-wavy': (h, n) => hangingLocks(h, n, { spread: 2.2, drop: 0.8 + h.length * 1.5, wave: 0.04 + h.curl * 0.07, waves: 2, splay: h.volume * 0.12, budget: 1900 }),
  'hair-bob': (h, n) => {
    const nu = 22;
    const nv = 12;
    const drop = 0.12 + h.length * 0.6;
    const rOut = SCALP_R + 0.06 + h.volume * 0.12;
    const thick = 0.07 + h.volume * 0.05;
    const thetaA = (v: number) => 0.12 + 0.52 * smooth(0.15, 0.5, v);
    const at = (i: number, j: number, r: number) => {
      const v = j / nv;
      const a = thetaA(v);
      const th = a + (i / nu) * (Math.PI * 2 - 2 * a);
      // No ridges on the top row: it sits on the pole, where every column must meet in one point (a closed fan).
      // With ridges there, the columns became distinct points along the axis and some ridge counts (14) left holes.
      const ridge = n > 0 && j > 0 ? 0.02 * Math.abs(Math.sin((n * th) / 2)) : 0;
      const tuck = h.curl * 0.12 * smooth(0.82, 1, v);
      const bulge = 0.06 * h.volume * Math.sin(Math.PI * v);
      return fall(th, v * (HALF + drop), r + ridge + bulge - tuck, 0.08 * h.volume - h.curl * 0.15 * smooth(0.8, 1, v));
    };
    return [
      slab(
        nu,
        nv,
        false,
        (i, j) => at(i, j, rOut),
        (i, j) => {
          const v = j / nv;
          if (v * (HALF + drop) <= HALF) return at(i, j, INNER_R);
          return at(i, j, rOut - thick);
        },
        (i, j) => [j / nv, stripe(i)],
      ),
    ];
  },
  'hair-hime': (h) => {
    const pieces: BufferGeometry[] = [];
    const rB = SCALP_R + 0.06 + h.volume * 0.06;
    const cut = 1.12 + h.length * 0.2;
    pieces.push(
      slab(
        12,
        5,
        false,
        (i, j) => onScalp(dir(-0.8 + (i / 12) * 1.6, lerp(0.3, cut, j / 5)), rB + 0.02 * (j / 5)),
        (i, j) => onScalp(dir(-0.8 + (i / 12) * 1.6, lerp(0.3, cut, j / 5)), rB - 0.05),
        (i, j) => [0.4 * (j / 5), stripe(i)],
      ),
    );
    for (const side of [-1, 1]) {
      const path = lockPath({ theta0: side * 0.8, theta1: side * 0.85, h0: 0.7, h1: HALF + 0.35 + h.length * 0.35, r0: rB, r1: rB + 0.02, front: true }, 8);
      pieces.push(flatLock(path, 0.15, 0.06, side > 0 ? 1 : 0, 1));
    }
    const nu = 18;
    const nv = 12;
    const drop = 0.9 + h.length * 1.35;
    const rOut = SCALP_R + 0.07 + h.volume * 0.1;
    const at = (i: number, j: number, r: number) => {
      const v = j / nv;
      const th = 1.0 + (i / nu) * (Math.PI * 2 - 2.0);
      // Drape the outer surface and move the inner one with it, so the slab keeps its thickness.
      const o = fall(th, v * (HALF + drop), rOut, 0.04 * h.volume);
      const d = o.clone();
      drape(d, false);
      return fall(th, v * (HALF + drop), r, 0.04 * h.volume).add(d.sub(o));
    };
    pieces.push(
      slab(
        nu,
        nv,
        false,
        (i, j) => at(i, j, rOut),
        (i, j) => (j / nv) * (HALF + drop) <= HALF ? at(i, j, INNER_R) : at(i, j, rOut - 0.08),
        (i, j) => [j / nv, stripe(i)],
      ),
    );
    return pieces;
  },
  'hair-ponytail-high': (h) => {
    const seg = 16;
    const root = onScalp(dir(Math.PI, 0.55 - h.tilt * 0.4), SCALP_R + 0.02);
    const L = 0.55 + h.length * 1.45;
    const b = new Vector3(0, 0, -1);
    const pts = bezier(
      root,
      root.clone().addScaledVector(b, 0.35).add(new Vector3(0, 0.22, 0)),
      root.clone().addScaledVector(b, 0.5).add(new Vector3(0, -L * 0.5, 0)),
      root.clone().addScaledVector(b, 0.42 + h.volume * 0.1).add(new Vector3(0, -L, 0)),
      seg,
    ).map((p, j) => {
      const s = j / seg;
      p.x += Math.sin(s * Math.PI * 3) * h.curl * 0.1 * s;
      drape(p, false);
      return p;
    });
    return tail(pts, 0.11 + h.volume * 0.07, h.curl, 0, seg);
  },
  'hair-ponytail-low': (h) => {
    const seg = 16;
    const root = onScalp(dir(Math.PI, 1.75 - h.tilt * 0.35), SCALP_R + 0.02);
    const L = 0.5 + h.length * 1.4;
    const b = new Vector3(0, 0, -1);
    const pts = bezier(
      root,
      root.clone().addScaledVector(b, 0.2).add(new Vector3(0, -0.08, 0)),
      root.clone().addScaledVector(b, 0.25).add(new Vector3(0, -L * 0.5, 0)),
      root.clone().addScaledVector(b, 0.2 + h.volume * 0.08).add(new Vector3(0, -L, 0)),
      seg,
    ).map((p, j) => {
      const s = j / seg;
      p.x += Math.sin(s * Math.PI * 3) * h.curl * 0.1 * s;
      drape(p, false);
      return p;
    });
    return tail(pts, 0.1 + h.volume * 0.07, h.curl, 0, seg);
  },
  'hair-twin-tails': (h) => {
    const seg = 14;
    const pieces: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const root = onScalp(new Vector3(side * 0.8, 0.55 + h.tilt * 0.35, -0.25).normalize(), SCALP_R + 0.02);
      const L = 0.5 + h.length * 1.5;
      const x = new Vector3(side, 0, 0);
      const pts = bezier(
        root,
        root.clone().addScaledVector(x, 0.3).add(new Vector3(0, 0.12, 0)),
        root.clone().addScaledVector(x, 0.42).add(new Vector3(0, -L * 0.4, 0)),
        root.clone().addScaledVector(x, 0.32 + h.volume * 0.12).add(new Vector3(0, -L, -0.15)),
        seg,
      ).map((p, j) => {
        const s = j / seg;
        p.z += Math.sin(s * Math.PI * 3) * h.curl * 0.1 * s;
        drape(p, false);
        return p;
      });
      pieces.push(...tail(pts, 0.09 + h.volume * 0.06, h.curl, side > 0 ? 1 : 0, seg));
    }
    return pieces;
  },
  'hair-space-buns': (h) =>
    [-1, 1].map((side) => {
      const d = new Vector3(side * 0.62, 0.78 + h.tilt * 0.2, -0.1).normalize();
      const R = 0.2 + h.volume * 0.17;
      return bun(onScalp(d, SCALP_R).addScaledVector(d, R * 0.55), R, h.curl);
    }),
  'hair-bun': (h) => {
    const phi = 0.2 + (1 - (h.tilt + 1) / 2) * 1.35;
    const d = dir(Math.PI, phi);
    const R = 0.24 + h.volume * 0.2;
    return [bun(onScalp(d, SCALP_R).addScaledVector(d, R * 0.6), R, h.curl, 18, 12)];
  },
  'hair-braid': (h, n) => {
    const root = onScalp(dir(Math.PI, 1.55 - h.tilt * 0.6), SCALP_R);
    const L = 0.6 + h.length * 1.55;
    const centre = (s: number) => {
      const p = root.clone().add(new Vector3(h.part * 0.25 * s, -L * s, -0.12 * Math.sqrt(s)));
      drape(p, false);
      return p;
    };
    return braid(centre, new Vector3(1, 0, 0), new Vector3(0, 0, -1), h, n, 1500);
  },
  'hair-twin-braids': (h, n) => {
    const pieces: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const root = onScalp(new Vector3(side * 0.95, -0.05 + h.tilt * 0.3, -0.35).normalize(), SCALP_R);
      const L = 0.5 + h.length * 1.45;
      const centre = (s: number) => {
        const p = root.clone().add(new Vector3(side * 0.06 * Math.sqrt(s), -L * s, -0.05 * s));
        drape(p, false);
        return p;
      };
      pieces.push(...braid(centre, new Vector3(0, 0, 1), new Vector3(side, 0, 0), h, n, 900));
    }
    return pieces;
  },
  'hair-curly': (h, n) => {
    const nu = 34;
    const nv = 15;
    const Cb = C.clone().add(new Vector3(0, 0.12 + h.volume * 0.1, -0.05));
    const Rb = 0.9 + h.volume * 0.4;
    const a = 3 + n * 0.75;
    const amp = 0.03 + h.curl * 0.07;
    const pm = (th: number) => Math.min(2.25, hairline(th) - 0.08 + h.length * 0.55 * back(th));
    const outer = (i: number, j: number) => {
      const th = (i / nu) * Math.PI * 2;
      const v = j / nv;
      const d = dir(th, pm(th) * v);
      const w = 1 - smooth(0.5, 1, v) * 0.85;
      const big = Cb.clone().add(new Vector3(d.x * Rb, d.y * Rb * 0.95, d.z * Rb));
      const p = onScalp(d, SCALP_R + 0.05).lerp(big, w);
      const bump = 0.5 + 0.5 * Math.sin(a * d.x + 1.3) * Math.sin(a * d.y + 0.7) * Math.sin(a * d.z + 2.1);
      return p.addScaledVector(d, bump * amp * (0.4 + 0.6 * w));
    };
    return [
      slab(
        nu,
        nv,
        true,
        outer,
        (i, j) => {
          const th = (i / nu) * Math.PI * 2;
          return onScalp(dir(th, pm(th) * (j / nv)), INNER_R);
        },
        (i, j) => [j / nv, stripe(i)],
      ),
    ];
  },
  'hair-locs': (h, n) => locs(h, n),
};

export function hairShapeOf(part: Pick<AccessoryPart, 'hair'>): HairShape {
  return part.hair ?? DEFAULT_HAIR_SHAPE;
}

// ---------- colours ----------

/**
 * Hair colour (linear) at roots → tips `t`, across-the-clump `shade` (0 underneath … 1 on the top ridge) and whether
 * the clump is a highlight streak. Used for the preview's vertex colours and painted into the export's texture.
 */
export function hairPalette(color: HairColor): (t: number, shade: number, streak: boolean, out: Color) => Color {
  // Hex strings are sRGB; with ColorManagement on, `new Color(hex)` already stores linear values (no second conversion).
  const root = new Color(color.root);
  const tip = color.tip ? new Color(color.tip) : null;
  const hi = color.highlight ? new Color(color.highlight) : null;
  const sheen = new Color(1, 1, 1);
  return (t, shade, streak, out) => {
    out.copy(root);
    if (tip) out.lerp(tip, smooth(0.3, 0.95, t));
    if (hi && streak) out.lerp(hi, 0.7);
    // Soft shading across the clump, then a lighter band near its top ridge (a bevel highlight painted, not modelled).
    out.multiplyScalar(0.7 + 0.3 * shade);
    out.lerp(hi && streak ? hi : sheen, 0.14 * smooth(0.6, 0.85, shade) * (1 - smooth(0.85, 1, t)));
    return out;
  };
}

/** Linear-space vertex colours for hair geometry (the preview): see hairPalette. */
export function hairVertexColors(geo: BufferGeometry, color: HairColor): Float32Array {
  const tone = geo.getAttribute(HAIR_TONE);
  const n = geo.getAttribute('position').count;
  const out = new Float32Array(n * 3);
  const paint = hairPalette(color);
  const c = new Color();
  for (let i = 0; i < n; i++) {
    paint(tone ? tone.getX(i) : 0, tone ? tone.getY(i) : 0.6, tone ? tone.getZ(i) > 0.5 : false, c);
    out[i * 3] = c.r;
    out[i * 3 + 1] = c.g;
    out[i * 3 + 2] = c.b;
  }
  return out;
}
