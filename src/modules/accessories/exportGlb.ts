import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AccessoryDesign } from '../core/schema';
import { hairV, islandKind, islandUv, layoutAtlas, paintAtlas, paintIslandUv, type AtlasImage, type AtlasLayout } from './atlas';
import { AURA_TONE } from './aura';
import { writeGlb, writeGltfJson, type GltfMesh, type GltfTextures } from './gltf';
import { HAIR_TONE } from './hair';
import { sidedGeometry } from './paint';
import { boxUv } from './pattern';
import { buildPartGeometry, partMatrix } from './parts';
import { encodePng } from './png';

/**
 * Export: every visible part joined into ONE closed mesh named "Handle" (Roblox: "Rigid accessories must be a single
 * mesh"), origin at the attachment point, Y up, +Z = the avatar's front, 1 unit = 1 stud. Colours are baked into a
 * texture atlas (atlas.ts); there are no vertex colours (Roblox uses the texture with VertexColor 1,1,1). Glowing parts
 * also get a greyscale emissive mask. A starting point for Roblox Studio, not an upload.
 */

/** The mesh (and the single node holding it) is called "Handle", as in a Roblox Accessory. */
export const HANDLE = 'Handle';

/** Roblox's validation range for EmissiveStrength on Marketplace items. */
export const EMISSIVE_STRENGTH_RANGE = [0, 40] as const;

export const EXPORT_NOTE =
  'This file is a starting point, not a finished upload. In Roblox Studio, import it, then use the Accessory Fitting Tool → Generate MeshPart Accessory to set up the attachment and fit. Uploading needs Roblox’s ID verification and an upload fee: 80 Robux, or 500 Robux for an item with an emissive (glow) mask. Moderation decides whether it’s accepted.';

export interface BakedAccessory {
  /** Merged, indexed geometry with position, normal and uv. */
  geometry: BufferGeometry;
  layout: AtlasLayout;
  image: AtlasImage;
}

/** Joins all visible parts into one geometry with UVs into a freshly painted atlas, or null without visible parts. */
export function bakeAccessory(design: AccessoryDesign): BakedAccessory | null {
  const parts = design.parts.filter((p) => p.visible);
  if (parts.length === 0) return null;
  const layout = layoutAtlas(parts.map(islandKind));
  const pieces = parts.map((part, k) => {
    const island = layout.islands[k]!;
    // Painted parts: split per triangle so each triangle samples one box side's cell (paint.ts).
    const built = buildPartGeometry(part);
    const sided = island.kind === 'paint' ? sidedGeometry(built) : null;
    if (sided) built.dispose();
    const geo = sided ? sided.geometry : built;
    // Pattern coordinates come from the part's own space, before it is moved into place.
    const puv = island.kind === 'pattern' ? boxUv(geo) : null;
    geo.applyMatrix4(partMatrix(part));
    const n = geo.getAttribute('position').count;
    const uv = new Float32Array(n * 2);
    const hair = geo.getAttribute(HAIR_TONE);
    const aura = geo.getAttribute(AURA_TONE);
    for (let i = 0; i < n; i++) {
      const [u, v] = sided
        ? paintIslandUv(island, layout.size, sided.sides[Math.floor(i / 3)]!, sided.uv[i * 2]!, sided.uv[i * 2 + 1]!)
        : island.kind === 'hair' && hair
          ? islandUv(island, layout.size, hair.getX(i), hairV(hair.getY(i), hair.getZ(i) > 0.5))
          : island.kind === 'aura' && aura
            ? islandUv(island, layout.size, aura.getX(i), 0.5)
            : puv
              ? islandUv(island, layout.size, puv[i * 2]!, puv[i * 2 + 1]!)
              : islandUv(island, layout.size, 0.5, 0.5);
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    }
    if (hair) geo.deleteAttribute(HAIR_TONE);
    if (aura) geo.deleteAttribute(AURA_TONE);
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    return geo;
  });
  const merged = pieces.length === 1 ? pieces[0]! : mergeGeometries(pieces, false);
  if (pieces.length > 1) for (const g of pieces) g.dispose();
  if (!merged) throw new Error('Couldn’t join the parts into one mesh.');
  merged.computeBoundingBox();
  return { geometry: merged, layout, image: paintAtlas(design, parts, layout) };
}

/** The merged export geometry alone (position, normal, uv), or null without visible parts. */
export function buildAccessoryGeometry(design: AccessoryDesign): BufferGeometry | null {
  return bakeAccessory(design)?.geometry ?? null;
}

function fileBase(name: string): string {
  const base = name
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'accessory';
}

export const glbFileName = (name: string) => `${fileBase(name)}.glb`;
export const gltfFileName = (name: string) => `${fileBase(name)}.gltf`;

async function prepare(design: AccessoryDesign): Promise<{ mesh: GltfMesh; textures: GltfTextures }> {
  const baked = bakeAccessory(design);
  if (!baked) throw new Error('Nothing to export: add a part or show a hidden one.');
  const { geometry, image } = baked;
  try {
    const positions = Float32Array.from(geometry.getAttribute('position').array as Float32Array);
    const index = geometry.index!;
    const indices = positions.length / 3 < 65536 ? Uint16Array.from(index.array as ArrayLike<number>) : Uint32Array.from(index.array as ArrayLike<number>);
    const mesh: GltfMesh = {
      name: HANDLE,
      positions,
      normals: Float32Array.from(geometry.getAttribute('normal').array as Float32Array),
      uvs: Float32Array.from(geometry.getAttribute('uv').array as Float32Array),
      indices,
    };
    const baseColor = await encodePng(image.pixels, image.size, image.size, 4);
    const emissiveMask = image.mask ? await encodePng(image.mask, image.size, image.size, 1) : undefined;
    return { mesh, textures: emissiveMask ? { baseColor, emissiveMask } : { baseColor } };
  } finally {
    geometry.dispose();
  }
}

/** Binary glTF (GLB): one mesh named Handle with its texture (and emissive mask) inside. */
export async function exportAccessoryGlb(design: AccessoryDesign): Promise<Blob> {
  const { mesh, textures } = await prepare(design);
  return new Blob([writeGlb(mesh, textures)], { type: 'model/gltf-binary' });
}

/** Text glTF (.gltf, the format Roblox's 3D Importer lists), self-contained with embedded buffer and textures. */
export async function exportAccessoryGltf(design: AccessoryDesign): Promise<Blob> {
  const { mesh, textures } = await prepare(design);
  return new Blob([writeGltfJson(mesh, textures)], { type: 'model/gltf+json' });
}

/** Reads the 12-byte GLB header: magic "glTF", version 2, total length. */
export function readGlbHeader(buffer: ArrayBuffer): { magic: string; version: number; length: number } {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  return { magic, version: view.getUint32(4, true), length: view.getUint32(8, true) };
}
