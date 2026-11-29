import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from 'three';

/**
 * Mesh hygiene for the export: "merge by distance" and an open-edge count, the two things a modelling tool would do
 * before sending a rigid accessory to Roblox (watertight: no holes or backfaces, docs/ROBLOX_REFERENCES.md).
 * Pure math, so it runs in tests.
 */

/** Vertices closer than this (studs) become one. */
export const WELD_TOLERANCE = 0.001;

const P1 = 73856093;
const P2 = 19349663;
const P3 = 83492791;
const cellKey = (x: number, y: number, z: number) => ((x * P1) ^ (y * P2) ^ (z * P3)) | 0;

/**
 * Merges vertices within `tol` of each other (by position only; other attributes come from the first vertex of each
 * group) and drops triangles that collapse. Returns a new indexed geometry with smooth normals; `normal` and `uv`
 * attributes of the input are not carried over. The input is left alone (the caller disposes it).
 */
export function weld(geo: BufferGeometry, tol = WELD_TOLERANCE): BufferGeometry {
  const pos = geo.getAttribute('position');
  const n = pos.count;
  const extras = Object.keys(geo.attributes).filter((k) => k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color');
  const remap = new Int32Array(n);
  const reps: number[] = [];
  const cells = new Map<number, number[]>();
  const t2 = tol * tol;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const cx = Math.floor(x / tol);
    const cy = Math.floor(y / tol);
    const cz = Math.floor(z / tol);
    let found = -1;
    for (let dx = -1; dx <= 1 && found < 0; dx++) {
      for (let dy = -1; dy <= 1 && found < 0; dy++) {
        for (let dz = -1; dz <= 1 && found < 0; dz++) {
          const list = cells.get(cellKey(cx + dx, cy + dy, cz + dz));
          if (!list) continue;
          for (const r of list) {
            const src = reps[r]!;
            const ex = pos.getX(src) - x;
            const ey = pos.getY(src) - y;
            const ez = pos.getZ(src) - z;
            if (ex * ex + ey * ey + ez * ez <= t2) {
              found = r;
              break;
            }
          }
        }
      }
    }
    if (found < 0) {
      found = reps.length;
      reps.push(i);
      const key = cellKey(cx, cy, cz);
      const list = cells.get(key);
      if (list) list.push(found);
      else cells.set(key, [found]);
    }
    remap[i] = found;
  }

  const index = geo.index;
  const triCount = (index ? index.count : n) / 3;
  const idx: number[] = [];
  for (let t = 0; t < triCount; t++) {
    const a = remap[index ? index.getX(t * 3) : t * 3]!;
    const b = remap[index ? index.getX(t * 3 + 1) : t * 3 + 1]!;
    const c = remap[index ? index.getX(t * 3 + 2) : t * 3 + 2]!;
    if (a === b || b === c || a === c) continue;
    idx.push(a, b, c);
  }

  const out = new BufferGeometry();
  const p = new Float32Array(reps.length * 3);
  reps.forEach((src, r) => p.set([pos.getX(src), pos.getY(src), pos.getZ(src)], r * 3));
  out.setAttribute('position', new Float32BufferAttribute(p, 3));
  for (const name of extras) {
    const attr = geo.getAttribute(name);
    const size = attr.itemSize;
    const data = new Float32Array(reps.length * size);
    reps.forEach((src, r) => {
      for (let k = 0; k < size; k++) data[r * size + k] = attr.getComponent(src, k);
    });
    out.setAttribute(name, new BufferAttribute(data, size));
  }
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

export interface EdgeReport {
  /** Edges used by only one triangle: holes. Roblox wants none. */
  openEdges: number;
  /** Edges shared by more than two triangles (touching shells); allowed but worth knowing. */
  nonManifoldEdges: number;
}

/** Counts open and non-manifold edges of an indexed geometry (by index, so weld first). */
export function edgeReport(geo: BufferGeometry): EdgeReport {
  const index = geo.index;
  const n = geo.getAttribute('position').count;
  const count = new Map<number, number>();
  const tris = (index ? index.count : n) / 3;
  const at = (k: number) => (index ? index.getX(k) : k);
  for (let t = 0; t < tris; t++) {
    for (let e = 0; e < 3; e++) {
      const a = at(t * 3 + e);
      const b = at(t * 3 + ((e + 1) % 3));
      const key = a < b ? a * n + b : b * n + a;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const c of count.values()) {
    if (c === 1) openEdges++;
    else if (c > 2) nonManifoldEdges++;
  }
  return { openEdges, nonManifoldEdges };
}

/** Signed enclosed volume (positive when a closed mesh's faces point outward). */
export function signedVolume(geo: BufferGeometry): number {
  const p = geo.getAttribute('position');
  const index = geo.index;
  const tris = (index ? index.count : p.count) / 3;
  const at = (k: number) => (index ? index.getX(k) : k);
  let v = 0;
  for (let t = 0; t < tris; t++) {
    const a = at(t * 3);
    const b = at(t * 3 + 1);
    const c = at(t * 3 + 2);
    const ax = p.getX(a);
    const ay = p.getY(a);
    const az = p.getZ(a);
    const bx = p.getX(b);
    const by = p.getY(b);
    const bz = p.getZ(b);
    const cx = p.getX(c);
    const cy = p.getY(c);
    const cz = p.getZ(c);
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}
