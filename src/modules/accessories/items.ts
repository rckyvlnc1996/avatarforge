import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Path,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { AccessoryAttachment, AccessoryPart, AccessoryPartKind, ColorRole, Vec3Tuple } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { signedVolume } from './mesh';

/**
 * Phase 2 rigid items: glasses, earrings, headphones, bows, ties, necklaces, scarves, bandanas, back items (sword,
 * shield, guitar, quiver), hats, a hood shell, an orbiting crown and hair clips. All shapes are AvatarForge originals
 * built from closed solids (capped lathes, closed tubes, boxes, extrusions, ellipsoids), so every piece is watertight.
 *
 * Space: the attachment's space (studs, +x = the avatar's left, +y = up, +z = the front), relative to the part's
 * default position. The sliders are relative (0..1 of their range) and mapped to sizes that suit each item; the
 * finished shape is then scaled down towards the part origin if needed, so at its default position it always stays
 * inside the verified Classic size box of its suggested attachment (attachments.ts), whatever the sliders say.
 */

export const ITEM_PART_KINDS = [
  'glasses-round',
  'glasses-square',
  'shades-visor',
  'eye-patch',
  'earrings',
  'headphones',
  'bow',
  'ribbon-tie',
  'necktie',
  'necklace',
  'scarf',
  'bandana',
  'back-sword',
  'back-shield',
  'back-guitar',
  'quiver',
  'top-hat',
  'cowboy-hat',
  'beret',
  'bucket-hat',
  'hood',
  'orbit-crown',
  'barrette',
  'flower-clip',
] as const satisfies readonly AccessoryPartKind[];
export type ItemPartKind = (typeof ITEM_PART_KINDS)[number];
const ITEM_SET: ReadonlySet<string> = new Set(ITEM_PART_KINDS);
export const isItemKind = (kind: AccessoryPartKind): kind is ItemPartKind => ITEM_SET.has(kind);

/** Groups of the "Add a part" picker (the first accessory kinds are sorted into them too, see parts.ts). */
export const KIND_CATEGORIES = ['Headwear', 'Face', 'Neck', 'Back', 'Hair clips', 'Body'] as const;
export type KindCategory = (typeof KIND_CATEGORIES)[number];

type Sliders = Partial<Record<'size' | 'curve' | 'count' | 'thickness', string>>;

export interface ItemKindSpec {
  label: string;
  icon: string;
  category: KindCategory;
  attachment: AccessoryAttachment;
  sliders: Sliders;
  countRange?: [number, number];
  /** size, curve, count, thickness, position. */
  defaults: { size: number; curve: number; count: number; thickness: number; position: Vec3Tuple; colorRole: ColorRole; material: AccessoryPart['material'] };
  /** Flat facets / crisp rims: normals are split at hard edges (see FACETED_KINDS in parts.ts). */
  faceted: boolean;
  /** Re-centre left/right after building (tilted back items), so a centred part stays centred. */
  centreX?: boolean;
}

// ---------- small helpers ----------

const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** The size slider (0.2..3) as 0..1. */
const ns = (p: AccessoryPart) => clamp01((p.size - 0.2) / 2.8);
/** The thickness slider (0.02..0.6) as 0..1. */
const nt = (p: AccessoryPart) => clamp01((p.thickness - 0.02) / 0.58);

function at(geo: BufferGeometry, pos: Vec3Tuple, rot: Vec3Tuple = [0, 0, 0]): BufferGeometry {
  geo.applyMatrix4(new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1)));
  return geo;
}

/** Lathe around +Y; both profile ends must lie on the axis (r = 0), or the profile must be a closed loop. */
const lathe = (profile: [number, number][], segments = 20) =>
  new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );

const ringProfile = (r0: number, r1: number, y0: number, y1: number): [number, number][] => [
  [r0, y0],
  [r1, y0],
  [r1, y1],
  [r0, y1],
  [r0, y0],
];

const box = (w: number, h: number, d: number, pos: Vec3Tuple = [0, 0, 0], rot: Vec3Tuple = [0, 0, 0]) => at(new BoxGeometry(w, h, d), pos, rot);
const sphere = (r: number, pos: Vec3Tuple, w = 12, h = 8) => at(new SphereGeometry(r, w, h), pos);
const ellipsoid = (rx: number, ry: number, rz: number, w = 14, h = 10) => new SphereGeometry(1, w, h).scale(rx, ry, rz);
/** Cylinder along Y, centred. */
const cyl = (rTop: number, rBottom: number, h: number, seg = 16) => new CylinderGeometry(rTop, rBottom, h, seg);
/** Double cone (a gem) along Y. */
const gem = (r: number, h: number, seg = 6) =>
  lathe(
    [
      [0, -h / 2],
      [r, 0],
      [0, h / 2],
    ],
    seg,
  );

function extrude(shape: Shape, depth: number, curveSegments = 8): BufferGeometry {
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.translate(0, 0, -depth / 2);
  return g;
}

function polyShape(pts: [number, number][]): Shape {
  const s = new Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

/** Rectangle centred on the origin, optionally with a rectangular hole (a frame). */
function rectShape(w: number, h: number, hole?: number): Shape {
  const s = polyShape([
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ]);
  if (hole !== undefined) {
    const hw = w / 2 - hole;
    const hh = h / 2 - hole;
    const p = new Path();
    p.moveTo(-hw, -hh);
    p.lineTo(-hw, hh);
    p.lineTo(hw, hh);
    p.lineTo(hw, -hh);
    p.closePath();
    s.holes.push(p);
  }
  return s;
}

/** A stadium (rounded bar) along X. */
function stadium(len: number, w: number): Shape {
  const r = w / 2;
  const c = Math.max(0.001, len / 2 - r);
  const s = new Shape();
  s.moveTo(-c, -r);
  s.lineTo(c, -r);
  s.absarc(c, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-c, r);
  s.absarc(-c, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  return s;
}

/**
 * A round tube along a path: a closed ring when `loop`, otherwise capped at both ends. Frames are parallel-transported
 * (twist spread evenly over a loop), so the tube never pinches.
 */
function tube(path: Vector3[], radius: number, sides: number, loop: boolean): BufferGeometry {
  const n = path.length;
  const T = path.map((_, i) => {
    const a = path[loop ? (i - 1 + n) % n : Math.max(0, i - 1)]!;
    const b = path[loop ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
    return b.clone().sub(a).normalize();
  });
  const N: Vector3[] = [];
  const t0 = T[0]!;
  const ref = Math.abs(t0.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  N.push(ref.sub(t0.clone().multiplyScalar(ref.dot(t0))).normalize());
  for (let i = 1; i < n; i++) {
    const t = T[i]!;
    const v = N[i - 1]!.clone();
    v.sub(t.clone().multiplyScalar(v.dot(t)));
    if (v.lengthSq() < 1e-10) v.copy(N[i - 1]!);
    N.push(v.normalize());
  }
  if (loop) {
    const v = N[n - 1]!.clone();
    v.sub(t0.clone().multiplyScalar(v.dot(t0))).normalize();
    const angle = Math.atan2(v.clone().cross(N[0]!).dot(t0), v.dot(N[0]!));
    for (let i = 1; i < n; i++) N[i]!.applyAxisAngle(T[i]!, (angle * i) / n);
  }
  const pos: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = T[i]!;
    const nn = N[i]!;
    const b = t.clone().cross(nn);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU;
      const p = path[i]!.clone().addScaledVector(nn, radius * Math.cos(a)).addScaledVector(b, radius * Math.sin(a));
      pos.push(p.x, p.y, p.z);
    }
  }
  const idx: number[] = [];
  const rings = loop ? n : n - 1;
  for (let i = 0; i < rings; i++) {
    const j = (i + 1) % n;
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      idx.push(i * sides + k, j * sides + k, j * sides + k1, i * sides + k, j * sides + k1, i * sides + k1);
    }
  }
  if (!loop) {
    const s = n * sides;
    pos.push(path[0]!.x, path[0]!.y, path[0]!.z, path[n - 1]!.x, path[n - 1]!.y, path[n - 1]!.z);
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      idx.push(s, k1, k, s + 1, (n - 1) * sides + k, (n - 1) * sides + k1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Wraps a plate lying in X (centred) around a vertical axis behind it. `amount` 0..1. */
function wrapX(geo: BufferGeometry, width: number, amount: number): BufferGeometry {
  const theta = amount * Math.PI * 0.9;
  if (theta < 1e-3) return geo;
  const R = width / theta;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const a = x / R;
    pos.setXYZ(i, (R + z) * Math.sin(a), pos.getY(i), (R + z) * Math.cos(a) - R);
  }
  pos.needsUpdate = true;
  return geo;
}

/** Makes a closed piece face outward (positive volume) by flipping its triangles if needed. */
function orient(geo: BufferGeometry): BufferGeometry {
  if (signedVolume(geo) >= 0) return geo;
  if (!geo.index) {
    const n = geo.getAttribute('position').count;
    geo.setIndex(Array.from({ length: n }, (_, i) => i));
  }
  const idx = geo.index!;
  for (let t = 0; t < idx.count; t += 3) {
    const b = idx.getX(t + 1);
    idx.setX(t + 1, idx.getX(t + 2));
    idx.setX(t + 2, b);
  }
  idx.needsUpdate = true;
  return geo;
}

function bounds(pieces: BufferGeometry[]): Box3 {
  const bb = new Box3();
  for (const g of pieces) {
    g.computeBoundingBox();
    if (g.boundingBox) bb.union(g.boundingBox);
  }
  return bb;
}

// ---------- shared builders ----------

/** Temple arms of glasses: from the frame's outer edge back to the ears along the sides of the head. */
function templeArms(outerX: number, y: number, frontZ: number): BufferGeometry[] {
  const armX = 0.645;
  const out: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const w = Math.abs(armX - outerX) + 0.04;
    out.push(box(w, 0.04, 0.03, [(side * (armX + outerX)) / 2, y, frontZ]));
    const len = frontZ + 0.7;
    out.push(box(0.03, 0.04, len, [side * armX, y, frontZ - len / 2]));
  }
  return out;
}

/** A ribbon bow lying in the XY plane (facing +z): loops on both sides, a knot and optional tails. */
function bowPieces(width: number, loops: number, lift: number, tailLen: number, tailSpread: number, depth: number): BufferGeometry[] {
  const pieces: BufferGeometry[] = [];
  const knot = width * 0.12;
  for (const side of [-1, 1]) {
    for (let l = 0; l < loops; l++) {
      const k = 1 - 0.22 * l;
      const len = (width / 2) * 0.92 * k;
      const lobe = ellipsoid(len / 2, width * 0.17 * k, depth / 2);
      lobe.translate(side * (len / 2 + knot * 0.4), 0, -l * depth * 0.4);
      lobe.rotateZ(side * (lift * 0.7 - l * 0.45));
      pieces.push(lobe);
    }
    if (tailLen > 0.04) {
      const tw = Math.max(0.05, width * 0.16);
      const tail = new BoxGeometry(tw, tailLen, depth * 0.55, 1, 3, 1);
      tail.translate(0, -tailLen / 2, -depth * 0.3);
      tail.rotateZ(side * (0.12 + tailSpread * 0.5));
      pieces.push(tail);
    }
  }
  pieces.push(ellipsoid(knot, knot * 1.15, depth * 0.6, 12, 8));
  return pieces;
}

// ---------- the kinds ----------

const D = (size: number, curve: number, count: number, thickness: number, position: Vec3Tuple, colorRole: ColorRole = 'primary', material: AccessoryPart['material'] = 'matte') => ({
  size,
  curve,
  count,
  thickness,
  position,
  colorRole,
  material,
});

export const ITEM_KINDS: Record<ItemPartKind, ItemKindSpec> = {
  'glasses-round': { label: 'Round glasses', icon: '👓', category: 'Face', attachment: 'FaceFrontAttachment', sliders: { size: 'Lens size', curve: 'Oval', thickness: 'Frame' }, defaults: D(1.4, 0, 1, 0.2, [0, 0, 0], 'secondary', 'metal'), faceted: false },
  'glasses-square': { label: 'Square glasses', icon: '🤓', category: 'Face', attachment: 'FaceFrontAttachment', sliders: { size: 'Lens width', curve: 'Lens height', thickness: 'Frame' }, defaults: D(1.4, 0.55, 1, 0.25, [0, 0, 0], 'secondary', 'gloss'), faceted: true },
  'shades-visor': { label: 'Visor shades', icon: '🕶️', category: 'Face', attachment: 'FaceFrontAttachment', sliders: { size: 'Width', curve: 'Wrap', thickness: 'Height' }, defaults: D(1.4, 0.5, 1, 0.25, [0, 0, 0], 'accent', 'gloss'), faceted: true },
  'eye-patch': { label: 'Eye patch', icon: '🏴‍☠️', category: 'Face', attachment: 'FaceFrontAttachment', sliders: { size: 'Patch size', curve: 'Strap tilt', thickness: 'Depth' }, defaults: D(1.4, 0.6, 1, 0.2, [-0.22, 0.1, 0.02], 'secondary'), faceted: false },
  earrings: { label: 'Earrings', icon: '💍', category: 'Face', attachment: 'FaceFrontAttachment', sliders: { size: 'Hoop size', curve: 'Pearl drop', count: 'Ear cuffs', thickness: 'Thickness' }, countRange: [1, 3], defaults: D(1, 0, 1, 0.2, [0, 0, 0], 'accent', 'metal'), faceted: false },
  headphones: { label: 'Headphones', icon: '🎧', category: 'Headwear', attachment: 'HatAttachment', sliders: { size: 'Cup size', curve: 'Band width', thickness: 'Cup depth' }, defaults: D(1.4, 0.4, 1, 0.3, [0, 0, 0]), faceted: true },
  bow: { label: 'Bow', icon: '🎀', category: 'Hair clips', attachment: 'HairAttachment', sliders: { size: 'Width', curve: 'Lift', count: 'Loops', thickness: 'Tails' }, countRange: [1, 2], defaults: D(1.4, 0.35, 1, 0.02, [0, 0, -0.62], 'accent', 'gloss'), faceted: false },
  'ribbon-tie': { label: 'Ribbon tie', icon: '🎗️', category: 'Neck', attachment: 'NeckAttachment', sliders: { size: 'Bow width', curve: 'Tail spread', count: 'Loops', thickness: 'Tail length' }, countRange: [1, 2], defaults: D(1.2, 0.3, 1, 0.3, [0, -0.16, 0.57], 'accent'), faceted: false },
  necktie: { label: 'Tie', icon: '👔', category: 'Neck', attachment: 'NeckAttachment', sliders: { size: 'Length', curve: 'Width', thickness: 'Thickness' }, defaults: D(1.4, 0.4, 1, 0.2, [0, 0, 0.54], 'accent'), faceted: true },
  necklace: { label: 'Chain + pendant', icon: '📿', category: 'Neck', attachment: 'NeckAttachment', sliders: { size: 'Pendant size', curve: 'Drop', count: 'Pendant style', thickness: 'Chain' }, countRange: [1, 3], defaults: D(1.2, 0.5, 1, 0.15, [0, 0, 0], 'accent', 'metal'), faceted: true },
  scarf: { label: 'Scarf', icon: '🧣', category: 'Neck', attachment: 'NeckAttachment', sliders: { size: 'Puff', curve: 'Tail length', count: 'Tails', thickness: 'Tail width' }, countRange: [1, 2], defaults: D(1.4, 0.5, 1, 0.3, [0, 0, 0]), faceted: false },
  bandana: { label: 'Bandana', icon: '🤠', category: 'Face', attachment: 'FaceFrontAttachment', sliders: { size: 'Width', curve: 'Wrap', thickness: 'Point length' }, defaults: D(1.4, 0.5, 1, 0.3, [0, -0.18, 0.03], 'secondary'), faceted: true },
  'back-sword': { label: 'Back sword', icon: '🗡️', category: 'Back', attachment: 'BodyBackAttachment', sliders: { size: 'Length', curve: 'Tilt', thickness: 'Width' }, defaults: D(1.6, 0.6, 1, 0.3, [0, 0, -0.18], 'secondary', 'metal'), faceted: true, centreX: true },
  'back-shield': { label: 'Back shield', icon: '🛡️', category: 'Back', attachment: 'BodyBackAttachment', sliders: { size: 'Size', curve: 'Dome / boss', count: 'Style', thickness: 'Rim' }, countRange: [1, 3], defaults: D(1.4, 0.5, 1, 0.3, [0, 0.1, -0.12], 'primary', 'metal'), faceted: true },
  'back-guitar': { label: 'Back guitar', icon: '🎸', category: 'Back', attachment: 'BodyBackAttachment', sliders: { size: 'Length', curve: 'Tilt', count: 'Tuning pegs', thickness: 'Body depth' }, countRange: [2, 4], defaults: D(1.4, 0.6, 3, 0.25, [0, 0, -0.2], 'primary', 'gloss'), faceted: true, centreX: true },
  quiver: { label: 'Quiver', icon: '🏹', category: 'Back', attachment: 'BodyBackAttachment', sliders: { size: 'Length', curve: 'Tilt', count: 'Arrows', thickness: 'Width' }, countRange: [2, 8], defaults: D(1.4, 0.5, 5, 0.3, [0, 0.1, -0.28], 'secondary'), faceted: true, centreX: true },
  'top-hat': { label: 'Top hat', icon: '🎩', category: 'Headwear', attachment: 'HatAttachment', sliders: { size: 'Width', curve: 'Height', thickness: 'Brim' }, defaults: D(1, 0.45, 1, 0.25, [0, -0.03, 0]), faceted: true },
  'cowboy-hat': { label: 'Ranch hat', icon: '🤠', category: 'Headwear', attachment: 'HatAttachment', sliders: { size: 'Width', curve: 'Brim curl', thickness: 'Brim' }, defaults: D(1, 0.5, 1, 0.3, [0, -0.03, 0], 'primary'), faceted: true },
  beret: { label: 'Beret', icon: '🎨', category: 'Headwear', attachment: 'HatAttachment', sliders: { size: 'Width', curve: 'Tilt', thickness: 'Puff' }, defaults: D(1.2, 0.4, 1, 0.3, [0, -0.04, 0]), faceted: false, centreX: true },
  'bucket-hat': { label: 'Bucket hat', icon: '👒', category: 'Headwear', attachment: 'HatAttachment', sliders: { size: 'Width', curve: 'Crown height', thickness: 'Brim' }, defaults: D(1, 0.5, 1, 0.3, [0, -0.06, 0]), faceted: true },
  hood: { label: 'Hood', icon: '🧥', category: 'Headwear', attachment: 'HatAttachment', sliders: { size: 'Size', curve: 'Reach', thickness: 'Thickness' }, defaults: D(1, 0.4, 1, 0.25, [0, 0, 0]), faceted: false },
  'orbit-crown': { label: 'Orbit crown', icon: '💫', category: 'Headwear', attachment: 'HatAttachment', sliders: { size: 'Radius', curve: 'Tilt', count: 'Gems', thickness: 'Gem size' }, countRange: [3, 10], defaults: D(1, 0.3, 6, 0.25, [0, -0.3, 0], 'accent', 'gloss'), faceted: true },
  barrette: { label: 'Barrette', icon: '📎', category: 'Hair clips', attachment: 'HairAttachment', sliders: { size: 'Length', curve: 'Angle', count: 'Clips', thickness: 'Width' }, countRange: [1, 4], defaults: D(1.4, 0.65, 2, 0.25, [0.6, -0.3, 0.15], 'accent', 'gloss'), faceted: true },
  'flower-clip': { label: 'Flower clip', icon: '🌸', category: 'Hair clips', attachment: 'HairAttachment', sliders: { size: 'Flower size', curve: 'Cup', count: 'Petals', thickness: 'Petal depth' }, countRange: [4, 8], defaults: D(1.2, 0.3, 5, 0.2, [0.6, -0.15, 0.2], 'accent'), faceted: false },
};

/** Builders in the part's own space; `n` is the clamped count. */
const BUILD: Record<ItemPartKind, (p: AccessoryPart, n: number) => BufferGeometry[]> = {
  'glasses-round': (p) => {
    const R = lerp(0.12, 0.28, ns(p));
    const t = lerp(0.012, 0.045, nt(p));
    const oval = 1 - 0.35 * p.curve;
    const cx = R + 0.07;
    const y = 0.1;
    const pieces: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      pieces.push(at(new TorusGeometry(R, t, 6, 24).scale(1, oval, 1), [side * cx, y, 0.06]));
      pieces.push(at(cyl(R, R, 0.012, 24).rotateX(Math.PI / 2).scale(1, oval, 1), [side * cx, y, 0.06]));
    }
    const inner = cx - R * 0.95;
    const bridge = Array.from({ length: 7 }, (_, i) => {
      const u = i / 6;
      return new Vector3(lerp(-inner, inner, u), y + R * oval * 0.3 + 0.04 * Math.sin(Math.PI * u), 0.06);
    });
    pieces.push(tube(bridge, Math.max(0.01, t * 0.8), 8, false));
    pieces.push(...templeArms(cx + R, y, 0.06));
    return pieces;
  },
  'glasses-square': (p) => {
    const W = lerp(0.24, 0.52, ns(p));
    const H = W * lerp(0.45, 0.9, p.curve);
    const f = Math.min(H * 0.3, lerp(0.02, 0.07, nt(p)));
    const cx = W / 2 + 0.05;
    const y = 0.1;
    const pieces: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      pieces.push(at(extrude(rectShape(W, H, f), 0.045), [side * cx, y, 0.06]));
      pieces.push(box(W - f, H - f, 0.012, [side * cx, y, 0.06]));
    }
    pieces.push(box(0.1 + f, f, 0.03, [0, y + H / 2 - f / 2, 0.06]));
    pieces.push(...templeArms(cx + W / 2, y + H / 2 - f / 2, 0.06));
    return pieces;
  },
  'shades-visor': (p) => {
    const W = lerp(1.15, 1.5, ns(p));
    const H = lerp(0.16, 0.42, nt(p));
    const amount = 0.3 + 0.5 * p.curve;
    const lens = wrapX(new BoxGeometry(W, H, 0.05, 20, 1, 1), W, amount);
    const y = 0.12;
    const z = 0.08;
    const theta = amount * Math.PI * 0.9;
    const R = W / theta;
    const endX = R * Math.sin(theta / 2);
    const endZ = R * Math.cos(theta / 2) - R + z;
    const pieces: BufferGeometry[] = [at(lens, [0, y, z])];
    const armX = Math.max(0.645, endX - 0.02);
    for (const side of [-1, 1]) {
      pieces.push(box(Math.abs(armX - endX) + 0.05, 0.05, 0.04, [(side * (armX + endX)) / 2, y + H / 2 - 0.04, endZ]));
      const len = endZ + 0.7;
      pieces.push(box(0.03, 0.04, len, [side * armX, y + H / 2 - 0.04, endZ - len / 2]));
    }
    return pieces;
  },
  'eye-patch': (p) => {
    const r = lerp(0.1, 0.24, ns(p));
    const depth = lerp(0.025, 0.1, nt(p));
    const dome: [number, number][] = [[0, 0]];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      dome.push([i === 6 ? 0 : r * Math.cos(a), depth * Math.sin(a)]);
    }
    const patch = lathe(dome, 20).rotateX(Math.PI / 2).scale(1, 0.85, 1);
    patch.translate(0, 0, 0.01);
    // The strap hugs the head (centre at 0.22, -0.1, -0.62 from the patch) round the front and sides, tilted through the
    // patch, and ends behind the ears (a full loop wouldn't fit the Face size box, which reaches 1 stud behind the face).
    const tilt = (p.curve - 0.5) * 1.1;
    const hc = new Vector3(0.22, -0.1, -0.62);
    const e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.35;
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), tilt);
    const pts: Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = lerp(-0.1, Math.PI + 0.1, i / 40);
      pts.push(new Vector3(hc.x + 0.645 * e(Math.cos(a)), 0, hc.z + 0.645 * e(Math.sin(a))).applyQuaternion(q));
    }
    return [patch, tube(pts, 0.018, 6, false)];
  },
  earrings: (p, n) => {
    const R = lerp(0.05, 0.2, ns(p));
    const t = lerp(0.01, 0.035, nt(p));
    const pieces: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const x = side * (0.6 + t + 0.01);
      pieces.push(at(new TorusGeometry(R, t, 6, 20), [x, -0.15 - R, -0.6], [0, Math.PI / 2, 0]));
      for (let k = 1; k < n; k++) pieces.push(at(new TorusGeometry(0.05, Math.min(t, 0.02), 6, 14), [x, -0.12 + 0.12 * k, -0.68], [0, Math.PI / 2, 0]));
      if (p.curve > 0.02) {
        const pr = lerp(0.02, 0.08, p.curve);
        pieces.push(sphere(pr, [x, -0.15 - 2 * R - pr * 0.6, -0.6], 10, 8));
      }
    }
    return pieces;
  },
  headphones: (p) => {
    const cupR = lerp(0.16, 0.34, ns(p));
    const cupD = lerp(0.08, 0.26, nt(p));
    const br = lerp(0.03, 0.08, p.curve);
    const A = 0.6 + cupD / 2;
    const yc = -0.6 + cupR * 0.5;
    const B = 0.08 + br - yc;
    const band = Array.from({ length: 25 }, (_, i) => {
      const a = (i / 24) * Math.PI;
      return new Vector3(A * Math.cos(a), yc + B * Math.sin(a), 0);
    });
    const pieces: BufferGeometry[] = [tube(band, br, 10, false)];
    for (const side of [-1, 1]) {
      pieces.push(at(cyl(cupR, cupR, cupD, 20), [side * (0.6 + cupD / 2 + 0.005), -0.6, 0], [0, 0, Math.PI / 2]));
      pieces.push(at(cyl(cupR * 0.7, cupR * 0.75, 0.05, 20), [side * (0.6 + cupD + 0.02), -0.6, 0], [0, 0, Math.PI / 2]));
    }
    return pieces;
  },
  bow: (p, n) => bowPieces(lerp(0.4, 1.3, ns(p)), n, p.curve, lerp(0, 0.8, nt(p)), 0.2, lerp(0.08, 0.16, ns(p))),
  'ribbon-tie': (p, n) => bowPieces(lerp(0.25, 0.7, ns(p)), n, 0.15, lerp(0.15, 0.9, nt(p)), p.curve, 0.06),
  necktie: (p) => {
    const len = lerp(0.6, 1.4, ns(p));
    const w = lerp(0.14, 0.34, p.curve);
    const t = lerp(0.025, 0.07, nt(p));
    const knot = extrude(
      polyShape([
        [-w * 0.28, -0.16],
        [w * 0.28, -0.16],
        [w * 0.45, 0],
        [-w * 0.45, 0],
      ]),
      t * 1.3,
    );
    const blade = extrude(
      polyShape([
        [0, -len],
        [w / 2, -len + w * 0.45],
        [w * 0.3, -0.13],
        [-w * 0.3, -0.13],
        [-w / 2, -len + w * 0.45],
      ]),
      t,
    );
    return [knot, blade];
  },
  necklace: (p, n) => {
    const tr = lerp(0.015, 0.055, nt(p));
    const drop = lerp(0.15, 0.8, p.curve);
    const ps = lerp(0.06, 0.24, ns(p));
    const zf = 0.5 + tr + 0.02;
    const xs = 0.62;
    const rz = zf + 0.64;
    const path: Vector3[] = [];
    for (let i = 0; i < 22; i++) {
      const u = i / 22;
      path.push(new Vector3(xs * Math.cos(Math.PI * u), tr - drop * Math.sin(Math.PI * u), zf));
    }
    for (let i = 0; i < 22; i++) {
      const v = i / 22;
      path.push(new Vector3(-xs * Math.cos(Math.PI * v), tr, zf - rz * Math.sin(Math.PI * v)));
    }
    const pieces: BufferGeometry[] = [tube(path, tr, 10, true)];
    const py = tr - drop - tr - ps * 0.5;
    if (n === 1) pieces.push(at(cyl(ps * 0.5, ps * 0.5, 0.04, 20), [0, py + 0.01, zf], [Math.PI / 2, 0, 0]));
    else if (n === 2) pieces.push(at(gem(ps * 0.45, ps * 1.2, 4).scale(1, 1, 0.5), [0, py - ps * 0.1, zf]));
    else {
      const s = ps * 0.5;
      const heart = new Shape();
      heart.moveTo(0, -s);
      heart.bezierCurveTo(s * 0.4, -s * 0.5, s, -s * 0.1, s, s * 0.35);
      heart.bezierCurveTo(s, s * 0.8, s * 0.35, s * 0.95, 0, s * 0.55);
      heart.bezierCurveTo(-s * 0.35, s * 0.95, -s, s * 0.8, -s, s * 0.35);
      heart.bezierCurveTo(-s, -s * 0.1, -s * 0.4, -s * 0.5, 0, -s);
      pieces.push(at(extrude(heart, 0.05, 6), [0, py + s * 0.4, zf]));
    }
    return pieces;
  },
  scarf: (p, n) => {
    const puff = lerp(0.12, 0.3, ns(p));
    const rc = 0.62 + puff;
    const yc = puff * 0.8;
    const prof: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * TAU;
      prof.push([rc - puff * Math.cos(a), yc - puff * 0.8 * Math.sin(a)]);
    }
    prof[16] = prof[0]!;
    const ring = lathe(prof, 24).scale(1, 1, 0.88);
    const pieces: BufferGeometry[] = [ring];
    const len = lerp(0.3, 1.1, p.curve);
    const w = lerp(0.18, 0.4, nt(p));
    const d = puff * 0.55;
    for (let k = 0; k < n; k++) {
      const tail = new BoxGeometry(w, len, d, 1, 3, 1);
      tail.translate(0, -len / 2, 0);
      pieces.push(at(tail, [k ? -0.05 : 0.25, yc, 0.5 + d / 2 + 0.03 + k * 0.03], [0, 0, k ? -0.12 : 0.08]));
    }
    return pieces;
  },
  bandana: (p) => {
    const W = lerp(1.1, 1.45, ns(p));
    const depth = lerp(0.3, 0.72, nt(p));
    const g = new BoxGeometry(W, depth, 0.04, 20, 6, 1);
    const pos = g.getAttribute('position');
    const top = depth / 2;
    for (let i = 0; i < pos.count; i++) {
      const f = Math.min(1, Math.abs(pos.getX(i)) / (W / 2));
      pos.setY(i, top - (top - pos.getY(i)) * Math.max(0.15, 1 - f) - top);
    }
    return [wrapX(g, W, 0.4 + 0.45 * p.curve)];
  },
  'back-sword': (p) => {
    const L = lerp(1.5, 3.2, ns(p));
    const w = lerp(0.12, 0.3, nt(p));
    const sheathL = L * 0.68;
    const gripL = L * 0.2;
    const d = w * 0.45;
    const sheath = extrude(
      polyShape([
        [0, 0],
        [w * 0.32, w * 0.25],
        [w / 2, w * 0.7],
        [w / 2, sheathL],
        [-w / 2, sheathL],
        [-w / 2, w * 0.7],
        [-w * 0.32, w * 0.25],
      ]),
      d,
    );
    const pieces: BufferGeometry[] = [
      sheath,
      box(w * 1.15, 0.08, d * 1.25, [0, sheathL - 0.06, 0]),
      box(w * 1.12, 0.06, d * 1.2, [0, sheathL * 0.35, 0]),
      box(w * 2.4, 0.08, d * 1.1, [0, sheathL + 0.04, 0]),
      at(cyl(w * 0.17, w * 0.2, gripL, 10), [0, sheathL + 0.08 + gripL / 2, 0]),
      sphere(w * 0.27, [0, sheathL + 0.08 + gripL + w * 0.15, 0], 10, 8),
    ];
    for (const side of [-1, 1]) pieces.push(at(gem(0.05, 0.14, 4), [side * w * 1.25, sheathL + 0.04, 0], [0, 0, Math.PI / 2]));
    const tilt = lerp(0, 0.85, p.curve);
    for (const g of pieces) g.translate(0, -L / 2, 0).rotateZ(tilt);
    return pieces;
  },
  'back-shield': (p, n) => {
    const R = lerp(0.5, 1.2, ns(p));
    const t = lerp(0.04, 0.12, nt(p));
    const pieces: BufferGeometry[] = [];
    if (n === 1) {
      const h = t + p.curve * R * 0.3;
      const prof: [number, number][] = [
        [0, 0],
        [R, 0],
        [R, t],
      ];
      for (let i = 1; i <= 6; i++) {
        const a = (i / 6) * (Math.PI / 2);
        prof.push([i === 6 ? 0 : R * 0.96 * Math.cos(a), t + (h - t) * Math.sin(a)]);
      }
      pieces.push(lathe(prof, 24));
      pieces.push(lathe(ringProfile(R * 0.9, R * 1.02, 0, t * 1.4), 24));
      const boss = R * lerp(0.1, 0.24, p.curve);
      pieces.push(
        at(
          lathe(
            [
              [0, 0],
              [boss, 0],
              [boss * 0.8, boss * 0.5],
              [0, boss * 0.7],
            ],
            16,
          ),
          [0, h - 0.01, 0],
        ),
      );
    } else {
      const H = R * 2;
      const hw = R * 0.85;
      const shape =
        n === 2
          ? (() => {
              const s = new Shape();
              s.moveTo(-hw, H * 0.42);
              s.lineTo(hw, H * 0.42);
              s.lineTo(hw, 0);
              s.quadraticCurveTo(hw * 0.9, -H * 0.4, 0, -H * 0.58);
              s.quadraticCurveTo(-hw * 0.9, -H * 0.4, -hw, 0);
              s.closePath();
              return s;
            })()
          : polyShape(Array.from({ length: 6 }, (_, i) => [R * Math.cos((i / 6) * TAU + Math.PI / 2), R * Math.sin((i / 6) * TAU + Math.PI / 2)] as [number, number]));
      // The plate stands in XY, its front facing away from the back (-z).
      const plate = extrude(shape, t, 10).translate(0, 0, -t / 2);
      const boss = R * lerp(0.12, 0.3, p.curve);
      const knob = lathe(
        [
          [0, 0],
          [boss, 0],
          [boss * 0.8, boss * 0.5],
          [0, boss * 0.7],
        ],
        16,
      );
      return [plate, knob.rotateX(-Math.PI / 2).translate(0, 0, -t + 0.01)];
    }
    // The round shield is built facing +y; turn it to face away from the back (-z).
    for (const g of pieces) g.rotateX(-Math.PI / 2);
    return pieces;
  },
  'back-guitar': (p, n) => {
    const L = lerp(1.6, 3.2, ns(p));
    const bd = lerp(0.08, 0.28, nt(p));
    const Lb = L * 0.42;
    const Wb = Lb * 0.74;
    const outline: [number, number][] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      const yy = (Lb / 2) * Math.cos(a);
      let x = (Wb / 2) * Math.sin(a);
      x *= 1 - 0.2 * Math.exp(-(((yy - 0.08 * Lb) / (0.16 * Lb)) ** 2));
      if (yy < 0) x *= 1 + 0.1 * (-yy / (Lb / 2));
      const horn = Math.max(0, Math.cos(a)) ** 6 * (x > 0 ? 0.12 : 0.05) * Lb * Math.abs(Math.sin(a)) * 2.5;
      outline.push([x, yy + Lb / 2 + horn]);
    }
    const body = extrude(polyShape(outline), bd, 4);
    const neckL = L * 0.46;
    const pieces: BufferGeometry[] = [
      body,
      box(0.12, neckL, bd * 0.45, [0, Lb * 0.85 + neckL / 2, bd * 0.2]),
      box(0.22, L * 0.12, bd * 0.4, [0, Lb * 0.85 + neckL + L * 0.06, bd * 0.15]),
      box(0.32, 0.06, 0.05, [0, Lb * 0.28, bd / 2 + 0.02]),
    ];
    const top = Lb * 0.85 + neckL;
    for (const side of [-1, 1]) {
      for (let k = 0; k < n; k++) pieces.push(at(cyl(0.025, 0.025, 0.1, 6), [side * 0.14, top + ((k + 0.5) / n) * L * 0.1, bd * 0.15], [0, 0, Math.PI / 2]));
    }
    const tilt = -lerp(0, 0.85, p.curve);
    // Built facing +z; turned so its face points away from the body, then tilted across the back.
    for (const g of pieces) g.rotateY(Math.PI).translate(0, -L / 2, 0).rotateZ(tilt);
    return pieces;
  },
  quiver: (p, n) => {
    const L = lerp(1.1, 2.2, ns(p));
    const r = lerp(0.12, 0.27, nt(p));
    const pieces: BufferGeometry[] = [
      lathe(
        [
          [0, 0],
          [r * 0.85, 0],
          [r, 0.06],
          [r, L - 0.08],
          [r * 1.1, L - 0.08],
          [r * 1.1, L],
          [0, L],
        ],
        16,
      ),
      lathe(ringProfile(r * 0.97, r * 1.1, L * 0.3, L * 0.3 + 0.07), 16),
    ];
    const shaftL = 0.45 + L * 0.15;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.3;
      const px = r * 0.55 * Math.cos(a);
      const pz = r * 0.55 * Math.sin(a);
      const lean: Vec3Tuple = [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12];
      const shaft = cyl(0.018, 0.018, shaftL, 6).translate(0, shaftL / 2, 0);
      const f1 = box(0.12, 0.16, 0.01, [0, shaftL - 0.1, 0]);
      const f2 = box(0.01, 0.16, 0.12, [0, shaftL - 0.1, 0]);
      for (const g of [shaft, f1, f2]) pieces.push(at(g, [px, L - 0.2, pz], lean));
    }
    const tilt = lerp(0, 0.8, p.curve);
    for (const g of pieces) g.translate(0, -L / 2, 0).rotateZ(tilt);
    return pieces;
  },
  'top-hat': (p) => {
    const cr = lerp(0.62, 0.85, ns(p));
    const H = lerp(0.45, 1.5, p.curve);
    const brim = lerp(0.1, 0.42, nt(p));
    return [
      lathe(
        [
          [0, 0],
          [cr + brim, 0],
          [cr + brim, 0.05],
          [cr, 0.05],
          [cr * 1.04, H],
          [0, H],
        ],
        24,
      ),
      lathe(ringProfile(cr * 0.995, cr * 1.03 + 0.012, 0.05, 0.05 + H * 0.2), 24),
    ];
  },
  'cowboy-hat': (p) => {
    const cr = lerp(0.6, 0.8, ns(p));
    const H = cr * 0.85;
    const bw = lerp(0.25, 0.65, nt(p));
    const curl = p.curve;
    const crown = lathe(
      [
        [0, 0],
        [cr + bw, 0],
        [cr + bw, 0.05],
        [cr, 0.05],
        [cr * 0.93, H * 0.82],
        [cr * 0.72, H],
        [0, H * 0.97],
      ],
      32,
    );
    const pos = crown.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      let y = pos.getY(i);
      const rho = Math.hypot(x, z);
      if (rho > cr + 0.005) {
        const f = (rho - cr) / bw;
        y += curl * 0.5 * f * f * (x / rho) ** 2 - 0.05 * curl * f * (z / rho) ** 2;
      }
      if (y > H * 0.7) y -= 0.14 * H * Math.exp(-((x / (0.3 * cr)) ** 2)) * ((y - H * 0.7) / (H * 0.3));
      pos.setY(i, y);
    }
    return [crown, lathe(ringProfile(cr * 0.985, cr * 1.0 + 0.02, 0.05, 0.05 + H * 0.16), 32)];
  },
  beret: (p) => {
    const r = lerp(0.65, 0.98, ns(p));
    const puff = lerp(0.16, 0.38, nt(p));
    const tilt = p.curve * 0.35;
    const body = lathe(
      [
        [0, 0],
        [0.62, 0],
        [0.64, 0.06],
        [r, puff * 0.55],
        [r * 0.9, puff * 0.85],
        [r * 0.5, puff],
        [0, puff * 1.02],
      ],
      24,
    );
    const stalk = cyl(0.03, 0.04, 0.1, 8).translate(0, puff + 0.04, 0);
    return [body.rotateZ(tilt), stalk.rotateZ(tilt)];
  },
  'bucket-hat': (p) => {
    const cr = lerp(0.62, 0.8, ns(p));
    const H = lerp(0.3, 0.62, p.curve);
    const brim = lerp(0.15, 0.48, nt(p));
    const drop = brim * 0.45;
    return [
      lathe(
        [
          [0, 0],
          [cr, 0],
          [cr + brim, -drop],
          [cr + brim, -drop + 0.05],
          [cr + 0.01, 0.06],
          [cr * 0.94, H],
          [0, H],
        ],
        24,
      ),
      lathe(ringProfile(cr * 0.985, cr * 1.0 + 0.02, 0.05, 0.05 + H * 0.2), 24),
    ];
  },
  hood: (p) => {
    const Ri = lerp(1.06, 1.24, ns(p));
    const Ro = Ri + lerp(0.05, 0.16, nt(p));
    const c = lerp(0, 0.35, p.curve);
    const prof: [number, number][] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      prof.push([i === 0 ? 0 : Ri * Math.sin(a), c + Ri * Math.cos(a)]);
    }
    prof.push([Ri, 0], [Ro, 0]);
    for (let i = 6; i >= 0; i--) {
      const a = (i / 6) * (Math.PI / 2);
      prof.push([i === 0 ? 0 : Ro * Math.sin(a), c + Ro * Math.cos(a)]);
    }
    // Axis up and back, so the opening faces forward and down around the face; centred on the head.
    return [lathe(prof, 24).rotateX(-0.95).translate(0, -0.6, 0)];
  },
  'orbit-crown': (p, n) => {
    const R = lerp(0.95, 1.3, ns(p));
    const g = lerp(0.07, 0.2, nt(p));
    const tilt = p.curve * 0.5;
    const pieces: BufferGeometry[] = [new TorusGeometry(R, 0.02, 6, 48).rotateX(Math.PI / 2)];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      pieces.push(at(gem(g * 0.55, g * 2, 6), [R * Math.sin(a), 0, R * Math.cos(a)]));
    }
    for (const x of pieces) x.rotateX(tilt);
    return pieces;
  },
  barrette: (p, n) => {
    const len = lerp(0.2, 0.55, ns(p));
    const w = lerp(0.05, 0.13, nt(p));
    const angle = (p.curve - 0.5) * 1.4;
    const pieces: BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const y = (i - (n - 1) / 2) * (w + 0.06);
      const clip = extrude(stadium(len, w), 0.035).rotateY(Math.PI / 2);
      clip.translate(0.0175, y, 0);
      const bead = sphere(w * 0.4, [0.035 + w * 0.12, y, 0], 10, 6);
      for (const g of [clip, bead]) pieces.push(g.rotateX(angle));
    }
    return pieces;
  },
  'flower-clip': (p, n) => {
    const r = lerp(0.1, 0.3, ns(p));
    const pt = lerp(0.02, 0.07, nt(p));
    const cup = p.curve * 0.8;
    const pieces: BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const petal = ellipsoid(r * 0.5, r * Math.min(0.3, 1.6 / n), pt, 12, 8);
      petal.translate(r * 0.5, 0, 0).rotateY(-cup).rotateZ(a);
      pieces.push(petal);
    }
    pieces.push(ellipsoid(r * 0.28, r * 0.28, Math.max(pt * 1.2, r * 0.16), 12, 8).translate(0, 0, pt * 0.6));
    // Built facing +z; turned to face out from the side of the head (+x).
    for (const g of pieces) g.rotateY(Math.PI / 2).translate(pt, 0, 0);
    return pieces;
  },
};

const MARGIN = 0.03;

/**
 * The item's pieces in part space: each closed and facing outward, re-centred if needed, and scaled towards the part
 * origin so that, at the default position, the whole item fits its suggested attachment's size box.
 */
export function buildItemPieces(p: AccessoryPart & { kind: ItemPartKind }, n: number): BufferGeometry[] {
  const spec = ITEM_KINDS[p.kind];
  const pieces = BUILD[p.kind](p, n).map(orient);
  let bb = bounds(pieces);
  if (spec.centreX) {
    const dx = -(bb.min.x + bb.max.x) / 2;
    for (const g of pieces) g.translate(dx, 0, 0);
    bb = bounds(pieces);
  }
  const box = ATTACHMENTS[spec.attachment].box;
  const o = spec.defaults.position;
  let s = 1;
  (['x', 'y', 'z'] as const).forEach((axis, k) => {
    const lo = box[axis][0] - o[k]! + MARGIN;
    const hi = box[axis][1] - o[k]! - MARGIN;
    if (bb.max[axis] > hi && bb.max[axis] > 0) s = Math.min(s, hi / bb.max[axis]);
    if (bb.min[axis] < lo && bb.min[axis] < 0) s = Math.min(s, lo / bb.min[axis]);
  });
  if (s < 1) for (const g of pieces) g.scale(s, s, s);
  return pieces;
}
