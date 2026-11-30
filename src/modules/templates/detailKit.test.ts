import { describe, expect, it } from 'vitest';
import { applyPalette } from '../core/palette';
import type { GradientLayer, Layer, ShapeLayer } from '../core/schema';
import { builder, region, SHADE, SHINE } from './builders';
import { bothLimbsBand, crease, DETAIL_GROUP_NAME, overlapShadows, detailLayers, inferDetail, innerFace, limbShade, MAX_TEMPLATE_LAYERS, seam, shadeGrad, toneFor } from './detailKit';
import { STARTER_TEMPLATES, templateLayers } from './library';

const b = builder({ primary: '#3355aa', secondary: '#ffffff', accent: '#ff0066' });
const DETAIL = /^(Shading|Highlight|Fold|Stitching|Fabric) · /;
const filler = (n: number): Layer[] => Array.from({ length: n }, (_, i) => b.fill(region('torso-F'), 'primary', `Block ${i}`));
const isDetail = (l: Layer) => DETAIL.test(l.name);
const colours = (l: Layer) => ['color', 'background', 'from', 'to', 'fill', 'stroke'].map((k) => (l as unknown as Record<string, unknown>)[k]).filter((v): v is string => typeof v === 'string');

describe('detail kit geometry', () => {
  it('shades each limb darkest on its inner face and clear on the front', () => {
    const right = limbShade(b, 'right', 0.3, 'turn') as GradientLayer;
    const left = limbShade(b, 'left', 0.3, 'turn') as GradientLayer;
    // Right limb faces run L B R F (inner first): the gradient starts dark at the left edge.
    expect(right).toMatchObject({ x: region('right-L').x, y: region('right-F').y, width: region('right-F').x + 64 - region('right-L').x, angle: 0, from: SHADE });
    expect(innerFace('right')).toEqual(region('right-L'));
    // Left limb faces run F L B R (inner last): the gradient starts dark at the right edge.
    expect(left).toMatchObject({ x: region('left-F').x, width: region('left-R').x + 64 - region('left-F').x, angle: 180 });
    expect(innerFace('left')).toEqual(region('left-R'));
    expect(right.to.toLowerCase()).toBe(`${SHADE}00`);
  });

  it('runs bands across both limbs at one height, so seams and folds line up', () => {
    const band = bothLimbsBand(470, 6);
    expect(band.x).toBe(region('right-L').x);
    expect(band.x + band.w).toBe(region('left-R').x + region('left-R').w);
  });

  it('draws stitched seams as one real dashed line on the seam, clipped to the clothing', () => {
    const v = seam(b, 197, 74, 128, 'v', 'side') as ShapeLayer;
    expect(v).toMatchObject({ type: 'shape', shape: 'line', x: 197, y: 74, width: 0, height: 128, dash: { on: 2, off: 2 }, clip: 'design', locked: true, name: 'Stitching · side' });
    const h = seam(b, 165, 196, 390, 'h', 'hem', 2) as ShapeLayer;
    expect(h).toMatchObject({ x: 165, y: 196, height: 0, width: 390, strokeWidth: 1 });
  });

  it('shades with clipped, adaptive Multiply and highlights with Screen; folds are soft', () => {
    expect(shadeGrad(b, region('torso-R'), 'r', 0, 0.3)).toMatchObject({ blend: 'multiply', clip: 'design', adaptive: true });
    const [fold, shine] = crease(b, 100, 100, 40, 10, 'x', 0.3, 0.15);
    expect(fold).toMatchObject({ blend: 'multiply', adaptive: true });
    expect(fold!.blur).toBeGreaterThan(0);
    expect(shine).toMatchObject({ blend: 'screen', clip: 'design' });
  });

  it('puts the highlight of a fold just above the fold', () => {
    for (const angle of [-60, -10, 0, 30, 70]) {
      const [fold, shine] = crease(b, 100, 100, 40, angle, 'x', 0.3, 0.15) as [ShapeLayer, ShapeLayer];
      const c = (l: ShapeLayer) => ({ x: l.x + l.width / 2, y: l.y + l.height / 2 });
      expect(c(fold)).toEqual({ x: 100, y: 100 });
      expect(c(shine).y, `angle ${angle}`).toBeLessThan(100);
      expect(fold.rotation).toBe(angle);
    }
    expect(crease(b, 0, 0, 10, 0, 'y', 0.3, 0)).toHaveLength(1);
  });

  it('fades shading to the same tint at zero alpha', () => {
    expect(shadeGrad(b, region('torso-R'), 'r', 0, 0.3)).toMatchObject({ from: SHADE, to: `${SHADE}00`, opacity: 0.3, locked: true });
  });

  it('shades light bases softly and dark bases harder', () => {
    expect(toneFor('#ffffff').shade).toBeLessThan(toneFor('#f97316').shade);
    expect(toneFor('#f97316').shade).toBeLessThan(toneFor('#111111').shade);
    expect(toneFor('#111111').shine).toBeGreaterThan(toneFor('#ffffff').shine);
  });

  it('adds soft shadows under overlapping pieces and inside cuffs', () => {
    const pocket = b.shape('rect', { x: 250, y: 120, w: 30, h: 28 }, 'primary', 'Chest pocket');
    const cuff = b.fill({ x: 19, y: 470, w: 262, h: 13 }, 'secondary', 'Right cuff');
    const logo = b.shape('star', { x: 300, y: 100, w: 20, h: 20 }, 'accent', 'Logo');
    const [under, inside, ...rest] = overlapShadows(b, [pocket, cuff, logo], 0.3).flatMap((g) => g.layers);
    expect(rest).toEqual([]);
    expect(under).toMatchObject({ name: 'Shading · under chest pocket', x: 250, y: 148, width: 30, angle: 90, locked: true });
    expect(inside).toMatchObject({ name: 'Shading · inside right cuff', y: 470 });
  });

  it('guesses fabric and cut from tags', () => {
    const base = { name: 'X', style: 'casual', clothingType: 'pants' as const };
    expect(inferDetail({ ...base, id: 'a', tags: ['jeans'] })).toMatchObject({ fabric: 'denim', cut: 'trousers' });
    expect(inferDetail({ ...base, id: 'a', tags: ['skirt', 'plaid'] })).toMatchObject({ fabric: 'flannel', cut: 'skirt' });
    expect(inferDetail({ ...base, id: 'shirt-snow-puffer', clothingType: 'shirt' })).toMatchObject({ fabric: 'quilt', cut: 'top' });
    expect(inferDetail({ ...base, id: 'a', style: 'illusion' }).strength).toBeLessThan(1);
  });

  it('gives T-shirts no shading (they are transparent decals)', () => {
    expect(detailLayers(b, 'tshirt', inferDetail({ id: 't', name: 't', style: 'casual', clothingType: 'tshirt' }), [])).toEqual([]);
  });

  it('keeps the most important shading when the layer budget is tight', () => {
    const spec = inferDetail({ id: 's', name: 's', style: 'casual', clothingType: 'shirt' });
    const tight = detailLayers(b, 'shirt', spec, filler(MAX_TEMPLATE_LAYERS - 4)).map((l) => l.name);
    expect(tight).toEqual(['Shading · right sleeve turn', 'Shading · left sleeve turn', 'Shading · body right side', 'Shading · body left side']);
    expect(detailLayers(b, 'shirt', spec, filler(MAX_TEMPLATE_LAYERS))).toEqual([]);
  });
});

describe('detail pass on the library', () => {
  for (const tpl of STARTER_TEMPLATES) {
    it(`${tpl.id}: stays within the layer cap with locked, role-free detail on top`, () => {
      const layers = templateLayers(tpl);
      expect(layers.length).toBeLessThanOrEqual(MAX_TEMPLATE_LAYERS);
      const detail = layers.filter(isDetail);
      if (tpl.clothingType === 'tshirt') return;
      expect(detail.length).toBeGreaterThanOrEqual(4);
      for (const l of detail) {
        expect(l.locked, l.name).toBe(true);
        expect(l.colorRoles, l.name).toBeUndefined();
        for (const c of colours(l)) expect([SHADE, SHINE].some((t) => c.toLowerCase().startsWith(t)), `${l.name} ${c}`).toBe(true);
      }
      // The shading pass sits above the design (anything after its first layer is detail).
      const first = layers.findIndex((l) => l.name === 'Shading · right sleeve turn' || l.name === 'Shading · right leg turn' || l.name.startsWith('Fabric · '));
      expect(first).toBeGreaterThan(0);
      expect(layers.slice(first).every(isDetail)).toBe(true);
      // …and is one collapsible group.
      expect(new Set(layers.slice(first).map((l) => l.group?.name))).toEqual(new Set([DETAIL_GROUP_NAME]));
      expect(layers.slice(0, first).some((l) => l.group)).toBe(false);
    });
  }

  it('recolours the main colours and keeps the depth', () => {
    const tpl = STARTER_TEMPLATES.find((t) => t.id === 'pants-everyday-denim')!;
    const layers = templateLayers(tpl);
    const out = applyPalette(layers, { primary: '#abcdef', secondary: '#123456', accent: '#fedcba' });
    const body = out.find((l) => l.name === 'Body colour' || l.colorRoles?.color === 'primary');
    expect(body && 'color' in body ? body.color : null).toBe('#abcdef');
    const before = layers.filter(isDetail);
    const after = out.filter(isDetail);
    expect(after.length).toBe(before.length);
    expect(after.map(colours)).toEqual(before.map(colours));
  });
});
