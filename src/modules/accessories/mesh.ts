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
 * Groups vertices by position (within `tol`): `remap[i]` is the group of vertex i, `reps[g]` the first vertex of group g.
 * Normals, UVs and tones are ignored, so split-normal copies of a corner land in one group.
 */
export function weldRemap(geo: BufferGeometry, tol = WELD_TOLERANCE): { remap: Int32Array; reps: number[] } {
  const pos = geo.getAttribute('position');
  const n = pos.count;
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

  return { remap, reps };
}

/**
 * Merges vertices within `tol` of each other (by position only; other attributes come from the first vertex of each
 * group) and drops triangles that collapse. Returns a new indexed geometry with smooth normals; `normal` and `uv`
 * attributes of the input are not carried over. The input is left alone (the caller disposes it).
 */
export function weld(geo: BufferGeometry, tol = WELD_TOLERANCE): BufferGeometry {
  const pos = geo.getAttribute('position');
  const extras = Object.keys(geo.attributes).filter((k) => k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color');
  const n = pos.count;
  const { remap, reps } = weldRemap(geo, tol);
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

/**
 * Counts open and non-manifold edges of a geometry by its position-welded topology: corners that share a position are
 * one vertex, so a mesh whose corners are split for hard-edge normals is still reported as closed.
 */
export function edgeReport(geo: BufferGeometry): EdgeReport {
  const index = geo.index;
  const { remap, reps } = weldRemap(geo);
  const n = reps.length;
  const count = new Map<number, number>();
  const tris = (index ? index.count : geo.getAttribute('position').count) / 3;
  const at = (k: number) => remap[index ? index.getX(k) : k]!;
  for (let t = 0; t < tris; t++) {
    for (let e = 0; e < 3; e++) {
      const a = at(t * 3 + e);
      const b = at(t * 3 + ((e + 1) % 3));
      if (a === b) continue;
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

/** Default crease angle (degrees) for faceted parts: faces meeting at a sharper angle get a hard edge. */
export const HARD_EDGE_ANGLE = 38;

/**
 * Angle-based normal split ("auto smooth"): every corner gets the area-weighted average of the face normals around its
 * vertex that lie within `angleDeg` of its own face, so flat facets and sharp creases stay crisp while gentle curves
 * stay smooth. Corners whose normals differ become separate vertices (same position, so the welded topology and the
 * closed-mesh check are unchanged). Takes an indexed geometry; extra attributes (hair/aura tone) are copied.
 * Returns a new geometry; the input is left alone.
 */
export function splitNormals(geo: BufferGeometry, angleDeg = HARD_EDGE_ANGLE): BufferGeometry {
  const pos = geo.getAttribute('position');
  const index = geo.index;
  const corners = index ? index.count : pos.count;
  const tris = corners / 3;
  const vi = (k: number) => (index ? index.getX(k) : k);
  // Face normals (unit) and areas.
  const fn = new Float32Array(tris * 3);
  const area = new Float32Array(tris);
  for (let t = 0; t < tris; t++) {
    const a = vi(t * 3);
    const b = vi(t * 3 + 1);
    const c = vi(t * 3 + 2);
    const ux = pos.getX(b) - pos.getX(a);
    const uy = pos.getY(b) - pos.getY(a);
    const uz = pos.getZ(b) - pos.getZ(a);
    const vx = pos.getX(c) - pos.getX(a);
    const vy = pos.getY(c) - pos.getY(a);
    const vz = pos.getZ(c) - pos.getZ(a);
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    area[t] = len / 2;
    if (len > 0) fn.set([nx / len, ny / len, nz / len], t * 3);
  }
  // Faces around each (position-welded) vertex.
  const { remap, reps } = weldRemap(geo);
  const start = new Int32Array(reps.length + 1);
  for (let k = 0; k < corners; k++) {
    const j = remap[vi(k)]! + 1;
    start[j] = start[j]! + 1;
  }
  for (let v = 0; v < reps.length; v++) start[v + 1] = start[v + 1]! + start[v]!;
  const fill = start.slice(0, reps.length);
  const around = new Int32Array(corners);
  for (let k = 0; k < corners; k++) {
    const v = remap[vi(k)]!;
    around[fill[v]!] = (k / 3) | 0;
    fill[v] = fill[v]! + 1;
  }

  const cos = Math.cos((angleDeg * Math.PI) / 180);
  const extras = Object.keys(geo.attributes).filter((k) => k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color');
  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outExtra: number[][] = extras.map(() => []);
  const keyOf = new Map<string, number>();
  const idx: number[] = [];
  for (let k = 0; k < corners; k++) {
    const t = (k / 3) | 0;
    const src = vi(k);
    const v = remap[src]!;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let q = start[v]!; q < start[v + 1]!; q++) {
      const g = around[q]!;
      if (fn[g * 3]! * fn[t * 3]! + fn[g * 3 + 1]! * fn[t * 3 + 1]! + fn[g * 3 + 2]! * fn[t * 3 + 2]! < cos && g !== t) continue;
      nx += fn[g * 3]! * area[g]!;
      ny += fn[g * 3 + 1]! * area[g]!;
      nz += fn[g * 3 + 2]! * area[g]!;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    // One output vertex per (source vertex, normal): quantised so equal normals share it.
    const key = `${src}|${Math.round(nx * 1e4)}|${Math.round(ny * 1e4)}|${Math.round(nz * 1e4)}`;
    let out = keyOf.get(key);
    if (out === undefined) {
      out = outPos.length / 3;
      keyOf.set(key, out);
      outPos.push(pos.getX(src), pos.getY(src), pos.getZ(src));
      outNorm.push(nx, ny, nz);
      extras.forEach((name, e) => {
        const attr = geo.getAttribute(name);
        for (let c = 0; c < attr.itemSize; c++) outExtra[e]!.push(attr.getComponent(src, c));
      });
    }
    idx.push(out);
  }
  const res = new BufferGeometry();
  res.setAttribute('position', new Float32BufferAttribute(outPos, 3));
  res.setAttribute('normal', new Float32BufferAttribute(outNorm, 3));
  extras.forEach((name, e) => res.setAttribute(name, new Float32BufferAttribute(outExtra[e]!, geo.getAttribute(name).itemSize)));
  res.setIndex(idx);
  return res;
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
