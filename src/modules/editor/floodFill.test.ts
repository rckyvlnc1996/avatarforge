import { describe, expect, it } from 'vitest';
import { applyMask, floodFillMask, hexToRgba, rgbToHex, type Pixels } from './floodFill';

/** Builds pixels from rows of characters: '.' transparent, '#' black, 'r' red. */
function img(rows: string[]): Pixels {
  const height = rows.length;
  const width = rows[0]!.length;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const rgba = ch === '#' ? [0, 0, 0, 255] : ch === 'r' ? [255, 0, 0, 255] : [0, 0, 0, 0];
      data.set(rgba, (y * width + x) * 4);
    }),
  );
  return { width, height, data };
}

const count = (m: Uint8Array) => m.reduce((n, v) => n + v, 0);

describe('floodFillMask', () => {
  const shape = img([
    '.....',
    '.###.',
    '.#..#',
    '.###.',
    '.....',
  ]);

  it('fills only the connected area of the same colour', () => {
    expect(count(floodFillMask(shape, 2, 2, 0))).toBe(2); // inside the ring
    expect(count(floodFillMask(shape, 0, 0, 0))).toBe(25 - 8 - 2 + 0); // outside wraps around (ring is open on the right)
    expect(count(floodFillMask(shape, 1, 1, 0))).toBe(7); // the ring; (4,2) only touches it diagonally so 4-way fill skips it
  });

  it('stays inside a limit rectangle (one template face)', () => {
    const m = floodFillMask(shape, 0, 0, 0, { x: 0, y: 0, w: 2, h: 5 });
    expect(count(m)).toBe(7); // column 0 (5) + the two transparent ends of column 1
  });

  it('uses tolerance for near colours and ignores out-of-range seeds', () => {
    const p = img(['rr']);
    p.data[4] = 240; // second pixel slightly different red
    expect(count(floodFillMask(p, 0, 0, 0))).toBe(1);
    expect(count(floodFillMask(p, 0, 0, 20))).toBe(2);
    expect(count(floodFillMask(p, 9, 9))).toBe(0);
  });

  it('writes the colour into masked pixels', () => {
    const p = img(['..']);
    const m = floodFillMask(p, 0, 0, 0);
    expect(applyMask(p, m, '#3366ff')).toBe(2);
    expect([...p.data.slice(0, 4)]).toEqual([0x33, 0x66, 0xff, 255]);
  });
});

describe('colour helpers', () => {
  it('converts hex ↔ rgb', () => {
    expect(hexToRgba('#abc')).toEqual([0xaa, 0xbb, 0xcc, 255]);
    expect(rgbToHex(255, 0, 16)).toBe('#ff0010');
  });
});
