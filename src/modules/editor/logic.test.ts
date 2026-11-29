import { describe, expect, it } from 'vitest';
import { createProjectDocument } from '../core/schema';
import { floodFillMask, applyMask, hexToRgba, rgbToHex } from './floodFill';
import { History, artOf, applyArt, referencedAssets, type ArtState } from './history';
import { fitWithin, downscaleSize, placeInRect, validateImageFile, ImageImportError } from './imageImport';
import {
  duplicateLayer, hitTest, insertLayer, makeFill, makeImage, makePaint, makeShape, moveLayer, removeLayer,
  resizeFromHandle, rotationFromHandle, toLocal, toWorld, updateLayer,
} from './layers';
import { fitView, pinchView, toCanvas, toScreen } from './view';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

describe('layer operations', () => {
  it('inserts, updates, duplicates, reorders and removes without mutating', () => {
    const a = makeFill('#ff0000', box(0, 0, 10, 10));
    const b = makeShape('rect', box(5, 5, 10, 10), '#00ff00', 4);
    let layers = insertLayer([], a);
    layers = insertLayer(layers, b);
    const c = makeFill('#0000ff', box(0, 0, 1, 1));
    const withC = insertLayer(layers, c, a.id);
    expect(withC.map((l) => l.id)).toEqual([a.id, c.id, b.id]);
    expect(layers).toHaveLength(2);

    const { layers: dup, copy } = duplicateLayer(withC, b.id);
    expect(dup).toHaveLength(4);
    expect(copy).toMatchObject({ x: 17, y: 17, name: 'Rectangle copy' });
    expect(copy!.id).not.toBe(b.id);

    expect(moveLayer(withC, a.id, 1).map((l) => l.id)).toEqual([c.id, a.id, b.id]);
    expect(moveLayer(withC, a.id, -1)).toBe(withC);
    expect(updateLayer(withC, c.id, { opacity: 0.5 })[1]!.opacity).toBe(0.5);
    expect(removeLayer(withC, c.id).map((l) => l.id)).toEqual([a.id, b.id]);
  });

  it('hit-tests topmost visible unlocked layers, preferring objects over drawings', () => {
    const fill = makeFill('#fff', box(0, 0, 100, 100));
    const paint = makePaint('asset', { width: 100, height: 100 });
    const rect = { ...makeShape('rect', box(40, 40, 20, 20), '#000', 2), locked: false };
    const layers = [fill, rect, paint];
    expect(hitTest(layers, { x: 50, y: 50 })?.id).toBe(rect.id);
    expect(hitTest(layers, { x: 10, y: 10 })?.id).toBe(fill.id);
    expect(hitTest([paint], { x: 10, y: 10 })?.id).toBe(paint.id);
    expect(hitTest([{ ...rect, locked: true }], { x: 50, y: 50 })).toBeNull();
    expect(hitTest([{ ...rect, visible: false }], { x: 50, y: 50 })).toBeNull();
  });

  it('hit-tests rotated boxes and lines', () => {
    const r = { ...makeShape('rect', box(0, 40, 100, 20), '#000', 2), rotation: 90 };
    expect(hitTest([r], { x: 50, y: 5 })).not.toBeNull();
    expect(hitTest([r], { x: 5, y: 50 })).toBeNull();
    const line = makeShape('line', box(0, 0, 100, 100), '#000', 6);
    expect(hitTest([line], { x: 50, y: 52 })).not.toBeNull();
    expect(hitTest([line], { x: 80, y: 20 })).toBeNull();
  });

  it('converts between local and world coordinates', () => {
    const l = { ...box(10, 10, 40, 20), rotation: 30 };
    const w = toWorld(l, { x: 5, y: 7 });
    const back = toLocal(l, w);
    expect(back.x).toBeCloseTo(5);
    expect(back.y).toBeCloseTo(7);
  });

  it('resizes from the corner handle keeping the top-left fixed; images keep aspect', () => {
    const r = makeShape('rect', box(10, 10, 20, 10), '#000', 2);
    expect(resizeFromHandle(r, { x: 50, y: 40 })).toMatchObject({ x: 10, y: 10, width: 40, height: 30 });
    const img = makeImage('a', box(0, 0, 40, 20));
    const p = resizeFromHandle(img, { x: 80, y: 40 });
    expect(p.width! / p.height!).toBeCloseTo(2);
    expect(p.width).toBeCloseTo(80);
  });

  it('rotates from the handle with 15° snapping', () => {
    const l = box(0, 0, 100, 100);
    expect(rotationFromHandle(l, { x: 50, y: -100 })).toBe(0);
    expect(rotationFromHandle(l, { x: 200, y: 50 })).toBe(90);
    expect(rotationFromHandle(l, { x: 200, y: 52 })).toBe(90);
  });
});

describe('undo/redo history', () => {
  it('undoes and redoes art changes and keeps memory bounded', () => {
    const doc = createProjectDocument('tshirt', 'H');
    const h = new History(3);
    const s0 = artOf(doc);
    const s1: ArtState = { layers: [makeFill('#f00', box(0, 0, 1, 1))], background: null };
    h.push(s0);
    expect(h.undo(s1)).toBe(s0);
    expect(h.redo(s0)).toBe(s1);
    expect(h.canRedo).toBe(false);
    for (let i = 0; i < 10; i++) h.push({ layers: [], background: `#${i}` });
    let n = 0;
    let cur = s1;
    for (let next = h.undo(cur); next; next = h.undo(cur)) {
      cur = next;
      n++;
    }
    expect(n).toBe(3);
    expect(applyArt(doc, s1).layers).toBe(s1.layers);
  });

  it('clears redo after a new change and lists referenced assets', () => {
    const h = new History();
    const a = { layers: [], background: null };
    h.push(a);
    h.undo({ layers: [], background: '#fff' });
    expect(h.canRedo).toBe(true);
    h.push({ layers: [], background: '#000' });
    expect(h.canRedo).toBe(false);
    const ids = referencedAssets([{ layers: [makeImage('img1', box(0, 0, 1, 1)), makePaint('p1', { width: 1, height: 1 })], background: null }]);
    expect([...ids].sort()).toEqual(['img1', 'p1']);
  });
});

describe('flood fill', () => {
  // 5×3 image: left 2 columns red, column 2 black wall, right 2 columns red.
  const make = () => {
    const w = 5, h = 3;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const wall = x === 2;
      data.set(wall ? [0, 0, 0, 255] : [255, 0, 0, 255], p);
    }
    return { width: w, height: h, data };
  };

  it('fills only the contiguous area', () => {
    const img = make();
    const mask = floodFillMask(img, 0, 0);
    const filled = [...mask].reduce((a, b) => a + b, 0);
    expect(filled).toBe(6);
    expect(mask[3]).toBe(0);
    expect(applyMask(img, mask, '#00ff00')).toBe(6);
    expect([...img.data.slice(0, 4)]).toEqual([0, 255, 0, 255]);
  });

  it('respects tolerance and limit rectangles', () => {
    const img = make();
    expect([...floodFillMask(img, 0, 0, 255)].reduce((a, b) => a + b, 0)).toBe(15);
    expect([...floodFillMask(img, 0, 0, 32, { x: 0, y: 0, w: 1, h: 3 })].reduce((a, b) => a + b, 0)).toBe(3);
    expect([...floodFillMask(img, 9, 9)].reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('converts colours', () => {
    expect(hexToRgba('#0f8')).toEqual([0, 255, 136, 255]);
    expect(rgbToHex(255, 0, 16)).toBe('#ff0010');
  });
});

describe('image import math', () => {
  it('fits without stretching', () => {
    expect(fitWithin(200, 100, 100, 100)).toEqual({ width: 100, height: 50 });
    expect(fitWithin(100, 400, 512, 512)).toEqual({ width: 128, height: 512 });
    expect(placeInRect(200, 100, { x: 10, y: 10, w: 100, h: 100 })).toEqual({ x: 10, y: 35, width: 100, height: 50 });
  });

  it('downscales only large images', () => {
    expect(downscaleSize(4000, 2000)).toEqual({ width: 1024, height: 512 });
    expect(downscaleSize(300, 200)).toEqual({ width: 300, height: 200 });
  });

  it('validates type and size', () => {
    expect(validateImageFile({ type: 'image/webp', size: 10, name: 'a.webp' })).toBe('image/webp');
    expect(() => validateImageFile({ type: 'image/gif', size: 10, name: 'a.gif' })).toThrow(ImageImportError);
    expect(() => validateImageFile({ type: 'image/png', size: 0, name: 'e.png' })).toThrow(/empty/);
    expect(() => validateImageFile({ type: 'image/png', size: 99e6, name: 'big.png' })).toThrow(/limit/);
  });
});

describe('view transform', () => {
  it('fits, maps both ways and pinches around the fingers', () => {
    const v = fitView({ width: 400, height: 800 }, { width: 585, height: 559 });
    const p = toScreen(v, { x: 100, y: 200 });
    expect(toCanvas(v, p).x).toBeCloseTo(100);
    const mid = { x: 200, y: 400 };
    const anchor = toCanvas(v, mid);
    const z = pinchView(v, mid, 100, mid, 200, v.scale);
    expect(z.scale).toBeCloseTo(v.scale * 2);
    expect(toCanvas(z, mid).x).toBeCloseTo(anchor.x);
    expect(pinchView(v, mid, 100, mid, 1e6, v.scale).scale).toBeCloseTo(v.scale * 16);
  });
});
