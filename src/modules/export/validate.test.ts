import { describe, expect, it } from 'vitest';
import { createProjectDocument, type ProjectDocument } from '../core/schema';
import { CLASSIC_TEMPLATE } from '../templates/geometry';
import { analyzePixels, clearOutsideParts, clothingAreaMask, LARGE_FILE_BYTES, validateDesign } from './validate';

const W = 585;
const H = 559;
const fillLayer = { id: 'f', type: 'fill' as const, name: 'Base', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: W, height: H, rotation: 0, color: '#ff0000', regionId: null };

function shirt(layers: ProjectDocument['layers'] = [fillLayer]): ProjectDocument {
  return { ...createProjectDocument('shirt', 'Test'), layers } as ProjectDocument;
}

/** RGBA buffer with the given alpha everywhere, then `inside` alpha within the template parts. */
function pixels(w: number, h: number, outsideAlpha: number, insideAlpha: number, clothing: ProjectDocument['clothingType'] = 'shirt') {
  const data = new Uint8ClampedArray(w * h * 4);
  const mask = clothingAreaMask(clothing, w, h);
  for (let i = 0; i < w * h; i++) data[i * 4 + 3] = mask[i] ? insideAlpha : outsideAlpha;
  return data;
}

const levels = (r: ReturnType<typeof validateDesign>) => Object.fromEntries(r.items.map((i) => [i.id, i.level]));

describe('clothingAreaMask', () => {
  it('covers exactly the 18 template regions for Shirts and Pants', () => {
    const mask = clothingAreaMask('shirt', W, H);
    const area = CLASSIC_TEMPLATE.regions.reduce((s, r) => s + r.w * r.h, 0);
    expect(mask.reduce((s, v) => s + v, 0)).toBe(area);
    expect(mask[74 * W + 231]).toBe(1); // torso front top-left corner
    expect(mask[0]).toBe(0);
  });
  it('covers the whole canvas for a T-shirt', () => {
    expect(clothingAreaMask('tshirt', 512, 512).every((v) => v === 1)).toBe(true);
  });
});

describe('validateDesign', () => {
  it('passes a fully covered shirt of the right size', () => {
    const r = validateDesign(shirt(), analyzePixels(pixels(W, H, 0, 255), W, H, 'shirt'), { clearOutside: true });
    expect(r.canExport).toBe(true);
    expect(r.failures).toBe(0);
    expect(r.warnings).toBe(0);
    expect(levels(r)).toMatchObject({ type: 'pass', dimensions: 'pass', format: 'pass', template: 'pass', empty: 'pass', transparency: 'pass' });
  });

  it('fails an empty design', () => {
    const r = validateDesign(shirt([]), analyzePixels(pixels(W, H, 0, 0), W, H, 'shirt'), { clearOutside: true });
    expect(levels(r).empty).toBe('fail');
    expect(r.canExport).toBe(false);
  });
  it('fails a design whose content is only outside the parts when clearing outside', () => {
    const analysis = analyzePixels(pixels(W, H, 255, 0), W, H, 'shirt');
    const cleared = validateDesign(shirt(), analysis, { clearOutside: true });
    expect(levels(cleared).empty).toBe('fail');
    expect(cleared.canExport).toBe(false);
    expect(cleared.items.find((i) => i.id === 'empty')?.detail).toMatch(/Everything is outside the clothing parts and will be cleared/);
    // Without clearing, the pixels stay in the file, so it isn't empty (just warned about).
    const kept = validateDesign(shirt(), analysis, { clearOutside: false });
    expect(levels(kept)).toMatchObject({ empty: 'pass', outside: 'warn' });
  });

  it('fails when the design could not be rendered', () => {
    const r = validateDesign(shirt(), null, { clearOutside: true });
    expect(levels(r).render).toBe('fail');
    expect(r.canExport).toBe(false);
  });

  it('fails the wrong size', () => {
    const doc = { ...shirt(), canvas: { width: 600, height: 559, background: null } };
    const r = validateDesign(doc, analyzePixels(pixels(600, 559, 0, 255), 600, 559, 'shirt'), { clearOutside: true });
    expect(levels(r).dimensions).toBe('fail');
  });

  it('warns about see-through parts on Shirts and Pants but not T-shirts', () => {
    const half = pixels(W, H, 0, 128);
    expect(levels(validateDesign(shirt(), analyzePixels(half, W, H, 'shirt'), { clearOutside: true })).transparency).toBe('warn');
    const tee = { ...createProjectDocument('tshirt', 'Tee'), layers: [fillLayer] } as ProjectDocument;
    const r = validateDesign(tee, analyzePixels(pixels(512, 512, 0, 128, 'tshirt'), 512, 512, 'tshirt'), { clearOutside: true });
    expect(levels(r).transparency).toBe('pass');
    expect(r.items.some((i) => i.id === 'outside')).toBe(false);
  });

  it('reports content outside the parts: pass when it will be cleared, warn when kept', () => {
    const a = analyzePixels(pixels(W, H, 255, 255), W, H, 'shirt');
    expect(a.visibleOutside).toBe(W * H - a.areaPixels);
    expect(levels(validateDesign(shirt(), a, { clearOutside: true })).outside).toBe('pass');
    expect(levels(validateDesign(shirt(), a, { clearOutside: false })).outside).toBe('warn');
  });

  it('warns on an outdated template version', () => {
    const doc = { ...shirt(), templateVersion: 'old' };
    expect(levels(validateDesign(doc, analyzePixels(pixels(W, H, 0, 255), W, H, 'shirt'), { clearOutside: true })).template).toBe('warn');
  });

  it('checks the file size once it is known', () => {
    const a = analyzePixels(pixels(W, H, 0, 255), W, H, 'shirt');
    expect(levels(validateDesign(shirt(), a, { clearOutside: true, fileSize: 50_000 })).filesize).toBe('pass');
    expect(levels(validateDesign(shirt(), a, { clearOutside: true, fileSize: LARGE_FILE_BYTES + 1 })).filesize).toBe('warn');
  });
});

describe('clearOutsideParts', () => {
  it('erases only pixels outside the template parts', () => {
    const data = pixels(W, H, 255, 255);
    clearOutsideParts(data, W, H, 'shirt');
    const a = analyzePixels(data, W, H, 'shirt');
    expect(a.visibleOutside).toBe(0);
    expect(a.seeThroughInArea).toBe(0);
  });
  it('leaves T-shirts untouched', () => {
    const data = pixels(512, 512, 255, 255, 'tshirt');
    clearOutsideParts(data, 512, 512, 'tshirt');
    expect(analyzePixels(data, 512, 512, 'tshirt').visiblePixels).toBe(512 * 512);
  });
});
