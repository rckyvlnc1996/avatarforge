import { CLOTHING_TYPES, isClothingType } from '../core/clothing';
import type { ProjectDocument } from '../core/schema';
import { CLASSIC_TEMPLATE, usesClassicTemplate } from '../templates/geometry';

/**
 * Export validation (Module 9). Pure functions so every rule is unit-tested without a browser.
 *
 * Official facts used (create.roblox.com/docs/art/classic-clothing, checked 2026-11-29):
 * - Classic T-shirts are "a square image, such as 512x512 pixels" (512 is an example; we always export 512×512).
 * - Shirts and Pants use the 585×559 template; only the template parts are applied to the avatar.
 * - Export as .png or .jpg. The page lists no file size limit.
 */

export type CheckLevel = 'pass' | 'warn' | 'fail';

export interface CheckItem {
  id: string;
  level: CheckLevel;
  title: string;
  detail: string;
}

export interface PixelAnalysis {
  width: number;
  height: number;
  /** Pixels with any opacity anywhere on the canvas. */
  visiblePixels: number;
  /** Pixels inside the clothing area (template parts, or the whole T-shirt). */
  areaPixels: number;
  /** Pixels inside the clothing area that are not fully opaque (skin shows through on the avatar). */
  seeThroughInArea: number;
  /** Visible pixels outside the template parts (Roblox ignores them). Always 0 for T-shirts. */
  visibleOutside: number;
}

export interface ValidationOptions {
  /** Erase everything outside the template parts in the exported file. */
  clearOutside: boolean;
  /** Size of the generated file in bytes, once it exists. */
  fileSize?: number;
}

export interface ValidationResult {
  items: CheckItem[];
  passed: number;
  warnings: number;
  failures: number;
  /** False when any check failed: the file must not be exported. */
  canExport: boolean;
}

/** Our own guard: Roblox lists no limit, but very large files upload slowly and may fail on mobile data. */
export const LARGE_FILE_BYTES = 4 * 1024 * 1024;

/** 1 inside the template parts (or everywhere for a T-shirt), 0 elsewhere. Row-major, one byte per pixel. */
export function clothingAreaMask(clothing: ProjectDocument['clothingType'], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  if (!usesClassicTemplate(clothing)) return mask.fill(1);
  for (const r of CLASSIC_TEMPLATE.regions) {
    for (let y = r.y; y < Math.min(r.y + r.h, height); y++) mask.fill(1, y * width + r.x, y * width + Math.min(r.x + r.w, width));
  }
  return mask;
}

/** Counts what validation needs from RGBA pixels in one pass. */
export function analyzePixels(data: ArrayLike<number>, width: number, height: number, clothing: ProjectDocument['clothingType']): PixelAnalysis {
  const mask = clothingAreaMask(clothing, width, height);
  let visiblePixels = 0;
  let areaPixels = 0;
  let seeThroughInArea = 0;
  let visibleOutside = 0;
  for (let i = 0, p = 3; i < mask.length; i++, p += 4) {
    const a = data[p] ?? 0;
    if (a > 0) visiblePixels++;
    if (mask[i]) {
      areaPixels++;
      if (a < 255) seeThroughInArea++;
    } else if (a > 0) {
      visibleOutside++;
    }
  }
  return { width, height, visiblePixels, areaPixels, seeThroughInArea, visibleOutside };
}

/** Sets alpha (and colour) to 0 outside the template parts. No-op for T-shirts. Mutates `data`. */
export function clearOutsideParts(data: { [i: number]: number; length: number }, width: number, height: number, clothing: ProjectDocument['clothingType']) {
  if (!usesClassicTemplate(clothing)) return;
  const mask = clothingAreaMask(clothing, width, height);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) continue;
    const p = i * 4;
    data[p] = 0;
    data[p + 1] = 0;
    data[p + 2] = 0;
    data[p + 3] = 0;
  }
}

const pct = (n: number, of: number) => (of === 0 ? 0 : Math.max(1, Math.round((n / of) * 100)));

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Runs every check. `pixels` is the flattened design at native size (null if the phone couldn't render it, which is a
 * failure: we never export something we couldn't inspect).
 */
export function validateDesign(doc: ProjectDocument, pixels: PixelAnalysis | null, opts: ValidationOptions): ValidationResult {
  const items: CheckItem[] = [];
  const add = (id: string, level: CheckLevel, title: string, detail: string) => items.push({ id, level, title, detail });

  if (!isClothingType(doc.clothingType)) {
    add('type', 'fail', 'Unknown clothing type', 'This project isn’t a T-shirt, Shirt or Pants, so it can’t be exported.');
    return summarize(items);
  }
  const info = CLOTHING_TYPES[doc.clothingType];
  const classic = usesClassicTemplate(doc.clothingType);
  add('type', 'pass', `Clothing type: ${info.label}`, classic ? 'Uses Roblox’s 585 × 559 template layout.' : 'A square picture for the front of the torso.');

  const sizeOk = doc.canvas.width === info.width && doc.canvas.height === info.height && (!pixels || (pixels.width === info.width && pixels.height === info.height));
  add(
    'dimensions',
    sizeOk ? 'pass' : 'fail',
    sizeOk ? `Size: ${info.width} × ${info.height} px` : 'Wrong image size',
    sizeOk
      ? classic
        ? 'Exactly the size of Roblox’s template.'
        : 'Roblox needs a square T-shirt image; 512 × 512 is the size its docs use as an example.'
      : `Expected ${info.width} × ${info.height} px but the design is ${pixels?.width ?? doc.canvas.width} × ${pixels?.height ?? doc.canvas.height} px.`,
  );

  add('format', 'pass', 'Format: PNG', 'Roblox accepts .png and .jpg. PNG keeps transparency and sharp edges.');

  const templateOk = doc.templateVersion === info.templateVersion;
  add(
    'template',
    templateOk ? 'pass' : 'warn',
    templateOk ? 'Template is up to date' : 'Older template version',
    templateOk ? 'Made with the current verified template layout.' : 'This design was made with an older template. Check it in the 3D preview before uploading.',
  );

  const visibleLayers = doc.layers.filter((l) => l.visible).length;
  if (!pixels) {
    add('render', 'fail', 'Couldn’t check the design', 'This phone couldn’t draw the design for checking. Close other apps and try again.');
    return summarize(items);
  }
  // When clearing outside the parts, only pixels inside them end up in the file (always all of them for T-shirts).
  const willClear = classic && opts.clearOutside;
  const exportedPixels = willClear ? pixels.visiblePixels - pixels.visibleOutside : pixels.visiblePixels;
  const nothingDrawn = (visibleLayers === 0 && !doc.canvas.background) || pixels.visiblePixels === 0;
  const empty = nothingDrawn || exportedPixels <= 0;
  const allCleared = !nothingDrawn && empty;
  add(
    'empty',
    empty ? 'fail' : 'pass',
    empty ? 'The design is empty' : 'Design has content',
    allCleared
      ? 'Everything is outside the clothing parts and will be cleared, so nothing would show on the avatar. Move your design onto the parts, or turn off “Clear outside the parts”.'
      : empty
        ? 'Nothing would show on the avatar. Add colour, a pattern or a picture first.'
        : `${visibleLayers} visible layer${visibleLayers === 1 ? '' : 's'}.`,
  );

  if (classic) {
    const seeThrough = pixels.seeThroughInArea;
    add(
      'transparency',
      seeThrough === 0 ? 'pass' : 'warn',
      seeThrough === 0 ? 'Every part is covered' : `${pct(seeThrough, pixels.areaPixels)}% of the parts are see-through`,
      seeThrough === 0
        ? 'No skin will show through the clothing.'
        : 'The avatar’s skin (or other clothing) shows through see-through areas. That’s fine if it’s on purpose.',
    );
    if (pixels.visibleOutside > 0) {
      add(
        'outside',
        opts.clearOutside ? 'pass' : 'warn',
        opts.clearOutside ? 'Areas outside the parts will be cleared' : 'Content outside the template parts',
        opts.clearOutside
          ? 'Roblox ignores everything outside the parts, so the exported file leaves it empty.'
          : 'Roblox ignores everything outside the parts. Turn on “Clear outside the parts” for a cleaner file.',
      );
    }
  } else {
    add(
      'transparency',
      'pass',
      pixels.seeThroughInArea === 0 ? 'No see-through areas' : 'Has see-through areas',
      pixels.seeThroughInArea === 0 ? 'The whole square is covered.' : 'See-through areas let the shirt underneath show, which is normal for T-shirts.',
    );
  }

  if (opts.fileSize !== undefined) {
    const large = opts.fileSize > LARGE_FILE_BYTES;
    add(
      'filesize',
      large ? 'warn' : 'pass',
      `File size: ${formatBytes(opts.fileSize)}`,
      large
        ? 'This is a large file. Roblox doesn’t publish a size limit for classic clothing, but big files can fail to upload on mobile data.'
        : 'Roblox doesn’t publish a size limit for classic clothing; this size is comfortable.',
    );
  }
  return summarize(items);
}

function summarize(items: CheckItem[]): ValidationResult {
  const count = (l: CheckLevel) => items.filter((i) => i.level === l).length;
  const failures = count('fail');
  return { items, passed: count('pass'), warnings: count('warn'), failures, canExport: failures === 0 };
}
