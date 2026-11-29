import { describe, expect, it } from 'vitest';
import { downscaleSize, fitWithin, ImageImportError, MAX_IMPORT_BYTES, placeInRect, validateImageFile } from './imageImport';

describe('image import rules', () => {
  it('accepts PNG, JPEG and WEBP only, with a size limit', () => {
    expect(validateImageFile({ name: 'a.png', type: 'image/png', size: 10 })).toBe('image/png');
    expect(validateImageFile({ name: 'a.webp', type: 'image/webp', size: 10 })).toBe('image/webp');
    expect(() => validateImageFile({ name: 'a.gif', type: 'image/gif', size: 10 })).toThrow(ImageImportError);
    expect(() => validateImageFile({ name: 'a.png', type: 'image/png', size: 0 })).toThrow(/empty/);
    expect(() => validateImageFile({ name: 'big.jpg', type: 'image/jpeg', size: MAX_IMPORT_BYTES + 1 })).toThrow(/limit/);
  });

  it('fits without stretching (aspect ratio preserved)', () => {
    const wide = fitWithin(400, 100, 128, 128);
    expect(wide).toEqual({ width: 128, height: 32 });
    const tall = fitWithin(100, 400, 128, 128);
    expect(tall.width / tall.height).toBeCloseTo(0.25);
    expect(() => fitWithin(0, 10, 10, 10)).toThrow(ImageImportError);
  });

  it('only ever downscales stored pixels', () => {
    expect(downscaleSize(4000, 3000)).toEqual({ width: 1024, height: 768 });
    expect(downscaleSize(300, 200)).toEqual({ width: 300, height: 200 });
  });

  it('centres an image inside a template face', () => {
    expect(placeInRect(200, 100, { x: 231, y: 74, w: 128, h: 128 })).toEqual({ x: 231, y: 106, width: 128, height: 64 });
  });
});
