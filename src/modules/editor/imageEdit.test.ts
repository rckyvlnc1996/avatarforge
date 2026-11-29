import { describe, expect, it } from 'vitest';
import { migrateProject, normalizeAdjust, normalizeCrop, NO_ADJUST, NO_CROP, createProjectDocument } from '../core/schema';
import { cropPatch, layerCenter, makeImage, toWorld } from './layers';
import { adjustFilter } from './render';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('image crop', () => {
  it('shrinks the layer box with the visible part and keeps the kept pixels in place', () => {
    const img = makeImage('a', { x: 100, y: 50, width: 200, height: 100 });
    const patch = cropPatch(img, { left: 0.25, top: 0, right: 0, bottom: 0.5 });
    close(patch.width!, 150);
    close(patch.height!, 50);
    // The right-bottom corner of the visible part (originally x=300) and the top edge (y=50) don't move.
    close(patch.x! + patch.width!, 300);
    close(patch.y!, 50);
  });

  it('undoing a crop restores the original box exactly', () => {
    const img = { ...makeImage('a', { x: 10, y: 20, width: 120, height: 80 }), rotation: 30 };
    const cropped = { ...img, ...cropPatch(img, { left: 0.1, top: 0.2, right: 0.3, bottom: 0.05 }) };
    const back = cropPatch(cropped, NO_CROP);
    close(back.x!, 10);
    close(back.y!, 20);
    close(back.width!, 120);
    close(back.height!, 80);
  });

  it('keeps visible pixels in place on a rotated layer', () => {
    const img = { ...makeImage('a', { x: 0, y: 0, width: 100, height: 100 }), rotation: 90 };
    // Local top-right corner of the source before cropping.
    const corner = toWorld(img, { x: 100, y: 0 });
    const cropped = { ...img, ...cropPatch(img, { left: 0.5, top: 0, right: 0, bottom: 0.5 }) };
    const after = toWorld(cropped, { x: cropped.width, y: 0 });
    close(after.x, corner.x);
    close(after.y, corner.y);
    // The centre moved, because the kept quarter isn't centred.
    expect(layerCenter(cropped)).not.toEqual(layerCenter(img));
  });

  it('clamps crops so at least 10% of each axis stays visible', () => {
    expect(normalizeCrop({ left: 0.8, right: 0.8, top: -1, bottom: 'x' })).toEqual({ left: 0.45, right: 0.45, top: 0, bottom: 0 });
    expect(normalizeCrop(null)).toEqual(NO_CROP);
  });
});

describe('image colour adjustment', () => {
  it('builds a canvas filter only for changed values', () => {
    expect(adjustFilter(NO_ADJUST)).toBe('none');
    expect(adjustFilter({ brightness: 120, contrast: 100, saturation: 0 })).toBe('brightness(120%) saturate(0%)');
  });

  it('clamps adjustments to 0–200%', () => {
    expect(normalizeAdjust({ brightness: 999, contrast: -5 })).toEqual({ brightness: 200, contrast: 0, saturation: 100 });
  });
});

describe('older image layers', () => {
  it('get no crop and no adjustment when loaded', () => {
    const doc = createProjectDocument('tshirt', 'Old');
    const raw = {
      ...doc,
      layers: [{ id: 'i', type: 'image', name: 'Pic', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 10, height: 10, rotation: 0, assetId: 'x' }],
    };
    const loaded = migrateProject(JSON.parse(JSON.stringify(raw)));
    expect(loaded.layers[0]).toMatchObject({ crop: NO_CROP, adjust: NO_ADJUST });
  });
});
