import type { ProjectDocument } from '../core/schema';
import type { AssetRecord } from '../core/storage';
import { regionAt, usesClassicTemplate, type Rect } from '../templates/geometry';
import { decodeBlobWithin, saveCanvasAsset } from './assets';
import { applyMask, floodFillMask, rgbToHex } from './floodFill';
import { downscaleSize, ImageImportError, MAX_IMAGE_SIDE, validateImageFile } from './imageImport';
import type { Point } from './layers';
import { createCanvas } from './render';

/** The template face under a point (Shirt/Pants only), used to keep fills and paint inside one part. */
export function faceLimit(doc: ProjectDocument, p: Point): Rect | undefined {
  if (!usesClassicTemplate(doc.clothingType)) return undefined;
  const r = regionAt(p.x, p.y);
  return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : undefined;
}

/**
 * Flood-fills the connected area under `p` as it looks in the flattened design, writing the colour into a drawing
 * layer's pixels. `base` is the drawing being added to (null = new drawing). Returns null when nothing changed.
 */
export function floodFillInto(
  design: HTMLCanvasElement,
  base: CanvasImageSource | null,
  p: Point,
  color: string,
  limit: Rect | undefined,
  tolerance = 32,
): HTMLCanvasElement | null {
  const { width, height } = design;
  const dctx = design.getContext('2d', { willReadFrequently: true });
  if (!dctx) return null;
  const mask = floodFillMask(dctx.getImageData(0, 0, width, height), p.x, p.y, tolerance, limit);
  if (!mask.some((v) => v === 1)) return null;
  const out = createCanvas(width, height);
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  if (base) ctx.drawImage(base, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  applyMask(pixels, mask, color);
  ctx.putImageData(pixels, 0, 0);
  return out;
}

/** Colour of the flattened design at a point, or null if it's transparent there. */
export function sampleColor(design: HTMLCanvasElement, p: Point): string | null {
  const ctx = design.getContext('2d', { willReadFrequently: true });
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  if (!ctx || x < 0 || y < 0 || x >= design.width || y >= design.height) return null;
  const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(x, y, 1, 1).data;
  return a < 16 ? null : rgbToHex(r, g, b);
}

/**
 * Imports a picked photo/image: validates type and size, decodes it, downscales large pictures (aspect kept,
 * never stretched) and stores the pixels as a project asset.
 */
export async function importImageFile(projectId: string, file: File): Promise<{ asset: AssetRecord; pixels: HTMLCanvasElement }> {
  const type = validateImageFile(file);
  let decoded: Awaited<ReturnType<typeof decodeBlobWithin>>;
  try {
    // Decoded at (about) the stored size, not full camera resolution.
    decoded = await decodeBlobWithin(file, MAX_IMAGE_SIDE);
  } catch {
    throw new ImageImportError(`“${file.name}” couldn’t be opened. It may be damaged.`);
  }
  const size = downscaleSize(decoded.width, decoded.height);
  const pixels = createCanvas(size.width, size.height);
  const ctx = pixels.getContext('2d');
  if (!ctx) throw new ImageImportError('Your browser couldn’t process the image.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(decoded, 0, 0, size.width, size.height);
  if ('close' in decoded && typeof decoded.close === 'function') decoded.close();
  // JPEGs have no transparency, so keep them compact; PNG/WEBP keep their alpha as PNG.
  const asset = await saveCanvasAsset(projectId, pixels, 'image', type === 'image/jpeg' ? 'jpeg' : 'png');
  return { asset, pixels };
}

export const THUMBNAIL_MAX_SIDE = 192;

/** Small preview image of the flattened design for project lists. */
export async function saveThumbnail(projectId: string, design: HTMLCanvasElement): Promise<AssetRecord> {
  const s = Math.min(1, THUMBNAIL_MAX_SIDE / Math.max(design.width, design.height));
  const thumb = createCanvas(design.width * s, design.height * s);
  const ctx = thumb.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(design, 0, 0, thumb.width, thumb.height);
  }
  return saveCanvasAsset(projectId, thumb, 'thumbnail');
}
