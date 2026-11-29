import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, Scene } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AccessoryDesign } from '../core/schema';
import { AURA_TONE, auraVertexColors } from './aura';
import { HAIR_TONE, hairVertexColors } from './hair';
import { buildPartGeometry, partMatrix } from './parts';

/**
 * GLB export: every visible part joined into ONE mesh (Roblox: "Rigid accessories must be a single mesh"), origin at
 * the attachment point, 1 unit = 1 stud, colours as vertex colours. A starting point for Roblox Studio, not an upload.
 */

export const EXPORT_NOTE =
  'This file is a starting point — Roblox requires extra steps (e.g. in Roblox Studio) and moderation before it can be sold. It is not automatically Marketplace-ready.';

/**
 * One merged geometry of all visible parts with a COLOR_0 attribute: each part's colour role, or for hair the
 * design's hair colours per vertex (two-tone gradient and highlights), or for auras the glow colours (core → edge).
 */
export function buildAccessoryGeometry(design: AccessoryDesign): BufferGeometry | null {
  const pieces: BufferGeometry[] = [];
  for (const part of design.parts) {
    if (!part.visible) continue;
    const geo = buildPartGeometry(part);
    geo.applyMatrix4(partMatrix(part));
    let colors: Float32Array;
    if (geo.getAttribute(HAIR_TONE)) {
      colors = hairVertexColors(geo, design.hairColor);
      geo.deleteAttribute(HAIR_TONE);
    } else if (geo.getAttribute(AURA_TONE)) {
      colors = auraVertexColors(geo, design.glowColor);
      geo.deleteAttribute(AURA_TONE);
    } else {
      const c = new Color(design.palette[part.colorRole]).convertSRGBToLinear();
      const n = geo.getAttribute('position').count;
      colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
    pieces.push(geo);
  }
  if (pieces.length === 0) return null;
  const merged = pieces.length === 1 ? pieces[0]! : mergeGeometries(pieces, false);
  if (pieces.length > 1) for (const g of pieces) g.dispose();
  if (!merged) throw new Error('Couldn’t join the parts into one mesh.');
  merged.computeBoundingBox();
  return merged;
}

export function glbFileName(name: string): string {
  const base = name
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'accessory'}.glb`;
}

/** Binary glTF (GLB) of the accessory. GLTFExporter (and its size) loads only when exporting. */
export async function exportAccessoryGlb(design: AccessoryDesign, name: string): Promise<Blob> {
  const geometry = buildAccessoryGeometry(design);
  if (!geometry) throw new Error('Nothing to export: add a part or show a hidden one.');
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  const mesh = new Mesh(geometry, material);
  mesh.name = name.trim().slice(0, 60) || 'Accessory';
  const scene = new Scene();
  scene.add(mesh);
  try {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const result = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
    if (!(result instanceof ArrayBuffer)) throw new Error('The exporter didn’t produce a binary file.');
    return new Blob([result], { type: 'model/gltf-binary' });
  } finally {
    geometry.dispose();
    material.dispose();
  }
}

/** Reads the 12-byte GLB header: magic "glTF", version 2, total length. */
export function readGlbHeader(buffer: ArrayBuffer): { magic: string; version: number; length: number } {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  return { magic, version: view.getUint32(4, true), length: view.getUint32(8, true) };
}
