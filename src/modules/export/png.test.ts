import { describe, expect, it } from 'vitest';
import { exportFileName, readPngSize, verifyPng } from './png';

/** Minimal PNG header (signature + IHDR start) for the given size. */
function pngHeader(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const v = new DataView(b.buffer);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return b;
}

describe('PNG checks', () => {
  it('reads the size from the PNG header', () => {
    expect(readPngSize(pngHeader(585, 559))).toEqual({ width: 585, height: 559 });
    expect(readPngSize(new Uint8Array(30))).toBeNull();
  });

  it('accepts a PNG of the right size and rejects wrong size, non-PNG and empty files', async () => {
    await expect(verifyPng(new Blob([pngHeader(512, 512) as BlobPart]), 512, 512)).resolves.toBeUndefined();
    await expect(verifyPng(new Blob([pngHeader(500, 512) as BlobPart]), 512, 512)).rejects.toThrow(/500 × 512/);
    await expect(verifyPng(new Blob(['not a png at all, just some text']), 512, 512)).rejects.toThrow(/valid PNG/);
    await expect(verifyPng(new Blob([]), 512, 512)).rejects.toThrow(/empty/);
  });

  it('makes safe file names', () => {
    expect(exportFileName({ name: 'Purple Flames!!', clothingType: 'shirt' }, 'shirt', 'png')).toBe('purple-flames-shirt.png');
    expect(exportFileName({ name: 'Café Tee', clothingType: 'tshirt' }, 'tshirt', 'png')).toBe('cafe-tee-tshirt.png');
    expect(exportFileName({ name: '???', clothingType: 'pants' }, 'pants', 'png')).toBe('design-pants.png');
  });
});
