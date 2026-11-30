import { afterEach, describe, expect, it, vi } from 'vitest';
import { installMiniCanvas, miniOf } from '../../../tests/miniCanvas';
import type { Layer } from '../core/schema';
import { clearRenderCaches } from '../editor/render';
import { layerBounds } from '../editor/layerFx';
import { bottomsOnly, PANTS_TORSO_FORBIDDEN, reachesAboveWaist } from './bottoms';
import { builder } from './builders';
import { getRegion, PANTS_WAIST_Y } from './geometry';
import { instantiateTemplate, STARTER_TEMPLATES } from './library';
import { renderVectorDesign } from './preview';

const PANTS = STARTER_TEMPLATES.filter((t) => t.clothingType === 'pants');

/** The box a layer can paint in: its bounds (rotation and stroke included), limited by its part clip. */
function paintBox(l: Layer) {
  // Bounds with rotation, without stroke and antialias padding (layerBounds adds stroke + 2px)…
  const stroke = l.type === 'shape' ? l.strokeWidth : 0;
  const b = layerBounds({ ...l, blur: 0, ...(l.type === 'shape' ? { strokeWidth: 0 } : {}) } as Layer);
  // …then half the stroke, which is what actually paints outside the box.
  const pad = 2 - stroke / 2;
  let r = { x: b.x + pad, y: b.y + pad, w: b.w - pad * 2, h: b.h - pad * 2 };
  const clip = l.clipRegionId ? getRegion(l.clipRegionId) : undefined;
  if (clip) {
    const x = Math.max(r.x, clip.x);
    const y = Math.max(r.y, clip.y);
    r = { x, y, w: Math.min(r.x + r.w, clip.x + clip.w) - x, h: Math.min(r.y + r.h, clip.y + clip.h) - y };
  }
  return r;
}

describe('Pants templates are bottoms only', () => {
  it('there are pants starters to check, including anime bottoms, illusion pants and variety', () => {
    expect(PANTS.length).toBeGreaterThanOrEqual(30);
    expect(PANTS.some((t) => t.style === 'illusion')).toBe(true);
    expect(PANTS.some((t) => t.style === 'anime')).toBe(true);
  });

  it('no visible layer reaches above the waistline on the torso (or onto the torso Up face)', () => {
    const problems: string[] = [];
    for (const tpl of PANTS) {
      const doc = instantiateTemplate(tpl);
      expect(doc.canvas.background, tpl.id).toBeNull();
      for (const l of doc.layers) {
        // Clipped to the design: it can only tint pixels already painted, which are all below the waistline.
        if (!l.visible || l.opacity <= 0 || l.clip === 'design') continue;
        const r = paintBox(l);
        if (r.w > 0 && r.h > 0 && reachesAboveWaist(r)) problems.push(`${tpl.id}: "${l.name}" y=${Math.round(r.y)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('rendered to pixels, everything above the waistline on the torso is transparent', { timeout: 300_000 }, () => {
    installMiniCanvas(0.5);
    clearRenderCaches();
    const problems: string[] = [];
    try {
      for (const tpl of PANTS) {
        const ctx = miniOf(renderVectorDesign(instantiateTemplate(tpl)))!;
        let worst = 0;
        for (const f of PANTS_TORSO_FORBIDDEN) {
          // 1px margin at the waistline for antialiased edges.
          for (let y = f.y; y < f.y + f.h - 1; y += 1) for (let x = f.x; x < f.x + f.w; x += 1) worst = Math.max(worst, ctx.alphaAt(x, y));
        }
        if (worst > 0.01) problems.push(`${tpl.id}: alpha ${worst.toFixed(2)} above the waistline`);
        // …and the waist band itself is painted (the pants still have a waist).
        const f = getRegion('torso-F')!;
        if (ctx.alphaAt(f.x + f.w / 2, (PANTS_WAIST_Y + f.y + f.h) / 2) < 0.5) problems.push(`${tpl.id}: no waist`);
      }
    } finally {
      vi.restoreAllMocks();
    }
    expect(problems).toEqual([]);
  });
});

describe('bottomsOnly', () => {
  afterEach(() => vi.restoreAllMocks());
  const b = builder({ primary: '#111111', secondary: '#222222', accent: '#333333' });
  const F = getRegion('torso-F')!;

  it('moves a belt from the top of the torso faces down to the waistline', () => {
    const [belt] = bottomsOnly([b.fill({ x: 165, y: F.y, w: 390, h: 10 }, 'accent', 'Belt')]);
    expect(belt).toMatchObject({ y: PANTS_WAIST_Y, height: 10 });
  });

  it('turns a whole-torso body colour into the waist band and the Down face', () => {
    const out = bottomsOnly([b.fill({ x: 165, y: 8, w: 390, h: 260 }, 'primary', 'Body colour')]);
    expect(out.map((l) => [l.y, l.height])).toEqual([
      [PANTS_WAIST_Y, F.y + F.h - PANTS_WAIST_Y],
      [getRegion('torso-D')!.y, 64],
    ]);
  });

  it('drops Up-face content, keeps legs, squeezes tall shapes into the band', () => {
    const up = b.shape('star', { x: 240, y: 10, w: 40, h: 40 }, 'accent', 'Shoulder star');
    const leg = b.fill({ x: 217, y: 355, w: 64, h: 128 }, 'primary', 'Leg');
    const tall = b.shape('rect', { x: 240, y: F.y + 10, w: 30, h: 100 }, 'accent', 'Tall panel', { stroke: 'secondary', strokeWidth: 2 });
    const out = bottomsOnly([up, leg, tall]);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(leg);
    expect(out[1]!.y).toBeGreaterThanOrEqual(PANTS_WAIST_Y);
    expect(out[1]!.y + out[1]!.height).toBeLessThanOrEqual(F.y + F.h);
  });
});
