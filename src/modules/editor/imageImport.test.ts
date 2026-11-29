import { describe, expect, it } from 'vitest';
import { downscaleSize, fitWithin, ImageImportError, MAX_IMPORT_BYTES, placeInRect, probeImageSize, validateImageFile } from './imageImport';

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

describe('probeImageSize', () => {
  const bytes = (...parts: (number[] | string)[]) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
  const be16 = (n: number) => [n >> 8, n & 0xff];
  const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];

  it('reads PNG sizes', () => {
    const png = bytes([0x89], 'PNG', [13, 10, 26, 10], be32(13), 'IHDR', be32(4000), be32(3000), [8, 6, 0, 0, 0]);
    expect(probeImageSize(png)).toEqual({ width: 4000, height: 3000 });
  });

  it('reads JPEG sizes and swaps them for EXIF-rotated photos', () => {
    const sof = [0xff, 0xc0, ...be16(17), 8, ...be16(3000), ...be16(4000), 3, ...new Array(9).fill(0)];
    expect(probeImageSize(bytes([0xff, 0xd8], sof))).toEqual({ width: 4000, height: 3000 });
    // APP1 Exif, big-endian TIFF with one IFD entry: Orientation (0x0112) = 6 (rotate 90°).
    const tiff = [...'MM'.split('').map((c) => c.charCodeAt(0)), 0, 42, ...be32(8), ...be16(1), ...be16(0x0112), ...be16(3), ...be32(1), ...be16(6), 0, 0, ...be32(0)];
    const app1 = [0xff, 0xe1, ...be16(2 + 6 + tiff.length), ...'Exif'.split('').map((c) => c.charCodeAt(0)), 0, 0, ...tiff];
    expect(probeImageSize(bytes([0xff, 0xd8], app1, sof))).toEqual({ width: 3000, height: 4000 });
  });

  it('reads extended WEBP sizes and rejects unknown data', () => {
    const webp = bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0], [0, 0, 0, 0], [0x9f, 0x0f, 0], [0xb7, 0x0b, 0], [0, 0]);
    expect(probeImageSize(webp)).toEqual({ width: 4000, height: 3000 });
    expect(probeImageSize(bytes('GIF89a'))).toBeNull();
  });
});
