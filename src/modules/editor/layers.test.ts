import { describe, expect, it } from 'vitest';
import type { Layer } from '../core/schema';
import {
  duplicateLayer,
  hitTest,
  insertLayer,
  layerBounds,
  layerRows,
  makeFill,
  makePattern,
  toggleGroup,
  ungroupLayer,
  makeImage,
  makePaint,
  makeShape,
  makeText,
  moveLayer,
  removeLayer,
  resizeFromHandle,
  rotationFromHandle,
  toWorld,
  updateLayer,
} from './layers';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

describe('layer list operations', () => {
  const a = makeFill('#ff0000', box(0, 0, 10, 10), 'A');
  const b = makeFill('#00ff00', box(0, 0, 10, 10), 'B');
  const c = makeFill('#0000ff', box(0, 0, 10, 10), 'C');

  it('inserts above a layer or on top', () => {
    expect(insertLayer([a, b], c).map((l) => l.name)).toEqual(['A', 'B', 'C']);
    expect(insertLayer([a, b], c, a.id).map((l) => l.name)).toEqual(['A', 'C', 'B']);
  });

  it('reorders, removes and updates without mutating the input', () => {
    const list = [a, b, c];
    expect(moveLayer(list, a.id, 1).map((l) => l.name)).toEqual(['B', 'A', 'C']);
    expect(moveLayer(list, c.id, 1)).toBe(list); // already on top
    expect(moveLayer(list, c.id, -1).map((l) => l.name)).toEqual(['A', 'C', 'B']);
    expect(removeLayer(list, b.id).map((l) => l.name)).toEqual(['A', 'C']);
    const updated = updateLayer(list, b.id, { opacity: 0.5, name: 'B2' });
    expect(updated[1]).toMatchObject({ opacity: 0.5, name: 'B2', color: '#00ff00' });
    expect(list[1]!.opacity).toBe(1);
  });

  it('duplicates directly above with a new id, unlocked and nudged', () => {
    const locked = { ...a, locked: true } as Layer;
    const { layers, copy } = duplicateLayer([locked, b], locked.id);
    expect(layers).toHaveLength(3);
    expect(layers[1]).toBe(copy);
    expect(copy!.id).not.toBe(a.id);
    expect(copy).toMatchObject({ name: 'A copy', locked: false, x: 12, y: 12 });
  });

  it('keeps region colour fills in place when duplicated', () => {
    const region = makeFill('#fff', box(231, 74, 128, 128), 'Front', 'torso-F');
    expect(duplicateLayer([region], region.id).copy).toMatchObject({ x: 231, y: 74, regionId: 'torso-F' });
  });
});

describe('hit testing', () => {
  it('picks the topmost visible, unlocked layer and only falls back to drawings', () => {
    const base = makeFill('#fff', box(0, 0, 100, 100), 'Base');
    const shape = makeShape('rect', box(20, 20, 20, 20), '#000', 2);
    const paint = makePaint('asset', { width: 100, height: 100 });
    const layers = [base, shape, paint];
    expect(hitTest(layers, { x: 25, y: 25 })?.id).toBe(shape.id);
    expect(hitTest(layers, { x: 80, y: 80 })?.id).toBe(base.id);
    expect(hitTest([paint], { x: 80, y: 80 })?.id).toBe(paint.id);
    expect(hitTest([base, { ...shape, locked: true } as Layer], { x: 25, y: 25 })?.id).toBe(base.id);
    expect(hitTest([{ ...shape, visible: false } as Layer], { x: 25, y: 25 })).toBeNull();
  });

  it('respects rotation and hits lines near their segment', () => {
    const bar = { ...makeShape('rect', box(0, 45, 100, 10), '#000', 0), rotation: 90 } as Layer;
    expect(hitTest([bar], { x: 50, y: 10 })?.id).toBe(bar.id);
    expect(hitTest([bar], { x: 10, y: 50 })).toBeNull();
    const line = makeShape('line', box(0, 0, 100, 100), '#000', 4);
    expect(hitTest([line], { x: 50, y: 51 })?.id).toBe(line.id);
    expect(hitTest([line], { x: 50, y: 70 })).toBeNull();
    expect(hitTest([line], { x: 50, y: 70 }, 30)?.id).toBe(line.id);
  });
});

describe('transform handles', () => {
  it('resizes from the bottom-right corner keeping the top-left fixed', () => {
    const r = makeShape('rect', box(10, 10, 20, 20), '#000', 0);
    expect(resizeFromHandle(r, { x: 50, y: 40 })).toMatchObject({ x: 10, y: 10, width: 40, height: 30 });
  });

  it('keeps the rotated top-left corner in place', () => {
    const r = { ...makeShape('rect', box(0, 0, 40, 20), '#000', 0), rotation: 30 } as Layer;
    const before = toWorld(r, { x: 0, y: 0 });
    const patch = resizeFromHandle(r, toWorld(r, { x: 80, y: 50 }));
    const after = toWorld({ ...r, ...patch } as Layer, { x: 0, y: 0 });
    expect(patch.width).toBeCloseTo(80);
    expect(patch.height).toBeCloseTo(50);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('scales images proportionally and text by font size', () => {
    const img = makeImage('a', box(0, 0, 100, 50));
    const p = resizeFromHandle(img, { x: 200, y: 100 });
    expect(p.width! / p.height!).toBeCloseTo(2);
    const text = makeText('Hi', { x: 50, y: 50 }, '#000', 40);
    const tp = resizeFromHandle(text, { x: text.x + text.width * 2, y: text.y + text.height * 2 }) as Partial<typeof text>;
    expect(tp.fontSize).toBeCloseTo(80);
  });

  it('never shrinks below the minimum size', () => {
    const r = makeShape('rect', box(10, 10, 20, 20), '#000', 0);
    expect(resizeFromHandle(r, { x: 0, y: 0 })).toMatchObject({ width: 4, height: 4 });
  });

  it('moves a line’s end point instead of scaling it', () => {
    const line = makeShape('line', box(10, 10, 5, 5), '#000', 4);
    expect(resizeFromHandle(line, { x: 0, y: 40 })).toEqual({ width: -10, height: 30 });
    expect(layerBounds({ ...line, width: -10, height: 30 } as Layer)).toEqual({ x: 0, y: 10, width: 10, height: 30 });
  });

  it('rotates from the top handle and snaps near 15° steps', () => {
    const r = box(0, 0, 100, 100);
    expect(rotationFromHandle(r, { x: 50, y: -100 })).toBe(0);
    expect(rotationFromHandle(r, { x: 200, y: 50 })).toBe(90);
    expect(rotationFromHandle(r, { x: 50 + 100 * Math.sin(0.12), y: 50 - 100 * Math.cos(0.12) })).toBeCloseTo(6.9, 0);
    expect(rotationFromHandle(r, { x: 50 + 100 * Math.sin(0.27), y: 50 - 100 * Math.cos(0.27) })).toBe(15);
  });
});

describe('layer groups', () => {
  const g = { id: 'g', name: 'Shading & details' };
  const mk = (id: string, group?: typeof g) => ({ ...makeFill('#000000', { x: 0, y: 0, width: 1, height: 1 }, id, null), id, ...(group ? { group } : {}) });
  const layers = [mk('base'), mk('s1', g), mk('s2', g), mk('top')];

  it('collapses consecutive group members into one row, expanding on demand', () => {
    const closed = layerRows(layers, new Set());
    expect(closed.map((r) => (r.kind === 'group' ? `[${r.group.name}:${r.layers.length}]` : r.layer.id))).toEqual(['top', '[Shading & details:2]', 'base']);
    const open = layerRows(layers, new Set(['g']));
    expect(open.map((r) => (r.kind === 'group' ? 'group' : `${r.layer.id}${r.inGroup ? '*' : ''}`))).toEqual(['top', 'group', 's2*', 's1*', 'base']);
  });

  it('hides, shows and locks a group as one', () => {
    const hidden = toggleGroup(layers, 'g', 'visible');
    expect(hidden.map((l) => l.visible)).toEqual([true, false, false, true]);
    expect(toggleGroup(hidden, 'g', 'visible').map((l) => l.visible)).toEqual([true, true, true, true]);
    expect(toggleGroup(layers, 'g', 'locked').filter((l) => l.locked).map((l) => l.id)).toEqual(['s1', 's2']);
    expect(ungroupLayer(layers, 's1')[1]).not.toHaveProperty('group');
  });

  it('makes fabric textures faint, seeded and without a background', () => {
    const t = makePattern('twill', { x: 0, y: 0, width: 10, height: 10 }, '#000000', '#ffffff');
    expect(t).toMatchObject({ pattern: 'twill', background: null, size: 8 });
    expect(t.opacity).toBeLessThan(0.3);
    expect(typeof t.seed).toBe('number');
  });
});
