import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { emptyAccessory, type AccessoryDesign, type AccessoryPart } from '../core/schema';
import { ATLAS_PADDING, hairV, type Island } from './atlas';
import { auraPalette } from './aura';
import { bakeAccessory } from './exportGlb';
import { hairPalette } from './hair';
import { createPart } from './parts';
import { partMaterialColors } from './view';

/**
 * Colour management: hex strings are sRGB, `new Color(hex)` is linear (three.js ColorManagement), materials and vertex
 * colours take linear values, and every pixel of the export's sRGB atlas is converted back. Mid-tones are used on
 * purpose: 0 and 255 look the same in either space and hide gamma bugs.
 */

const design = (parts: AccessoryPart[], over: Partial<AccessoryDesign> = {}): AccessoryDesign => ({ ...emptyAccessory('HatAttachment'), parts, ...over });

function bake(d: AccessoryDesign) {
  const baked = bakeAccessory(d)!;
  baked.geometry.dispose();
  const { size } = baked.layout;
  const px = (x: number, y: number) => {
    const o = (y * size + x) * 4;
    return [...baked.image.pixels.slice(o, o + 3)] as [number, number, number];
  };
  const centre = (is: Island) => px(is.x + (is.w >> 1), is.y + (is.h >> 1));
  return { ...baked, px, centre };
}

const near = (got: number[], want: number[], tol = 2) => {
  expect(got).toHaveLength(want.length);
  got.forEach((v, i) => expect(Math.abs(v - want[i]!), `${JSON.stringify(got)} vs ${JSON.stringify(want)}`).toBeLessThanOrEqual(tol));
};

describe('atlas colours are sRGB', () => {
  it('paints solid parts in the chosen colour (#808080 → 128, #7c3aed → 124, 58, 237)', () => {
    const b = bake(design([createPart('cap'), { ...createPart('crown'), colorRole: 'secondary' }], { palette: { primary: '#808080', secondary: '#7c3aed', accent: '#000000' } }));
    near(b.centre(b.layout.islands[0]!), [128, 128, 128]);
    near(b.centre(b.layout.islands[1]!), [124, 58, 237]);
  });

  it('paints hair #3b2416 as 59, 36, 22 (no double linearisation)', () => {
    const b = bake(design([createPart('hair-cap')], { attachment: 'HairAttachment', hairColor: { root: '#3b2416', tip: '#3b2416', highlight: null } }));
    const is = b.layout.islands[0]!;
    expect(is.kind).toBe('hair');
    // At the tips on the top ridge the palette applies no shading or sheen: the pixel is the chosen colour.
    near(b.px(is.x + is.w - 1, Math.round(is.y + hairV(1, false) * (is.h - 1))), [59, 36, 22]);
    // Elsewhere it is shaded darker (never close to black).
    const [r] = b.px(is.x, Math.round(is.y + hairV(0.5, false) * (is.h - 1)));
    expect(r).toBeGreaterThan(40);
    expect(r).toBeLessThan(59);
  });

  it('keeps aura glow mid-tones', () => {
    const b = bake(design([createPart('aura-flame-ring')], { attachment: 'WaistBackAttachment', glowColor: { core: '#808080', edge: '#7c3aed' } }));
    const is = b.layout.islands[0]!;
    const row = is.y + (is.h >> 1);
    near(b.px(is.x, row), [128, 128, 128]);
    near(b.px(is.x + is.w - 1, row), [124, 58, 237]);
  });
});

describe('preview colours are linear, converted once', () => {
  it('hair and aura palettes return new Color(hex), not a second conversion', () => {
    const want = new Color('#3b2416');
    const hair = hairPalette({ root: '#3b2416', tip: '#3b2416', highlight: null })(1, 1, false, new Color());
    expect(hair.r).toBeCloseTo(want.r, 5);
    expect(hair.g).toBeCloseTo(want.g, 5);
    expect(hair.b).toBeCloseTo(want.b, 5);
    expect(hair.getHexString()).toBe('3b2416');
    const aura = auraPalette({ core: '#808080', edge: null })(0.5, new Color());
    expect(aura.equals(new Color('#808080'))).toBe(true);
  });

  it('a solid part’s material colour equals the Color from its hex', () => {
    const d = design([createPart('cap')], { palette: { primary: '#7c3aed', secondary: '#808080', accent: '#000000' } });
    const { color, emissive } = partMaterialColors(d, d.parts[0]!, 'solid');
    expect(color.equals(new Color('#7c3aed'))).toBe(true);
    expect(color.getHexString()).toBe('7c3aed');
    expect(emissive.getHex()).toBe(0); // matte: no glow
    const glow = partMaterialColors(d, { ...d.parts[0]!, material: 'emissive' }, 'solid').emissive;
    expect(glow.r / color.r).toBeCloseTo(0.9, 5);
    expect(partMaterialColors(d, d.parts[0]!, 'hair').color.getHex()).toBe(0xffffff);
  });
});

describe('atlas bleed', () => {
  it('keeps neighbouring islands apart at mip level 2 (16 px padding with edge dilation)', () => {
    expect(ATLAS_PADDING).toBeGreaterThanOrEqual(16);
    const parts = [createPart('cap'), { ...createPart('crown'), colorRole: 'secondary' as const }, createPart('hair-cap'), { ...createPart('halo'), colorRole: 'accent' as const }];
    const b = bake(design(parts, { palette: { primary: '#ff0000', secondary: '#00ff00', accent: '#0000ff' }, hairColor: { root: '#ffffff', tip: null, highlight: null } }));
    const { size, islands } = b.layout;
    // Box-filtered mip level 2 (each texel averages a 4 × 4 block), like a GPU's mip chain.
    const m = size / 4;
    const mip = (mx: number, my: number) => {
      const sum = [0, 0, 0];
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) b.px(mx * 4 + x, my * 4 + y).forEach((v, i) => (sum[i]! += v));
      return sum.map((v) => Math.round(v / 16));
    };
    for (const is of islands) {
      expect(is.x % 4).toBe(0);
      expect(is.y % 4).toBe(0);
      expect(is.w % 4).toBe(0);
      expect(is.h % 4).toBe(0);
    }
    for (const k of [0, 1, 3]) {
      const is = islands[k]!;
      const want = b.centre(is);
      // The island's mip texels plus one more on each side (what bilinear sampling at its edge can reach).
      for (let my = is.y / 4 - 1; my <= (is.y + is.h) / 4; my++) {
        for (let mx = is.x / 4 - 1; mx <= (is.x + is.w) / 4; mx++) {
          expect(mx >= 0 && my >= 0 && mx < m && my < m).toBe(true);
          expect(mip(mx, my), `island ${k} mip texel ${mx},${my}`).toEqual(want);
        }
      }
    }
  });
});
