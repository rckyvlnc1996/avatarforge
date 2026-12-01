import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMiniCanvas, miniOf, type MiniContext } from '../../../tests/miniCanvas';
import type { Layer, ProjectDocument } from '../core/schema';
import { composeUpper, TSHIRT_RECT } from '../avatar-preview/compose';
import { clearRenderCaches, createCanvas } from '../editor/render';
import { DETAIL_GROUP_NAME } from './detailKit';
import { getRegion, regionAt } from './geometry';
import { instantiateTemplate, STARTER_TEMPLATES } from './library';
import { renderTemplateThumbCanvas, renderVectorDesign, THUMB_MAX_SIDE } from './preview';

/**
 * Regression guard for "the shirt has no pattern": every Shirt template is rendered to real pixels (a small software
 * canvas, tests/miniCanvas.ts, at half resolution) through the same renderer the editor, the PNG export and the
 * template previews use, then composed onto the 3D avatar texture. Each pattern / graphic layer must change the pixels
 * inside its own box, i.e. it is neither clipped away, blended to nothing, zeroed by adaptive strength nor covered.
 */

beforeEach(() => {
  installMiniCanvas(0.5);
  clearRenderCaches();
});
afterEach(() => vi.restoreAllMocks());

const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d') as unknown as MiniContext;
const SHIRTS = STARTER_TEMPLATES.filter((t) => t.clothingType === 'shirt');
const isDetail = (l: Layer) => l.group?.name === DETAIL_GROUP_NAME;
const isBase = (l: Layer) => l.type === 'fill' && /colour$/i.test(l.name);
/** Pattern and graphic layers: everything the template draws on top of its base colours. */
const isGraphic = (l: Layer) => !isDetail(l) && !isBase(l) && l.visible && l.opacity > 0;

function changedPixels(a: MiniContext, b: MiniContext, box?: { x: number; y: number; w: number; h: number }): number {
  let n = 0;
  const k = a.k;
  const x0 = box ? Math.max(0, Math.floor(box.x * k)) : 0;
  const y0 = box ? Math.max(0, Math.floor(box.y * k)) : 0;
  const x1 = box ? Math.min(a.width - 1, Math.ceil((box.x + box.w) * k)) : a.width - 1;
  const y1 = box ? Math.min(a.height - 1, Math.ceil((box.y + box.h) * k)) : a.height - 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * a.width + x) * 4;
      let d = 0;
      for (let c = 0; c < 4; c++) d += Math.abs(a.data[i + c]! - b.data[i + c]!);
      if (d > 0.02) n++;
    }
  }
  return n;
}

const render = (doc: ProjectDocument) => {
  const c = renderVectorDesign(doc);
  const m = miniOf(c);
  if (!c || !m) throw new Error('no canvas');
  return { canvas: c, ctx: m };
};

/** Layer box clamped to the template faces it starts on (a text/shape box can stick out of its face). */
const boxOf = (l: Layer) => ({ x: Math.min(l.x, l.x + l.width), y: Math.min(l.y, l.y + l.height), w: Math.max(2, Math.abs(l.width)), h: Math.max(2, Math.abs(l.height)) });

describe('every Shirt template really shows its patterns and graphics', () => {
  it('has pattern / graphic layers', () => {
    for (const tpl of SHIRTS) expect(instantiateTemplate(tpl).layers.filter(isGraphic).length, tpl.id).toBeGreaterThan(0);
  });

  it(
    'editor / export / preview renderer, then the 3D avatar texture: graphics change the pixels in their own box',
    { timeout: 600_000 },
    () => {
      const problems: string[] = [];
      for (const tpl of SHIRTS) {
        const doc = instantiateTemplate(tpl);
        const full = render(doc);
        const plain = render({ ...doc, layers: doc.layers.filter((l) => !isGraphic(l)) });
        if (changedPixels(full.ctx, plain.ctx) < 200) problems.push(`${tpl.id}: graphics barely visible`);
        // Each pattern layer (the "shirt pattern") individually: visible in its own box on the template faces.
        for (const l of doc.layers.filter((x) => isGraphic(x) && x.type === 'pattern')) {
          const without = render({ ...doc, layers: doc.layers.filter((x) => x !== l) });
          const box = boxOf(l);
          const onFace = regionAt(box.x + box.w / 2, box.y + box.h / 2) ?? regionAt(box.x + 1, box.y + 1);
          if (onFace && changedPixels(full.ctx, without.ctx, box) === 0) problems.push(`${tpl.id}: pattern "${l.name}" not drawn`);
        }
        // 3D avatar texture (torso + arms): the shirt's graphics reach it.
        const withShirt = createCanvas(585, 559);
        const withPlain = createCanvas(585, 559);
        composeUpper(ctxOf(withShirt), '#e0ac69', { shirt: full.canvas });
        composeUpper(ctxOf(withPlain), '#e0ac69', { shirt: plain.canvas });
        if (changedPixels(ctxOf(withShirt), ctxOf(withPlain)) < 200) problems.push(`${tpl.id}: graphics missing on the avatar texture`);
      }
      expect(problems).toEqual([]);
    },
  );

  it('the template thumbnail path renders a thumbnail-sized picture for every shirt', { timeout: 300_000 }, () => {
    for (const tpl of SHIRTS) {
      const c = renderTemplateThumbCanvas(tpl);
      expect(c, tpl.id).not.toBeNull();
      expect(Math.max(c!.width, c!.height), tpl.id).toBe(THUMB_MAX_SIDE);
    }
  });

  it('on the avatar the shirt is worn over pants: the torso front shows the shirt, not the pants', { timeout: 60_000 }, () => {
    const shirt = render(instantiateTemplate(SHIRTS[0]!)).canvas;
    const pantsTpl = STARTER_TEMPLATES.find((t) => t.clothingType === 'pants')!;
    const pants = render(instantiateTemplate(pantsTpl)).canvas;
    const both = createCanvas(585, 559);
    const shirtOnly = createCanvas(585, 559);
    composeUpper(ctxOf(both), '#e0ac69', { shirt, pants });
    composeUpper(ctxOf(shirtOnly), '#e0ac69', { shirt });
    const f = getRegion('torso-F')!;
    expect(changedPixels(ctxOf(both), ctxOf(shirtOnly), f)).toBe(0);
    expect(TSHIRT_RECT).toEqual({ x: f.x, y: f.y, w: f.w, h: f.h });
  });
});
