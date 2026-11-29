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

/**
 * Reads an image's displayed size from its file header (PNG, JPEG incl. EXIF rotation, WEBP) without decoding
 * the pixels. Returns null when the header isn't recognised. Used to decode big photos straight to a small size.
 */
export function probeImageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const b = bytes;
  const u16 = (i: number, le = false) => (le ? b[i]! | (b[i + 1]! << 8) : (b[i]! << 8) | b[i + 1]!);
  const u24le = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
  const u32 = (i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  const ok = (w: number, h: number) => (w > 0 && h > 0 ? { width: w, height: h } : null);

  // PNG: signature, then the IHDR chunk with width/height.
  if (b.length >= 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG' && ascii(12, 4) === 'IHDR') return ok(u32(16), u32(20));

  // WEBP: RIFF container with a VP8 (lossy), VP8L (lossless) or VP8X (extended) first chunk.
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8 ') return ok(u16(26, true) & 0x3fff, u16(28, true) & 0x3fff);
    if (chunk === 'VP8L' && b[20] === 0x2f) {
      const bits = (b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24)) >>> 0;
      return ok((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (chunk === 'VP8X') return ok(u24le(24) + 1, u24le(27) + 1);
    return null;
  }

  // JPEG: walk the markers to the frame header (SOFn); note the EXIF orientation on the way.
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    let swap = false;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      if (marker === 0xff) {
        i += 1; // fill byte
        continue;
      }
      const len = u16(i + 2);
      if (marker === 0xe1 && ascii(i + 4, 6) === 'Exif\0\0') swap = exifSwapsSides(b, i + 10, i + 2 + len);
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        const h = u16(i + 5);
        const w = u16(i + 7);
        return swap ? ok(h, w) : ok(w, h);
      }
      i += 2 + len;
    }
  }
  return null;
}

/** True when a JPEG's EXIF orientation (5–8) rotates it by 90°, so displayed width/height are swapped. */
function exifSwapsSides(b: Uint8Array, tiff: number, end: number): boolean {
  if (tiff + 8 > end) return false;
  const le = b[tiff] === 0x49; // "II" = little-endian, "MM" = big-endian
  const u16 = (i: number) => (le ? b[i]! | (b[i + 1]! << 8) : (b[i]! << 8) | b[i + 1]!);
  const u32 = (i: number) => (le ? (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24)) >>> 0 : ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!);
  const ifd = tiff + u32(tiff + 4);
  if (ifd + 2 > end) return false;
  const count = u16(ifd);
  for (let n = 0; n < count; n++) {
    const e = ifd + 2 + n * 12;
    if (e + 12 > end) break;
    if (u16(e) === 0x0112) return u16(e + 8) >= 5 && u16(e + 8) <= 8;
  }
  return false;
}
