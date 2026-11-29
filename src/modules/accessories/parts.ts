import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  Euler,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { newId, type AccessoryAttachment, type AccessoryPart, type AccessoryPartKind, type ColorRole, type Vec3Tuple } from '../core/schema';

/**
 * Parametric accessory parts. Every shape is our own original geometry built from closed solids (lathes with both
 * profile ends on the axis, closed rings, cones, tori, boxes, extrusions), so each part is watertight as Roblox asks.
 * Units are studs. Pure math: no WebGL needed, so it runs in tests and for the export.
 */

type Slider = 'size' | 'curve' | 'count' | 'thickness';

export interface PartKindInfo {
  kind: AccessoryPartKind;
  label: string;
  icon: string;
  /** Labels of the shape sliders this kind uses (others are hidden). */
  sliders: Partial<Record<Slider, string>>;
  /** Allowed count range for this kind (within PART_RANGES.count). */
  countRange?: [number, number];
  defaults: Pick<AccessoryPart, 'size' | 'curve' | 'count' | 'thickness' | 'position' | 'rotation' | 'colorRole' | 'material'>;
}

const d = (
  size: number,
  curve: number,
  count: number,
  thickness: number,
  position: Vec3Tuple,
  colorRole: ColorRole = 'primary',
  material: AccessoryPart['material'] = 'matte',
  rotation: Vec3Tuple = [0, 0, 0],
): PartKindInfo['defaults'] => ({ size, curve, count, thickness, position, rotation, colorRole, material });

export const PART_KINDS: Record<AccessoryPartKind, PartKindInfo> = {
  cap: { kind: 'cap', label: 'Cap', icon: '🧢', sliders: { size: 'Width', curve: 'Crown height', thickness: 'Brim length' }, defaults: d(1.35, 0.45, 1, 0.3, [0, -0.4, 0]) },
  beanie: {
    kind: 'beanie',
    label: 'Beanie',
    icon: '🧶',
    sliders: { size: 'Width', curve: 'Height', count: 'Pompoms', thickness: 'Cuff' },
    countRange: [0, 1],
    defaults: d(1.35, 0.6, 1, 0.18, [0, -0.45, 0], 'primary', 'matte'),
  },
  crown: {
    kind: 'crown',
    label: 'Crown',
    icon: '👑',
    sliders: { size: 'Width', curve: 'Point height', count: 'Points', thickness: 'Band height' },
    countRange: [3, 12],
    defaults: d(1.1, 0.5, 5, 0.25, [0, -0.05, 0], 'accent', 'metal'),
  },
  horns: {
    kind: 'horns',
    label: 'Horns',
    icon: '😈',
    sliders: { size: 'Length', curve: 'Bend', count: 'Horns', thickness: 'Base width' },
    countRange: [1, 4],
    defaults: d(0.8, 0.5, 2, 0.16, [0, -0.1, 0.1], 'secondary', 'gloss'),
  },
  halo: { kind: 'halo', label: 'Halo', icon: '😇', sliders: { size: 'Width', curve: 'Tilt', thickness: 'Thickness' }, defaults: d(1.1, 0, 1, 0.06, [0, 0.55, 0], 'accent', 'emissive') },
  'cat-ears': { kind: 'cat-ears', label: 'Cat ears', icon: '🐱', sliders: { size: 'Height', curve: 'Tilt out', thickness: 'Width' }, defaults: d(0.5, 0.3, 1, 0.4, [0, -0.05, 0]) },
  visor: { kind: 'visor', label: 'Visor', icon: '🥽', sliders: { size: 'Width', curve: 'Wrap', thickness: 'Height' }, defaults: d(1.3, 0.6, 1, 0.35, [0, 0.1, 0.05], 'accent', 'gloss') },
  mask: { kind: 'mask', label: 'Mask', icon: '😷', sliders: { size: 'Width', curve: 'Wrap', thickness: 'Height' }, defaults: d(1.25, 0.6, 1, 0.45, [0, -0.3, 0.05], 'secondary') },
  wings: {
    kind: 'wings',
    label: 'Wings',
    icon: '🪽',
    sliders: { size: 'Span', curve: 'Spread', count: 'Feathers', thickness: 'Thickness' },
    countRange: [1, 8],
    defaults: d(2.2, 0.5, 4, 0.08, [0, 0.4, -0.15], 'secondary'),
  },
  backpack: {
    kind: 'backpack',
    label: 'Backpack',
    icon: '🎒',
    sliders: { size: 'Height', curve: 'Pocket size', count: 'Pockets', thickness: 'Depth' },
    countRange: [0, 3],
    defaults: d(1.5, 0.5, 1, 0.5, [0, 0, -0.27]),
  },
  tail: {
    kind: 'tail',
    label: 'Tail',
    icon: '🦊',
    sliders: { size: 'Length', curve: 'Curl', count: 'Smoothness', thickness: 'Thickness' },
    countRange: [3, 12],
    defaults: d(1.8, 0.5, 8, 0.22, [0, -0.3, -0.1], 'primary', 'matte', [-110, 0, 0]),
  },
  'shoulder-pads': {
    kind: 'shoulder-pads',
    label: 'Shoulder pad',
    icon: '🛡️',
    sliders: { size: 'Width', curve: 'Height', count: 'Layers', thickness: 'Thickness' },
    countRange: [1, 4],
    defaults: d(1.15, 0.5, 2, 0.1, [0, -0.1, 0], 'accent', 'metal'),
  },
};

/** Where each kind is usually worn; the first part of a new accessory moves the attachment there. */
export const SUGGESTED_ATTACHMENT: Record<AccessoryPartKind, AccessoryAttachment> = {
  cap: 'HatAttachment',
  beanie: 'HatAttachment',
  crown: 'HatAttachment',
  horns: 'HatAttachment',
  halo: 'HatAttachment',
  'cat-ears': 'HatAttachment',
  visor: 'FaceFrontAttachment',
  mask: 'FaceFrontAttachment',
  wings: 'BodyBackAttachment',
  backpack: 'BodyBackAttachment',
  tail: 'WaistBackAttachment',
  'shoulder-pads': 'LeftShoulderAttachment',
};

export const PART_KIND_LIST: PartKindInfo[] = Object.values(PART_KINDS);

export function clampCount(kind: AccessoryPartKind, count: number): number {
  const [lo, hi] = PART_KINDS[kind].countRange ?? [1, 1];
  return Math.min(hi, Math.max(lo, Math.round(count)));
}

export function createPart(kind: AccessoryPartKind, existing: AccessoryPart[] = []): AccessoryPart {
  const info = PART_KINDS[kind];
  const same = existing.filter((p) => p.kind === kind).length;
  return {
    id: newId(),
    name: same ? `${info.label} ${same + 1}` : info.label,
    kind,
    ...info.defaults,
    position: [...info.defaults.position],
    rotation: [...info.defaults.rotation],
    scale: 1,
    visible: true,
  };
}

// ---------- geometry helpers ----------

const SEG = 20;

/** Only position + normal, non-indexed, so every piece can be merged into one mesh. */
function clean(geo: BufferGeometry): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  g.clearGroups();
  if (g !== geo) geo.dispose();
  return g;
}

function combine(parts: BufferGeometry[]): BufferGeometry {
  const cleaned = parts.map(clean);
  if (cleaned.length === 1) return cleaned[0]!;
  const merged = mergeGeometries(cleaned, false);
  for (const g of cleaned) g.dispose();
  if (!merged) throw new Error('Couldn’t join the part’s pieces.');
  return merged;
}

/** Lathe around +Y. `profile` = [radius, y] points, bottom first; open ends must touch the axis (r = 0). */
function lathe(profile: [number, number][], segments = SEG): BufferGeometry {
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
}

/** Closed dome: flat bottom disc + quarter-ellipse up to the top. */
function domeProfile(radius: number, height: number, steps = 8): [number, number][] {
  const pts: [number, number][] = [
    [0, 0],
    [radius, 0],
  ];
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push([i === steps ? 0 : radius * Math.cos(a), height * Math.sin(a)]);
  }
  return pts;
}

/** Closed ring (rectangular cross-section) from r0 to r1, y0 to y1. */
function ringProfile(r0: number, r1: number, y0: number, y1: number): [number, number][] {
  return [
    [r0, y0],
    [r1, y0],
    [r1, y1],
    [r0, y1],
    [r0, y0],
  ];
}

/** Tapered closed limb along +Y (length L, base radius r), `steps` rings. */
function taperProfile(length: number, radius: number, steps: number, tipRadius = 0): [number, number][] {
  const pts: [number, number][] = [[0, 0]];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([Math.max(tipRadius, radius * (1 - t * (1 - tipRadius / Math.max(radius, 1e-6)))) * (1 - 0.15 * t * t), length * t]);
  }
  pts.push([0, length]);
  return pts;
}

/** Bends geometry that runs along +Y (0..length) into an arc towards +Z. `amount` 0..1 = straight..¾ circle. */
function bendY(geo: BufferGeometry, length: number, amount: number): BufferGeometry {
  const theta = amount * Math.PI * 1.5;
  if (theta < 1e-3) return geo;
  const R = length / theta;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = y / R;
    pos.setXYZ(i, pos.getX(i), (R - z) * Math.sin(a), R - (R - z) * Math.cos(a));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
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
  geo.computeVertexNormals();
  return geo;
}

function at(geo: BufferGeometry, pos: Vec3Tuple, rot: Vec3Tuple = [0, 0, 0]): BufferGeometry {
  const m = new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

function ellipseShape(length: number, width: number, steps = 14): Shape {
  const s = new Shape();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const x = (length / 2) * (1 - Math.cos(a));
    const y = (width / 2) * Math.sin(a) * (0.6 + 0.4 * (x / length));
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}

function extrude(shape: Shape, depth: number, curveSegments = 4): BufferGeometry {
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------- generators (part-local space: the part's origin, before position/rotation/scale) ----------

type Gen = (p: AccessoryPart) => BufferGeometry[];

const GENERATORS: Record<AccessoryPartKind, Gen> = {
  cap: (p) => {
    const r = p.size / 2;
    const h = r * (0.45 + p.curve * 0.75);
    const brimLen = 0.15 + p.thickness * 2;
    const brim = new Shape();
    brim.moveTo(-r * 0.95, 0);
    brim.absellipse(0, 0, r * 0.95, brimLen + r * 0.6, Math.PI, 0, true);
    brim.lineTo(-r * 0.95, 0);
    // The shape lies in XY; turn it flat (Y → +Z, the front).
    const brimGeo = at(extrude(brim, 0.05, 12), [0, 0.03, 0], [Math.PI / 2, 0, 0]);
    return [lathe(domeProfile(r, h)), brimGeo];
  },
  beanie: (p) => {
    const r = p.size / 2;
    const h = r * (0.6 + p.curve * 0.9);
    const cuff = Math.max(0.06, p.thickness);
    const pieces = [lathe(domeProfile(r, h)), lathe(ringProfile(r * 0.97, r * 1.06, 0, cuff))];
    if (p.count >= 1) pieces.push(at(new SphereGeometry(r * 0.28, 12, 8), [0, h + r * 0.2, 0]));
    return pieces;
  },
  crown: (p) => {
    const r = p.size / 2;
    const band = Math.max(0.05, p.thickness);
    const wall = Math.max(0.04, r * 0.08);
    const pieces = [lathe(ringProfile(r - wall, r, 0, band), 24)];
    const n = clampCount('crown', p.count);
    const pointH = 0.1 + p.curve * r * 1.2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const cone = new ConeGeometry(Math.min(r * 0.45, (Math.PI * r) / n), pointH, 8);
      pieces.push(at(cone, [Math.sin(a) * (r - wall / 2), band + pointH / 2 - 0.01, Math.cos(a) * (r - wall / 2)]));
    }
    return pieces;
  },
  horns: (p) => {
    const n = clampCount('horns', p.count);
    const pieces: BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const horn = bendY(lathe(taperProfile(p.size, p.thickness, 8), 10), p.size, p.curve * 0.6);
      // Spread the horns across the head; each leans outward on its side.
      const t = n === 1 ? 0 : i / (n - 1) - 0.5;
      const x = t * 0.9;
      pieces.push(at(horn, [x, 0, 0], [-0.35, 0, -t * 1.2]));
    }
    return pieces;
  },
  halo: (p) => [at(new TorusGeometry(p.size / 2, Math.max(0.02, p.thickness), 8, 32), [0, 0, 0], [Math.PI / 2 + p.curve * 0.6, 0, 0])],
  'cat-ears': (p) => {
    const w = 0.15 + p.thickness * 0.6;
    const pieces: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const ear = new ConeGeometry(w / 2, p.size, 4);
      ear.scale(1, 1, 0.45);
      pieces.push(at(ear, [side * 0.38, p.size / 2, 0], [0, 0, -side * (0.1 + p.curve * 0.6)]));
    }
    return pieces;
  },
  visor: (p) => [wrapX(new BoxGeometry(p.size, Math.max(0.05, p.thickness), 0.06, 16, 1, 1), p.size, p.curve)],
  mask: (p) => [wrapX(new BoxGeometry(p.size, Math.max(0.1, p.thickness), 0.08, 16, 2, 1), p.size, p.curve)],
  wings: (p) => {
    const n = clampCount('wings', p.count);
    const pieces: BufferGeometry[] = [];
    const t = Math.max(0.02, p.thickness);
    for (const side of [1, -1]) {
      for (let i = 0; i < n; i++) {
        const len = (p.size / 2) * (1 - (i / Math.max(1, n)) * 0.45);
        const feather = extrude(ellipseShape(len, (p.size / 2) * 0.32), t);
        // Fan the feathers from up-and-out down towards the waist; `curve` widens the fan.
        const angle = 0.5 - (i / Math.max(1, n - 1)) * (0.4 + p.curve * 1.4);
        at(feather, [0.12, 0, -i * t * 0.6], [0, 0, angle]);
        // The left wing is the right one turned around (a rotation, so faces keep pointing outward).
        if (side === -1) feather.rotateY(Math.PI);
        pieces.push(feather);
      }
    }
    return pieces;
  },
  backpack: (p) => {
    const h = p.size;
    const w = p.size * 0.8;
    const depth = Math.max(0.1, p.thickness);
    const pieces = [at(new BoxGeometry(w, h, depth), [0, 0, 0])];
    const n = clampCount('backpack', p.count);
    const ph = (h / Math.max(1, n)) * (0.35 + p.curve * 0.5);
    for (let i = 0; i < n; i++) {
      const y = -h / 2 + (h / (n + 1)) * (i + 1) - ph * 0.2;
      pieces.push(at(new BoxGeometry(w * 0.7, ph, depth * 0.45), [0, y, -depth / 2 - (depth * 0.45) / 2 + 0.01]));
    }
    return pieces;
  },
  tail: (p) => {
    const steps = clampCount('tail', p.count);
    return [bendY(lathe(taperProfile(p.size, p.thickness, steps, p.thickness * 0.25), 12), p.size, p.curve)];
  },
  'shoulder-pads': (p) => {
    const n = clampCount('shoulder-pads', p.count);
    const pieces: BufferGeometry[] = [];
    let r = p.size / 2;
    let y = 0;
    for (let i = 0; i < n; i++) {
      const h = r * (0.35 + p.curve * 0.6);
      pieces.push(at(lathe(domeProfile(r, h, 6), 18), [0, y, 0]));
      y += Math.max(0.04, p.thickness);
      r *= 0.82;
    }
    return pieces;
  },
};

/** The part's shape in its own space (before its position/rotation/scale). Caller disposes it. */
export function buildPartGeometry(part: AccessoryPart): BufferGeometry {
  return combine(GENERATORS[part.kind](part));
}

/** Position/rotation/scale of a part relative to the attachment point. */
export function partMatrix(part: Pick<AccessoryPart, 'position' | 'rotation' | 'scale'>): Matrix4 {
  const deg = Math.PI / 180;
  const q = new Quaternion().setFromEuler(new Euler(part.rotation[0] * deg, part.rotation[1] * deg, part.rotation[2] * deg));
  return new Matrix4().compose(new Vector3(...part.position), q, new Vector3(part.scale, part.scale, part.scale));
}

export function triangleCount(geo: BufferGeometry): number {
  return geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
}

export interface PartMeasure {
  id: string;
  triangles: number;
  /** Bounds relative to the attachment point (studs). */
  bounds: Box3;
}

/** Triangles and attachment-space bounds of each visible part. */
export function measureParts(parts: AccessoryPart[]): PartMeasure[] {
  return parts
    .filter((p) => p.visible)
    .map((p) => {
      const geo = buildPartGeometry(p);
      const triangles = triangleCount(geo);
      geo.applyMatrix4(partMatrix(p));
      geo.computeBoundingBox();
      const bounds = geo.boundingBox?.clone() ?? new Box3();
      geo.dispose();
      return { id: p.id, triangles, bounds };
    });
}
