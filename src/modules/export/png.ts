import type { ProjectDocument } from '../core/schema';
import { blobBytes } from './backup';
import { usesClassicTemplate } from '../templates/geometry';
import { analyzePixels, clearOutsideParts, validateDesign, type PixelAnalysis, type ValidationResult } from './validate';

export class ExportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ExportError';
  }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Reads width/height from a PNG's IHDR chunk. Null if the bytes aren't a PNG. */
export function readPngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  // Bytes 12..15 must spell "IHDR"; width and height follow as big-endian 32-bit integers.
  if (String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!) !== 'IHDR') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function blobHead(blob: Blob, n: number): Promise<Uint8Array> {
  return blobBytes(blob.slice(0, n));
}

/** Confirms a generated file really is a PNG of the expected size before we call it ready. */
export async function verifyPng(blob: Blob, width: number, height: number): Promise<void> {
  if (blob.size === 0) throw new ExportError('The exported file came out empty. Please try again.');
  const size = readPngSize(await blobHead(blob, 24));
  if (!size) throw new ExportError('The exported file isn’t a valid PNG. Please try again.');
  if (size.width !== width || size.height !== height) {
    throw new ExportError(`The exported image is ${size.width} × ${size.height} px instead of ${width} × ${height} px.`);
  }
}

/** Safe file name: "purple-flames-shirt.png". */
export function exportFileName(doc: Pick<ProjectDocument, 'name' | 'clothingType'>, suffix: string, ext: string): string {
  const base =
    doc.name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'design';
  return `${base}-${suffix}.${ext}`;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new ExportError('This phone couldn’t encode the image (it may be low on memory). Close other apps and try again.'))), 'image/png');
    } catch (err) {
      reject(new ExportError('This phone couldn’t encode the image. Close other apps and try again.', { cause: err }));
    }
  });
}

export interface InspectedDesign {
  analysis: PixelAnalysis;
  /** Pixels as they will be exported (outside parts cleared when requested). */
  pixels: ImageData;
}

/** Reads the flattened design's pixels for validation. Null if the phone can't (e.g. out of memory). */
export function inspectDesign(flat: HTMLCanvasElement, doc: ProjectDocument, clearOutside: boolean): InspectedDesign | null {
  try {
    const ctx = flat.getContext('2d');
    if (!ctx) return null;
    const pixels = ctx.getImageData(0, 0, flat.width, flat.height);
    const analysis = analyzePixels(pixels.data, flat.width, flat.height, doc.clothingType);
    if (clearOutside && usesClassicTemplate(doc.clothingType)) clearOutsideParts(pixels.data, flat.width, flat.height, doc.clothingType);
    return { analysis, pixels };
  } catch {
    return null;
  }
}

export interface ClothingExport {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  validation: ValidationResult;
}

/**
 * Generates the final clothing PNG at the exact template size (pixel-for-pixel, no scaling or smoothing), verifies the
 * file, and re-runs validation including the real file size. Throws ExportError with a readable message on failure.
 */
export async function generateClothingPng(flat: HTMLCanvasElement, doc: ProjectDocument, clearOutside: boolean): Promise<ClothingExport> {
  const inspected = inspectDesign(flat, doc, clearOutside);
  const pre = validateDesign(doc, inspected?.analysis ?? null, { clearOutside });
  if (!pre.canExport || !inspected) {
    throw new ExportError('Fix the problems marked ✕ before exporting.');
  }
  const out = document.createElement('canvas');
  out.width = doc.canvas.width;
  out.height = doc.canvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new ExportError('This browser can’t create images. Try Chrome.');
  // putImageData copies pixels exactly: no smoothing, no colour blending.
  ctx.putImageData(inspected.pixels, 0, 0);
  const blob = await toBlob(out);
  await verifyPng(blob, out.width, out.height);
  const validation = validateDesign(doc, inspected.analysis, { clearOutside, fileSize: blob.size });
  return { blob, fileName: exportFileName(doc, doc.clothingType, 'png'), width: out.width, height: out.height, validation };
}
