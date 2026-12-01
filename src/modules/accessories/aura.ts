import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { DEFAULT_AURA_SHAPE, type AccessoryAttachment, type AccessoryPart, type AuraPartKind, type AuraShape, type GlowColor } from '../core/schema';
import { ATTACHMENTS } from './attachments';

/**
 * Auras: our own original procedural shapes that surround the avatar (flames, spikes, rings, crystals, bolts, stars,
 * smoke, wings, a crescent). A Marketplace accessory is one static opaque mesh (no particles, scripts or extra
 * objects, docs/ROBLOX_REFERENCES.md), so this is the 3D-shape version of an aura; the glow is the emissive material.
 *
 * Space: part-local, with the origin at the kind's attachment point (AURA_ATTACHMENT) on AvatarForge's blocky avatar.
 * Every piece is a closed solid (capped tubes, closed tori, bipyramids, star prisms) with an `auraTone` attribute
 * (0 = core, 1 = edge) for the two-tone glow. Segment counts adapt to the count slider so each kind stays under
 * AURA_BUDGET triangles at max sliders, and the finished shape is scaled down uniformly (towards the attachment
 * point) if needed so it always fits the verified Classic size box of its attachment.
 */

export const AURA_TONE = 'auraTone';
/** Triangles one aura part may use at most (Roblox's limit for the whole accessory is 4,000). */
export const AURA_BUDGET = 2400;

/** Where each aura kind is built to sit (its size box is the guarantee above). */
export const AURA_ATTACHMENT: Record<AuraPartKind, AccessoryAttachment> = {
  'aura-flame-ring': 'WaistBackAttachment',
  'aura-spikes': 'BodyBackAttachment',
  'aura-back-flame': 'BodyBackAttachment',
  'aura-rings': 'WaistFrontAttachment',
  'aura-crystals': 'WaistFrontAttachment',
  'aura-lightning': 'BodyBackAttachment',
  'aura-stars': 'BodyBackAttachment',
  'aura-smoke': 'BodyBackAttachment',
  'aura-wings': 'BodyBackAttachment',
  'aura-crescent': 'BodyBackAttachment',
};

const MARGIN = 0.03;
const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Deterministic 0..1 noise per index, so shapes never change between reloads. */
const hash = (i: number, salt = 0) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** The avatar's body centre relative to an attachment point (torso centre at world (0, 3, 0)). */
const bodyCentre = (att: AccessoryAttachment) => {
  const p = ATTACHMENTS[att].position;
  return new Vector3(-p[0], 3 - p[1], -p[2]);
};

// ---------- mesh building ----------

class Piece {
  /** Hard edges (crystals, stars, spikes, bolts): every triangle gets its own vertices, so normals stay flat. */
  flat = false;
  readonly pos: number[] = [];
  readonly tone: number[] = [];
  readonly idx: number[] = [];
  private n = 0;

  v(p: Vector3, t: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.tone.push(clamp(t, 0, 1));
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
    if (cx * cx + cy * cy + cz * cz < 1e-14) return;
    this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
}

/** Joins pieces into one indexed geometry; each piece's winding is made to face outward (positive volume). */
function finish(pieces: Piece[], box: (typeof ATTACHMENTS)[AccessoryAttachment]['box']): BufferGeometry {
  const pos: number[] = [];
  const tone: number[] = [];
  const idx: number[] = [];
  for (const p of pieces) {
    const base = pos.length / 3;
    const P = p.pos;
    const I = p.idx;
    // Signed volume about the piece's own centroid (stable for small pieces far from the origin).
    let cx = 0;
    let cy = 0;
    let cz = 0;
    const n = P.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      cx += P[i]!;
      cy += P[i + 1]!;
      cz += P[i + 2]!;
    }
    cx /= n || 1;
    cy /= n || 1;
    cz /= n || 1;
    let vol = 0;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]! * 3;
      const b = I[i + 1]! * 3;
      const c = I[i + 2]! * 3;
      const ax = P[a]! - cx;
      const ay = P[a + 1]! - cy;
      const az = P[a + 2]! - cz;
      const bx = P[b]! - cx;
      const by = P[b + 1]! - cy;
      const bz = P[b + 2]! - cz;
      const qx = P[c]! - cx;
      const qy = P[c + 1]! - cy;
      const qz = P[c + 2]! - cz;
      vol += ax * (by * qz - bz * qy) - ay * (bx * qz - bz * qx) + az * (bx * qy - by * qx);
    }
    if (p.flat) {
      let v = base;
      for (let i = 0; i < I.length; i += 3) {
        const order = vol < 0 ? [I[i]!, I[i + 2]!, I[i + 1]!] : [I[i]!, I[i + 1]!, I[i + 2]!];
        for (const k of order) {
          pos.push(P[k * 3]!, P[k * 3 + 1]!, P[k * 3 + 2]!);
          tone.push(p.tone[k]!);
          idx.push(v++);
        }
      }
      continue;
    }
    for (let i = 0; i < I.length; i += 3) {
      if (vol < 0) idx.push(I[i]! + base, I[i + 2]! + base, I[i + 1]! + base);
      else idx.push(I[i]! + base, I[i + 1]! + base, I[i + 2]! + base);
    }
    pos.push(...P);
    tone.push(...p.tone);
  }
  // Fit the verified size box: scale uniformly towards the attachment point (inside the box) when needed.
  let s = 1;
  for (let i = 0; i < pos.length; i += 3) {
    for (const [k, axis] of [
      [0, 'x'],
      [1, 'y'],
      [2, 'z'],
    ] as const) {
      const v = pos[i + k]!;
      const [lo, hi] = box[axis];
      if (v > hi - MARGIN) s = Math.min(s, (hi - MARGIN) / v);
      if (v < lo + MARGIN) s = Math.min(s, (lo + MARGIN) / v);
    }
  }
  if (s < 1) for (let i = 0; i < pos.length; i++) pos[i] = pos[i]! * s;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute(AURA_TONE, new Float32BufferAttribute(tone, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface TubeOpts {
  ring: number;
  /** Half-width along the binormal and half-depth along the normal, at s = 0..1. */
  width: (s: number) => number;
  depth?: (s: number) => number;
  /** Preferred normal direction (the flat side of ribbons and feathers faces it). */
  hint?: Vector3;
  /** Extra rotation of the cross-section around the path, in radians at s (twisted ribbons). */
  twist?: (s: number) => number;
  tone: (s: number) => number;
  /** Joins the end back to the start (tori). */
  closed?: boolean;
  /** Hard edges instead of smooth shading. */
  flat?: boolean;
}

/** A tube along `path`: capped at both ends (a closed tongue, spike, bolt or ribbon) or closed into a loop. */
function tube(path: Vector3[], o: TubeOpts): Piece {
  const s = new Piece();
  s.flat = o.flat ?? false;
  const m = path.length - 1;
  const rings: number[][] = [];
  let prevN: Vector3 | null = null;
  const last = o.closed ? m - 1 : m;
  for (let j = 0; j <= last; j++) {
    const p = path[j]!;
    const next = o.closed ? path[(j + 1) % m]! : path[Math.min(m, j + 1)]!;
    const prev = o.closed ? path[(j - 1 + m) % m]! : path[Math.max(0, j - 1)]!;
    const T = next.clone().sub(prev).normalize();
    let N: Vector3 | null = null;
    if (o.hint) {
      N = o.hint.clone().addScaledVector(T, -o.hint.dot(T));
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
    const d = o.depth ? o.depth(sj) : w;
    const tw = o.twist ? o.twist(sj) : 0;
    const t = o.tone(sj);
    const ring: number[] = [];
    for (let k = 0; k < o.ring; k++) {
      const a = (k / o.ring) * TAU + tw;
      ring.push(s.v(p.clone().addScaledVector(N, Math.cos(a) * d).addScaledVector(B, Math.sin(a) * w), t));
    }
    rings.push(ring);
  }
  const R = o.ring;
  const spans = o.closed ? rings.length : rings.length - 1;
  for (let j = 0; j < spans; j++) {
    const A = rings[j]!;
    const Bn = rings[(j + 1) % rings.length]!;
    for (let k = 0; k < R; k++) s.quad(A[k]!, A[(k + 1) % R]!, Bn[(k + 1) % R]!, Bn[k]!);
  }
  if (!o.closed) {
    const c0 = s.v(path[0]!, o.tone(0));
    const c1 = s.v(path[m]!, o.tone(1));
    const first = rings[0]!;
    const end = rings[rings.length - 1]!;
    for (let k = 0; k < R; k++) {
      s.tri(c0, first[(k + 1) % R]!, first[k]!);
      s.tri(c1, end[k]!, end[(k + 1) % R]!);
    }
  }
  return s;
}

/** A double-pointed crystal: `sides`-gon middle, tips along `axis` at `up` and `down` from the centre. */
function crystal(centre: Vector3, axis: Vector3, radius: number, up: number, down: number, sides = 6, turn = 0): Piece {
  const s = new Piece();
  s.flat = true;
  const A = axis.clone().normalize();
  const any = Math.abs(A.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const N = any.addScaledVector(A, -any.dot(A)).normalize();
  const B = new Vector3().crossVectors(A, N);
  const top = s.v(centre.clone().addScaledVector(A, up), 1);
  const bottom = s.v(centre.clone().addScaledVector(A, -down), 1);
  const mid: number[] = [];
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * TAU + turn;
    mid.push(s.v(centre.clone().addScaledVector(N, Math.cos(a) * radius).addScaledVector(B, Math.sin(a) * radius), 0));
  }
  for (let k = 0; k < sides; k++) {
    const a = mid[k]!;
    const b = mid[(k + 1) % sides]!;
    s.tri(top, a, b);
    s.tri(bottom, b, a);
  }
  return s;
}

/** A pointed sparkle star facing +Z/-Z: `points` tips, closed by a front and back apex. */
function star(centre: Vector3, outer: number, inner: number, depth: number, points: number, turn: number): Piece {
  const s = new Piece();
  s.flat = true;
  const front = s.v(centre.clone().add(new Vector3(0, 0, depth)), 0);
  const back = s.v(centre.clone().add(new Vector3(0, 0, -depth)), 0);
  const rim: number[] = [];
  for (let k = 0; k < points * 2; k++) {
    const a = (k / (points * 2)) * TAU + turn;
    const r = k % 2 === 0 ? outer : inner;
    rim.push(s.v(centre.clone().add(new Vector3(Math.sin(a) * r, Math.cos(a) * r, 0)), k % 2 === 0 ? 1 : 0.35));
  }
  for (let k = 0; k < rim.length; k++) {
    const a = rim[k]!;
    const b = rim[(k + 1) % rim.length]!;
    s.tri(front, a, b);
    s.tri(back, b, a);
  }
  return s;
}

/** Segments along each of `count` tubes so they fit `budget` triangles together. */
const segmentsFor = (budget: number, count: number, ring: number, max = 16) => clamp(Math.floor(budget / Math.max(1, count) / (2 * ring)) - 1, 2, max);

/** Tapered width along a tongue/spike: a soft swell, then narrowing to the tip by `taper`. */
const tongueWidth = (base: number, taper: number) => (s: number) => base * (0.75 + 0.5 * Math.sin(Math.min(1, s * 1.6) * Math.PI * 0.5)) * (1 - taper * 0.97 * smooth(0.25, 1, s));

// ---------- generators ----------

type AuraGen = (p: AccessoryPart, a: AuraShape, count: number) => Piece[];

const flameRing: AuraGen = (p, a, n) => {
  const c = bodyCentre('WaistBackAttachment');
  // Just above the feet (world y 0.4): the waist box reaches 2 studs down from WaistBackAttachment.
  const base = new Vector3(c.x, -1.6, c.z);
  const R = 0.9 + p.size * 0.35;
  const H = 0.8 + a.height * 2.6;
  const ring = 5;
  const seg = segmentsFor(AURA_BUDGET - 400, n, ring, 12);
  const w = 0.06 + p.thickness * 0.5;
  const pieces: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * TAU + hash(k) * 0.2;
    // Flames under the arms stop below them (the arms start 1.6 above the ring), so no tongue runs through an arm.
    // Only flames that pass right beside an arm (within ~0.6 studs of the body's side plane) are shortened.
    const offSide = Math.min(Math.abs(Math.cos(a0)), Math.abs(Math.cos(a0 + a.twist * 0.9))) * R;
    const h = lerp(H, Math.min(H, 1.5), smooth(0.75, 0.5, offSide)) * (0.7 + 0.3 * hash(k, 1));
    const path: Vector3[] = [];
    for (let j = 0; j <= seg; j++) {
      const s = j / seg;
      const ang = a0 + a.twist * 0.9 * s + Math.sin(s * Math.PI * 2 + k) * 0.08 * a.twist;
      const r = R * (1 + a.spread * 0.35 * s * s) - w * 0.2;
      path.push(new Vector3(base.x + Math.sin(ang) * r, base.y + h * s, base.z + Math.cos(ang) * r));
    }
    const radial = new Vector3(Math.sin(a0), 0, Math.cos(a0));
    pieces.push(tube(path, { ring, width: tongueWidth(w, a.taper), depth: (s) => tongueWidth(w, a.taper)(s) * 0.55, hint: radial, tone: (s) => s }));
  }
  // The burning ring the tongues rise from.
  const loop: Vector3[] = [];
  const around = 32;
  for (let j = 0; j <= around; j++) loop.push(new Vector3(base.x + Math.sin((j / around) * TAU) * R, base.y, base.z + Math.cos((j / around) * TAU) * R));
  pieces.push(tube(loop, { ring: 6, width: () => w * 0.45, tone: () => 0, closed: true }));
  return pieces;
};

const spikes: AuraGen = (p, a, n) => {
  const c = new Vector3(0, 0.3, -0.35);
  const ring = 5;
  const seg = segmentsFor(AURA_BUDGET, n, ring, 8);
  const r0 = 0.55;
  const L = 0.6 + p.size * 0.9;
  const arc = lerp(Math.PI * 0.75, TAU, a.spread);
  const pieces: Piece[] = [];
  for (let k = 0; k < n; k++) {
    // Centred on "up" (0); a full circle when spread = 1.
    const f = arc >= TAU - 1e-6 ? k / n : n === 1 ? 0.5 : k / (n - 1);
    const ang = (f - 0.5) * arc;
    const len = L * (k % 2 === 0 ? 1 : 0.72);
    const path: Vector3[] = [];
    for (let j = 0; j <= seg; j++) {
      const s = j / seg;
      const t = ang + a.twist * 0.6 * s * s;
      const r = r0 + len * s;
      path.push(new Vector3(c.x + Math.sin(t) * r, c.y + Math.cos(t) * r, c.z - a.height * 1.2 * s));
    }
    pieces.push(tube(path, { ring, width: (s) => (0.04 + p.thickness * 0.4) * (1 - a.taper * 0.97 * s), tone: (s) => s, flat: true }));
  }
  return pieces;
};

const backFlame: AuraGen = (p, a, n) => {
  const ring = 5;
  const seg = segmentsFor(AURA_BUDGET, n, ring, 14);
  const w = 0.07 + p.thickness * 0.55;
  const L = 1 + a.height * 2.2 + p.size * 0.35;
  const fan = 0.2 + a.spread * 1.1;
  const pieces: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const f = n === 1 ? 0 : k / (n - 1) - 0.5;
    const ang = f * 2 * fan;
    const len = L * (1 - Math.abs(f) * 0.45) * (0.85 + 0.15 * hash(k, 2));
    const start = new Vector3(f * 1.4, -0.9, -0.3);
    const path: Vector3[] = [];
    for (let j = 0; j <= seg; j++) {
      const s = j / seg;
      const sway = Math.sin(s * Math.PI * 2.2 + k * 1.7) * 0.18 * a.twist * s;
      const t = ang * (0.4 + 0.6 * s);
      path.push(new Vector3(start.x + Math.sin(t) * len * s + sway, start.y + Math.cos(t) * len * s, start.z - 0.5 * s * s - a.spread * 0.3 * s));
    }
    pieces.push(tube(path, { ring, width: tongueWidth(w, a.taper), depth: (s) => tongueWidth(w, a.taper)(s) * 0.5, hint: new Vector3(0, 0, -1), tone: (s) => s }));
  }
  return pieces;
};

const rings: AuraGen = (p, a, n) => {
  const c = bodyCentre('WaistFrontAttachment');
  const ring = 8;
  const around = clamp(Math.floor(AURA_BUDGET / n / (2 * ring)), 16, 48);
  const R = 1.3 + p.size * 0.22;
  const r = 0.025 + p.thickness * 0.25;
  const pieces: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const f = n === 1 ? 0 : k / (n - 1) - 0.5;
    // Around the hips, just under the hands (world y ≈ 1.6; the arms end at 2), so tilted rings don't cut through the
    // arms. The waist box reaches 1.5 up, 2 down from the waist attachment.
    const y = c.y - 1.4 + f * (0.3 + a.height * 1.8);
    const tilt = (k % 2 === 0 ? 1 : -1) * (0.1 + a.twist * 0.45);
    const yaw = k * (0.4 + a.spread * 1.6);
    const Rk = R * (1 - Math.abs(f) * 0.25 * a.taper);
    const path: Vector3[] = [];
    for (let j = 0; j <= around; j++) {
      const t = (j / around) * TAU;
      // A circle tilted about X, then turned about Y.
      const x0 = Math.sin(t) * Rk;
      const z0 = Math.cos(t) * Rk;
      const y1 = z0 * Math.sin(tilt);
      const z1 = z0 * Math.cos(tilt);
      const px = x0 * Math.cos(yaw) + z1 * Math.sin(yaw);
      const pz = -x0 * Math.sin(yaw) + z1 * Math.cos(yaw);
      // Where a tilted ring passes the arms (|x| 0.9–2, |z| < 0.6 from the body centre) it dips under the hands.
      const nearArm = smooth(0.85, 1.05, Math.abs(px)) * smooth(0.8, 0.55, Math.abs(pz));
      const py = y + y1;
      path.push(new Vector3(c.x + px, lerp(py, Math.min(py, c.y - 1.1 - r), nearArm), c.z + pz));
    }
    pieces.push(tube(path, { ring, width: () => r, tone: (s) => 0.5 + 0.5 * Math.sin(s * TAU * 2), closed: true }));
  }
  return pieces;
};

const crystals: AuraGen = (p, a, n) => {
  const c = bodyCentre('WaistFrontAttachment');
  const R = 1.3 + a.spread * 0.6;
  const pieces: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const t = k * 2.39996;
    const y = c.y - 1.1 + (hash(k, 3) - 0.5) * (0.4 + a.height * 2.6);
    const centre = new Vector3(c.x + Math.sin(t) * R, y, c.z + Math.cos(t) * R);
    // Beside the arms (torso-relative |x| 0.85–2.1, y −1.3…1.3) a crystal floats in front of or behind the arm, not in it.
    const q = centre.clone().sub(c);
    if (Math.abs(q.x) > 0.85 && Math.abs(q.y) < 1.3 && Math.abs(q.z) < 0.85) centre.z = c.z + (Math.sign(q.z) || 1) * 0.85;
    const lean = (hash(k, 4) - 0.5) * a.twist * 1.6;
    const axis = new Vector3(Math.sin(t) * Math.sin(lean), Math.cos(lean), Math.cos(t) * Math.sin(lean));
    const L = (0.18 + p.size * 0.12) * (0.7 + 0.5 * hash(k, 5));
    pieces.push(crystal(centre, axis, 0.04 + p.thickness * 0.3, L, L * (1 - a.taper * 0.6), 6, t));
  }
  return pieces;
};

const lightning: AuraGen = (p, a, n) => {
  const ring = 4;
  const zig = segmentsFor(AURA_BUDGET, n, ring, 10);
  const L = 0.8 + p.size * 0.7 + a.height * 0.6;
  const arc = lerp(Math.PI * 0.6, Math.PI * 1.8, a.spread);
  const pieces: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const f = n === 1 ? 0.5 : k / (n - 1);
    const ang = (f - 0.5) * arc;
    const dir = new Vector3(Math.sin(ang), Math.cos(ang), 0);
    const side = new Vector3(-dir.y, dir.x, 0);
    const start = new Vector3(0, 0.1, -0.35).addScaledVector(dir, 0.6);
    const len = L * (0.8 + 0.2 * hash(k, 6));
    const path: Vector3[] = [];
    for (let j = 0; j <= zig; j++) {
      const s = j / zig;
      const off = j === 0 || j === zig ? 0 : (j % 2 === 0 ? 1 : -1) * (0.08 + a.twist * 0.25) * (1 - s * 0.5);
      path.push(start.clone().addScaledVector(dir, len * s).addScaledVector(side, off).add(new Vector3(0, 0, -0.4 * s)));
    }
    pieces.push(tube(path, { ring, width: (s) => (0.03 + p.thickness * 0.3) * (1 - a.taper * 0.95 * s), tone: (s) => s, flat: true }));
  }
  return pieces;
};

const stars: AuraGen = (p, a, n) => {
  const pieces: Piece[] = [];
  const W = 1.6 + a.spread * 2.4;
  for (let k = 0; k < n; k++) {
    const t = k * 2.39996;
    const r = Math.sqrt((k + 0.5) / n);
    const x = Math.sin(t) * r * W;
    const y = 0.2 + Math.cos(t) * r * (1.6 + a.height * 1.6);
    // Keep stars off the body's back: behind it, a bit further out near the middle.
    const z = -0.35 - (1 - Math.min(1, Math.abs(x) / 2)) * 0.5 - hash(k, 7) * 0.6;
    const size = (0.12 + p.size * 0.12) * (0.6 + 0.6 * hash(k, 8));
    pieces.push(star(new Vector3(x, y, z), size, size * (0.5 - a.taper * 0.38), 0.03 + p.thickness * 0.2, 4, a.twist * hash(k, 9) * Math.PI));
  }
  return pieces;
};

const smoke: AuraGen = (p, a, n) => {
  const ring = 6;
  const seg = segmentsFor(AURA_BUDGET, n, ring, 16);
  const H = 1.5 + a.height * 3.9;
  const w = 0.08 + p.thickness * 0.6;
  const pieces: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const f = n === 1 ? 0 : k / (n - 1) - 0.5;
    const x0 = f * (0.6 + a.spread * 3);
    const start = new Vector3(x0, -2.6, -0.55 - hash(k, 10) * 0.4);
    const h = H * (0.75 + 0.25 * hash(k, 11));
    const path: Vector3[] = [];
    for (let j = 0; j <= seg; j++) {
      const s = j / seg;
      const sway = Math.sin(s * Math.PI * 2 + k * 2.1) * (0.15 + p.size * 0.15) * s;
      path.push(new Vector3(start.x + sway + f * a.spread * 1.2 * s, start.y + h * s, start.z - 0.4 * s - Math.cos(s * Math.PI * 1.5 + k) * 0.1));
    }
    pieces.push(
      tube(path, {
        ring,
        width: (s) => w * (0.5 + Math.sin(s * Math.PI) * 0.8) * (1 - a.taper * 0.9 * smooth(0.5, 1, s)),
        depth: (s) => w * 0.22 * (1 - a.taper * 0.6 * s),
        hint: new Vector3(0, 0, -1),
        twist: (s) => s * a.twist * Math.PI * 3,
        tone: (s) => s,
      }),
    );
  }
  return pieces;
};

/**
 * Flame-feather wings: three overlapping rows like roof tiles (n, n + 2 and n + 4 feathers: 7/9/11 by default),
 * mirrored left and right. The long back row sits furthest behind; shorter rows lie over it towards the body.
 */
const wings: AuraGen = (p, a, n) => {
  const ring = 5;
  const rows = [n + 4, n + 2, n];
  const total = rows.reduce((x, y) => x + y, 0) * 2;
  const seg = segmentsFor(AURA_BUDGET, total, ring, 10);
  const L = 1 + p.size * 1.25;
  const w = 0.06 + p.thickness * 0.35;
  const pieces: Piece[] = [];
  for (const side of [1, -1]) {
    rows.forEach((count, r) => {
      const rowLen = L * (1 - r * 0.25);
      for (let k = 0; k < count; k++) {
        const f = count === 1 ? 0 : k / (count - 1);
        // Fan from up-and-out (f = 0) down towards the waist; `spread` opens the fan, `height` lifts it.
        const ang = 0.35 + a.height * 0.5 - f * (0.4 + a.spread * 1.4) - r * 0.08;
        const len = rowLen * (1 - f * 0.4);
        const start = new Vector3(side * 0.25, 0.5 - r * 0.08, -0.45 - (2 - r) * 0.07);
        const path: Vector3[] = [];
        for (let j = 0; j <= seg; j++) {
          const s = j / seg;
          const t = ang + Math.sin(s * Math.PI * 2 + k + r) * 0.06 * a.twist + s * s * 0.35 * a.twist;
          path.push(new Vector3(start.x + side * Math.cos(t) * len * s, start.y + Math.sin(t) * len * s, start.z - 0.25 * s));
        }
        pieces.push(tube(path, { ring, width: tongueWidth(w * (1 - r * 0.12), a.taper), depth: (s) => tongueWidth(w, a.taper)(s) * 0.3, hint: new Vector3(0, 0, -1), tone: (s) => s * (0.8 + r * 0.1) }));
      }
    });
  }
  return pieces;
};

const crescent: AuraGen = (p, a, n) => {
  // Behind the head: head centre is at world (0, 4.62, 0), BodyBackAttachment at (0, 3, -0.5).
  const c = new Vector3(0, 1.62, -0.35);
  const R = 0.75 + p.size * 0.38;
  const span = Math.PI * (1 + a.spread * 0.7);
  const turn = (a.twist - 0.5) * Math.PI;
  const seg = 36;
  const w = 0.04 + p.thickness * 0.4;
  const path: Vector3[] = [];
  for (let j = 0; j <= seg; j++) {
    const t = turn + (j / seg - 0.5) * span;
    path.push(new Vector3(c.x + Math.sin(t) * R, c.y + Math.cos(t) * R * (0.85 + a.height * 0.3), c.z));
  }
  const pieces = [tube(path, { ring: 8, width: (s) => w * Math.max(0.02, Math.sin(s * Math.PI) ** (0.3 + a.taper * 1.2)), depth: (s) => w * 0.5 * Math.max(0.05, Math.sin(s * Math.PI)), hint: new Vector3(0, 0, 1), tone: (s) => Math.abs(s - 0.5) * 2 })];
  // Small stars inside the crescent's opening.
  for (let k = 0; k < n; k++) {
    const t = turn + Math.PI + (n === 1 ? 0 : (k / (n - 1) - 0.5) * (span * 0.5));
    const rr = R * (0.45 + 0.25 * hash(k, 12));
    const size = (0.08 + p.size * 0.05) * (0.7 + 0.5 * hash(k, 13));
    pieces.push(star(new Vector3(c.x + Math.sin(t) * rr * 0.9, c.y + Math.cos(t) * rr, c.z), size, size * 0.4, 0.03, 4, 0));
  }
  return pieces;
};

export const AURA_GENERATORS: Record<AuraPartKind, AuraGen> = {
  'aura-flame-ring': flameRing,
  'aura-spikes': spikes,
  'aura-back-flame': backFlame,
  'aura-rings': rings,
  'aura-crystals': crystals,
  'aura-lightning': lightning,
  'aura-stars': stars,
  'aura-smoke': smoke,
  'aura-wings': wings,
  'aura-crescent': crescent,
};

export function auraShapeOf(part: Pick<AccessoryPart, 'aura'>): AuraShape {
  return part.aura ?? DEFAULT_AURA_SHAPE;
}

/** The aura part's closed geometry (part-local), fitted to its attachment's verified Classic size box. */
export function buildAuraGeometry(kind: AuraPartKind, part: AccessoryPart, count: number): BufferGeometry {
  return finish(AURA_GENERATORS[kind](part, auraShapeOf(part), count), ATTACHMENTS[AURA_ATTACHMENT[kind]].box);
}

// ---------- colours ----------

/** Aura colour (linear) from core (0) to edge (1). Used for the preview and painted into the export's texture. */
export function auraPalette(color: GlowColor): (t: number, out: Color) => Color {
  // `new Color(hex)` already converts the sRGB hex to linear (ColorManagement is on): no second conversion.
  const core = new Color(color.core);
  const edge = color.edge ? new Color(color.edge) : null;
  return (t, out) => {
    out.copy(core);
    if (edge) out.lerp(edge, smooth(0.1, 0.95, t));
    return out;
  };
}

/** Linear-space vertex colours for aura geometry: core → edge (two-tone glow). */
export function auraVertexColors(geo: BufferGeometry, color: GlowColor): Float32Array {
  const tone = geo.getAttribute(AURA_TONE);
  const n = geo.getAttribute('position').count;
  const out = new Float32Array(n * 3);
  const paint = auraPalette(color);
  const c = new Color();
  for (let i = 0; i < n; i++) {
    paint(tone ? tone.getX(i) : 0, c);
    out[i * 3] = c.r;
    out[i * 3 + 1] = c.g;
    out[i * 3 + 2] = c.b;
  }
  return out;
}

/** The sRGB hex halfway between core and edge (the preview's soft emissive tint). */
export function glowMid(color: GlowColor): string {
  const a = new Color(color.core);
  if (color.edge) a.lerp(new Color(color.edge), 0.5);
  return `#${a.getHexString()}`;
}
