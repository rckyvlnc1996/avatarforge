import { describe, expect, it } from 'vitest';
import { addNewProject, getProject, saveProject } from '../core/projects';
import { createProjectDocument, migrateProject } from '../core/schema';
import { CANVAS_REGION_ID, CLASSIC_TEMPLATE, clipTargets } from '../templates/geometry';
import { fitImageToRect } from './imageImport';
import { makeImage } from './layers';
import { clipRect } from './render';

describe('image in a template part', () => {
  it('fits and fills every Shirt/Pants part without stretching', () => {
    for (const r of CLASSIC_TEMPLATE.regions) {
      for (const [w, h] of [
        [800, 400],
        [300, 900],
        [500, 500],
      ] as const) {
        const fit = fitImageToRect(w, h, r, 'fit');
        const fill = fitImageToRect(w, h, r, 'fill');
        for (const box of [fit, fill]) {
          // Aspect ratio kept.
          expect(box.width / box.height).toBeCloseTo(w / h, 6);
          // Centred on the part.
          expect(box.x + box.width / 2).toBeCloseTo(r.x + r.w / 2, 6);
          expect(box.y + box.height / 2).toBeCloseTo(r.y + r.h / 2, 6);
        }
        // Fit: inside the part and touching two opposite edges.
        expect(fit.width).toBeLessThanOrEqual(r.w + 1e-9);
        expect(fit.height).toBeLessThanOrEqual(r.h + 1e-9);
        expect(Math.max(fit.width / r.w, fit.height / r.h)).toBeCloseTo(1, 6);
        // Fill: covers the whole part.
        expect(fill.width).toBeGreaterThanOrEqual(r.w - 1e-9);
        expect(fill.height).toBeGreaterThanOrEqual(r.h - 1e-9);
        expect(Math.min(fill.width / r.w, fill.height / r.h)).toBeCloseTo(1, 6);
      }
    }
  });

  it('offers every template part for Shirts/Pants and the whole canvas for a T-shirt', () => {
    expect(clipTargets('shirt', { width: 585, height: 559 }).map((t) => t.id)).toEqual(CLASSIC_TEMPLATE.regions.map((r) => r.id));
    expect(clipTargets('tshirt', { width: 512, height: 512 })).toEqual([
      { id: CANVAS_REGION_ID, label: 'Whole T-shirt', rect: { x: 0, y: 0, w: 512, h: 512 } },
    ]);
  });

  it('resolves the clip rectangle from the stored part id', () => {
    const img = { ...makeImage('a', { x: 0, y: 0, width: 10, height: 10 }), clipRegionId: 'left-B' };
    expect(clipRect(img, { width: 585, height: 559 })).toMatchObject({ x: 440, y: 355, w: 64, h: 128 });
    expect(clipRect({ ...img, clipRegionId: CANVAS_REGION_ID }, { width: 512, height: 512 })).toEqual({ x: 0, y: 0, w: 512, h: 512 });
    expect(clipRect({ ...img, clipRegionId: null }, { width: 585, height: 559 })).toBeNull();
  });

  it('keeps the part clip and fit mode through saving and reopening', async () => {
    const doc = createProjectDocument('shirt', 'Photo shirt');
    const box = fitImageToRect(1000, 500, { x: 231, y: 74, w: 128, h: 128 }, 'fill');
    const layer = { ...makeImage('asset-1', box, 'Photo'), clipRegionId: 'torso-F', fitMode: 'fill' as const };
    await addNewProject(doc);
    await saveProject({ ...doc, layers: [layer] });
    const reopened = await getProject(doc.id);
    expect(reopened?.layers[0]).toMatchObject({ type: 'image', clipRegionId: 'torso-F', fitMode: 'fill', width: box.width });
    // And through export/import JSON.
    expect(migrateProject(JSON.parse(JSON.stringify(reopened))).layers[0]).toMatchObject({ clipRegionId: 'torso-F' });
  });
});
