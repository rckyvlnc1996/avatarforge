import { BoxGeometry, Color } from 'three';
import { describe, expect, it } from 'vitest';
import { createAccessoryDocument, CURRENT_SCHEMA_VERSION, migrateProject, SURFACE_PATTERN_KINDS, type AccessoryDesign, type PartPattern } from '../core/schema';
import { ATLAS_PADDING, islandKind, layoutAtlas, paintAtlas } from './atlas';
import { bakeAccessory } from './exportGlb';
import { createPart } from './parts';
import { boxUv, patternMix, patternPixels } from './pattern';

const pat = (kind: PartPattern['kind'], extra: Partial<PartPattern> = {}): PartPattern => ({ kind, color: '#000000', scale: 4, rotation: 0, ...extra });

describe('surface patterns', () => {
  it('every pattern mixes both colours and stays within 0..1', () => {
    for (const kind of SURFACE_PATTERN_KINDS) {
      let lo = 1;
      let hi = 0;
      for (let i = 0; i < 64; i++)
        for (let j = 0; j < 64; j++) {
          const m = patternMix(pat(kind), i / 63, j / 63);
          expect(m).toBeGreaterThanOrEqual(0);
          expect(m).toBeLessThanOrEqual(1);
          lo = Math.min(lo, m);
          hi = Math.max(hi, m);
        }
      expect(hi - lo, kind).toBeGreaterThan(0.5);
    }
  });

  it('stripes follow scale and rotation', () => {
    const count = (p: PartPattern, alongU: boolean) => {
      let changes = 0;
      let prev = -1;
      for (let i = 0; i < 400; i++) {
        const t = (i + 0.5) / 400;
        const m = alongU ? patternMix(p, t, 0.5) : patternMix(p, 0.5, t);
        if (prev >= 0 && m !== prev) changes++;
        prev = m;
      }
      return changes;
    };
    expect(count(pat('stripes', { scale: 4 }), true)).toBe(7);
    expect(count(pat('stripes', { scale: 8 }), true)).toBe(15);
    expect(count(pat('stripes', { scale: 4 }), false)).toBe(0);
    expect(count(pat('stripes', { scale: 4, rotation: 90 }), false)).toBeGreaterThanOrEqual(6);
  });

  it('paints an sRGB preview square', () => {
    const px = patternPixels(pat('checker', { color: '#ffffff', scale: 2 }), '#000000', 8);
    expect(px.length).toBe(8 * 8 * 4);
    expect([px[0], px[3]]).toEqual([0, 255]);
    expect(px[(0 * 8 + 4) * 4]).toBe(255);
  });

  it('box UVs stay in 0..1 and use the facing side', () => {
    const geo = new BoxGeometry(2, 1, 1);
    const uv = boxUv(geo);
    expect(uv.length).toBe(geo.getAttribute('position').count * 2);
    for (const v of uv) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

function design(patterned: boolean): AccessoryDesign {
  const doc = createAccessoryDocument('P');
  const part = createPart('crown');
  if (patterned) part.pattern = pat('checker', { color: '#ff0000' });
  return { ...doc.accessory!, palette: { primary: '#0000ff', secondary: '#0000ff', accent: '#0000ff' }, parts: [{ ...part, colorRole: 'primary' }] };
}

describe('pattern atlas islands', () => {
  it('patterned parts get a large pattern island; flat ones stay solid', () => {
    expect(islandKind({ kind: 'crown', pattern: pat('dots') })).toBe('pattern');
    expect(islandKind({ kind: 'crown' })).toBe('solid');
    expect(islandKind({ kind: 'hair-bob', pattern: pat('dots') })).toBe('hair');
    const { islands } = layoutAtlas(['pattern', 'solid']);
    expect(islands[0]!.w % 4).toBe(0);
    expect(islands[1]!.x - (islands[0]!.x + islands[0]!.w)).toBeGreaterThanOrEqual(ATLAS_PADDING);
  });

  it('bakes the pattern (both colours) into the island and only there', () => {
    const d = design(true);
    const baked = bakeAccessory(d)!;
    const is = baked.layout.islands[0]!;
    expect(is.kind).toBe('pattern');
    const { size, pixels } = baked.image;
    let red = 0;
    let blue = 0;
    for (let y = is.y; y < is.y + is.h; y++)
      for (let x = is.x; x < is.x + is.w; x++) {
        const o = (y * size + x) * 4;
        if (pixels[o]! > 200 && pixels[o + 2]! < 50) red++;
        if (pixels[o + 2]! > 200 && pixels[o]! < 50) blue++;
      }
    expect(red).toBeGreaterThan(100);
    expect(blue).toBeGreaterThan(100);
    // Pixels well outside the island (past the dilation) keep the grey background.
    const o = ((is.y + is.h + 12) * size + is.x) * 4;
    expect(pixels[o]).toBe(128);
    // UVs land inside the island.
    const uv = baked.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i) * size).toBeGreaterThanOrEqual(is.x);
      expect(uv.getX(i) * size).toBeLessThanOrEqual(is.x + is.w);
      expect(uv.getY(i) * size).toBeGreaterThanOrEqual(is.y);
      expect(uv.getY(i) * size).toBeLessThanOrEqual(is.y + is.h);
    }
    baked.geometry.dispose();
  });

  it('a flat part paints only its colour', () => {
    const d = design(false);
    const layout = layoutAtlas(d.parts.map(islandKind));
    const img = paintAtlas(d, d.parts, layout);
    const is = layout.islands[0]!;
    const o = ((is.y + 2) * img.size + is.x + 2) * 4;
    expect([img.pixels[o], img.pixels[o + 2]]).toEqual([0, 255]);
    expect(new Color('#0000ff').b).toBe(1);
  });
});

describe('pattern schema (v12)', () => {
  it('old projects migrate with flat colours; patterns round-trip and are clamped', () => {
    const doc = createAccessoryDocument('Old');
    doc.accessory!.parts = [createPart('crown')];
    const v11 = { ...JSON.parse(JSON.stringify(doc)), schemaVersion: 11 };
    const migrated = migrateProject(v11);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.accessory!.parts[0]!.pattern).toBeUndefined();

    const raw = JSON.parse(JSON.stringify(doc));
    raw.accessory.parts[0].pattern = { kind: 'weave', color: '#ABCDEF', scale: 99, rotation: -500 };
    const p = migrateProject(raw).accessory!.parts[0]!.pattern!;
    expect(p).toEqual({ kind: 'weave', color: '#abcdef', scale: 16, rotation: -180 });

    raw.accessory.parts[0].pattern = { kind: 'nope' };
    expect(migrateProject(raw).accessory!.parts[0]!.pattern!.kind).toBe('stripes');
  });
});
