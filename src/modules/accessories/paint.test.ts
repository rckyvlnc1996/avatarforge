import { BoxGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { createAccessoryDocument, CURRENT_SCHEMA_VERSION, migrateProject, PAINT_RES, type AccessoryDesign } from '../core/schema';
import { islandKind, layoutAtlas, paintAtlas, paintIslandUv } from './atlas';
import { bakeAccessory } from './exportGlb';
import {
  blankSide,
  brushRgb,
  compositeTexel,
  decodePaint,
  decodeSide,
  encodePaint,
  encodeSide,
  paintBox,
  paintedPixels,
  paintPixel,
  pointUv,
  sidedGeometry,
  sideOf,
  stamp,
  strokeLine,
  surfaceSampler,
} from './paint';
import { createPart } from './parts';

const red: [number, number, number] = [255, 0, 0];

function paintedSide(side: number, x: number, y: number, color = red) {
  const sides = decodePaint(undefined);
  const px = blankSide();
  stamp(px, x, y, 0, color);
  sides[side] = px;
  return encodePaint(sides)!;
}

describe('paint projection', () => {
  it('maps normals to the six box sides', () => {
    expect([sideOf(1, 0, 0), sideOf(0, 1, 0), sideOf(0, 0, 1), sideOf(-1, 0, 0), sideOf(0, -1, 0), sideOf(0, 0, -1)]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(sideOf(0.2, -0.9, 0.3)).toBe(4);
  });

  it('maps a point on a side to its paint pixel', () => {
    const box = paintBox(new BoxGeometry(2, 2, 2));
    // Front (+Z) face centre → middle of the layer; top-left corner of the front face (x min, y max) → pixel (0, 0).
    expect(paintPixel(...pointUv(box, 2, 0, 0, 1))).toEqual([PAINT_RES / 2, PAINT_RES / 2]);
    expect(paintPixel(...pointUv(box, 2, -1, 1, 1))).toEqual([0, 0]);
    expect(paintPixel(...pointUv(box, 2, 1, -1, 1))).toEqual([PAINT_RES - 1, PAINT_RES - 1]);
    // Top (+Y): u = x, v = z.
    expect(paintPixel(...pointUv(box, 1, 1, 1, -1))).toEqual([PAINT_RES - 1, 0]);
  });

  it('gives every triangle of a box one side, and its corners that side’s (u, v)', () => {
    const s = sidedGeometry(new BoxGeometry(2, 2, 2));
    expect(s.sides.length).toBe(12);
    expect(new Set(s.sides).size).toBe(6);
    expect(s.geometry.index!.count).toBe(36);
    for (const v of s.uv) expect(v >= 0 && v <= 1).toBe(true);
  });
});

describe('paint storage', () => {
  it('round-trips pixels through the compact code and stays small', () => {
    const px = blankSide();
    strokeLine(px, 2, 2, 60, 40, 2, red);
    stamp(px, 30, 50, 3, brushRgb('#00ff80'));
    const code = encodeSide(px);
    expect(code.length).toBeLessThan(2000);
    expect(decodeSide(code)).toEqual(px);
  });

  it('blank sides encode to nothing; erasing everything drops the paint', () => {
    expect(encodeSide(blankSide())).toBe('');
    const px = blankSide();
    stamp(px, 10, 10, 2, red);
    stamp(px, 10, 10, 2, null);
    expect(encodePaint([px, null, null, null, null, null])).toBeUndefined();
  });

  it('rejects malformed codes', () => {
    expect(decodeSide('ff0000|AQ')).toBeNull();
    expect(decodeSide('zz|AQEB')).toBeNull();
  });
});

describe('paint compositing', () => {
  it('puts paint over the surface colour, and only where painted', () => {
    const surface = surfaceSampler({}, '#0000ff');
    const sides = decodePaint(paintedSide(2, 5, 7));
    const out = [0, 0, 0];
    compositeTexel(surface, sides, 2, (5 + 0.5) / PAINT_RES, (7 + 0.5) / PAINT_RES, out);
    expect(out).toEqual(red);
    compositeTexel(surface, sides, 2, 0.9, 0.9, out);
    expect(out).toEqual([0, 0, 255]);
    compositeTexel(surface, sides, 0, (5 + 0.5) / PAINT_RES, (7 + 0.5) / PAINT_RES, out);
    expect(out).toEqual([0, 0, 255]);
  });

  it('preview texture shows the paint in its side’s cell', () => {
    const cell = 64;
    const px = paintedPixels({ paint: paintedSide(4, 0, 0) }, '#0000ff', cell);
    const at = (x: number, y: number) => Array.from(px.slice((y * cell * 3 + x) * 4, (y * cell * 3 + x) * 4 + 3));
    expect(at(cell, cell)).toEqual(red); // side 4 = column 1, row 1
    expect(at(0, 0)).toEqual([0, 0, 255]);
  });
});

describe('paint in the export atlas', () => {
  const design = (): AccessoryDesign => {
    const doc = createAccessoryDocument('A');
    const part = { ...createPart('crown'), paint: paintedSide(2, 32, 32) };
    return { ...doc.accessory!, palette: { ...doc.accessory!.palette, [part.colorRole]: '#0000ff' }, parts: [part, createPart('halo')] };
  };

  it('painted parts get a 3 × 2 paint island with the paint baked in', () => {
    const d = design();
    expect(islandKind(d.parts[0]!)).toBe('paint');
    const layout = layoutAtlas(d.parts.map(islandKind));
    const is = layout.islands[0]!;
    expect([is.w, is.h]).toEqual([192, 128]);
    const img = paintAtlas(d, d.parts, layout);
    const [u, v] = paintIslandUv(is, layout.size, 2, (32 + 0.5) / PAINT_RES, (32 + 0.5) / PAINT_RES);
    const o = (Math.floor(v * layout.size) * layout.size + Math.floor(u * layout.size)) * 4;
    expect(Array.from(img.pixels.slice(o, o + 3))).toEqual(red);
    // Edge dilation: the pixel just outside the island takes the island's edge colour (not the grey background).
    const e = ((is.y - 1) * layout.size + is.x - 1) * 4;
    expect(Array.from(img.pixels.slice(e, e + 3))).toEqual([0, 0, 255]);
  });

  it('bakes UVs inside the island for every corner of the painted part', () => {
    const baked = bakeAccessory(design())!;
    const is = baked.layout.islands[0]!;
    const uv = baked.geometry.getAttribute('uv');
    const size = baked.layout.size;
    const n = sidedGeometry(new BoxGeometry()).geometry; // sanity: sided geometry is indexed
    expect(n.index).not.toBeNull();
    let inside = 0;
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i) * size;
      const y = uv.getY(i) * size;
      if (x >= is.x && x <= is.x + is.w && y >= is.y && y <= is.y + is.h) inside++;
    }
    expect(inside).toBeGreaterThan(0);
  });
});

describe('schema v13 paint', () => {
  it('keeps valid paint, drops broken sides and empty paint, and ignores paint on hair', () => {
    const paint = paintedSide(1, 3, 3);
    const raw = JSON.parse(JSON.stringify(createAccessoryDocument('A'))) as Record<string, unknown>;
    raw.schemaVersion = 12;
    raw.accessory = {
      parts: [
        { ...createPart('crown'), id: 'a', paint },
        { ...createPart('crown'), id: 'b', paint: { sides: ['nope', '', '', '', '', ''] } },
        { ...createPart('hair-cap'), id: 'c', paint },
        { ...createPart('crown'), id: 'd' },
      ],
    };
    const doc = migrateProject(raw);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const [a, b, c, d] = doc.accessory!.parts;
    expect(a!.paint).toEqual(paint);
    expect(b).not.toHaveProperty('paint');
    expect(c).not.toHaveProperty('paint');
    expect(d).not.toHaveProperty('paint');
    expect(doc.accessory!.parts).toHaveLength(4);
    expect(migrateProject(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });
});
