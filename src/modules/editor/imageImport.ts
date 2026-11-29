/** Image import rules (spec Module 7): PNG, JPEG, WEBP; validated; never stretched. */

export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];
export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;
/** Imported images are downscaled so the longest side is at most this (keeps memory low on budget phones). */
export const MAX_IMAGE_SIDE = 1024;

export class ImageImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageImportError';
  }
}

export function validateImageFile(file: { type: string; size: number; name: string }): AcceptedImageType {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type as AcceptedImageType)) {
    throw new ImageImportError(`“${file.name}” isn’t a PNG, JPEG or WEBP image.`);
  }
  if (file.size === 0) throw new ImageImportError(`“${file.name}” is empty.`);
  if (file.size > MAX_IMPORT_BYTES) {
    throw new ImageImportError(`“${file.name}” is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`);
  }
  return file.type as AcceptedImageType;
}

/** Largest size that fits inside the box while keeping the aspect ratio (never stretches). */
export function fitWithin(w: number, h: number, maxW: number, maxH: number): { width: number; height: number } {
  if (w <= 0 || h <= 0) throw new ImageImportError('The image has no size.');
  const s = Math.min(maxW / w, maxH / h);
  return { width: w * s, height: h * s };
}

/** Like fitWithin, but only ever shrinks. Used for downscaling stored pixels. */
export function downscaleSize(w: number, h: number, maxSide = MAX_IMAGE_SIDE): { width: number; height: number } {
  const s = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** Centres a fitted size inside a target rectangle. */
export function placeInRect(w: number, h: number, rect: { x: number; y: number; w: number; h: number }) {
  const size = fitWithin(w, h, rect.w, rect.h);
  return { x: rect.x + (rect.w - size.width) / 2, y: rect.y + (rect.h - size.height) / 2, ...size };
}

/**
 * Places an image in a template part without stretching.
 * - fit: the whole image is visible inside the part (may leave empty edges).
 * - fill: the image covers the whole part (edges outside the part are hidden by the part clip).
 * Both keep the aspect ratio and centre the image on the part.
 */
export function fitImageToRect(w: number, h: number, rect: { x: number; y: number; w: number; h: number }, mode: 'fit' | 'fill') {
  if (w <= 0 || h <= 0) throw new ImageImportError('The image has no size.');
  const s = mode === 'fit' ? Math.min(rect.w / w, rect.h / h) : Math.max(rect.w / w, rect.h / h);
  const width = w * s;
  const height = h * s;
  return { x: rect.x + (rect.w - width) / 2, y: rect.y + (rect.h - height) / 2, width, height };
}
