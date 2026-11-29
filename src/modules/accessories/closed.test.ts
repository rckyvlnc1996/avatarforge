import { describe, expect, it } from 'vitest';
import { ACCESSORY_PART_KINDS } from '../core/schema';
import { edgeReport, weld } from './mesh';
import { buildPartGeometry, createPart, measureParts } from './parts';
import { ACCESSORY_PRESETS } from './presets';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three';

describe('closed meshes', () => {
  it('welds a box into 8 corners with no open edges', () => {
    const box = new BoxGeometry(1, 1, 1, 2, 2, 2);
    const g = weld(box);
    expect(g.getAttribute('position').count).toBe(26);
    expect(edgeReport(g)).toEqual({ openEdges: 0, nonManifoldEdges: 0 });
    // Removing one side of the box (its last two triangles) leaves a square hole: 4 open edges.
    const flat = new BoxGeometry(1, 1, 1).toNonIndexed();
    const holed = new BufferGeometry().setAttribute('position', new Float32BufferAttribute((flat.getAttribute('position').array as Float32Array).slice(0, 30 * 3), 3));
    expect(edgeReport(weld(holed)).openEdges).toBe(4);
  });

  it.each(ACCESSORY_PART_KINDS.map((k) => [k]))('a new %s part is watertight', (kind) => {
    const geo = buildPartGeometry(createPart(kind));
    expect(edgeReport(geo).openEdges).toBe(0);
    geo.dispose();
  });

  it.each(ACCESSORY_PRESETS.map((p) => [p.id, p] as const))('preset %s has no open edges', (_id, p) => {
    for (const m of measureParts(p.design.parts)) expect(m.openEdges).toBe(0);
  });
});
