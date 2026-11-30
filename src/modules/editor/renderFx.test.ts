import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectDocument, type BlendMode, type FillLayer, type GradientLayer, type Layer, type ProjectDocument, type ShapeLayer } from '../core/schema';
import { adaptiveFactor, adaptiveScale, colorBeneath, compositeOp, layerBounds } from './layerFx';
import { clearRenderCaches, gradientStops, lineDash, renderDesign, setCanvasFilterSupport } from './render';

/** A recording 2D context: every property set and method call, in order, tagged with the canvas it belongs to. */
type Call = { c: number; op: string; args: unknown[] };
let calls: Call[] = [];
let nextId = 0;
function recorder(canvas: HTMLCanvasElement | null): CanvasRenderingContext2D {
  const id = nextId++;
  const state: Record<string, unknown> = { canvas };
  return new Proxy(state, {
    get(t, key: string) {
      if (key in t) return t[key];
      if (key === 'createLinearGradient' || key === 'createRadialGradient')
        return (...args: unknown[]) => {
          calls.push({ c: id, op: key, args });
          return { addColorStop: (...a: unknown[]) => calls.push({ c: id, op: 'addColorStop', args: a }) };
        };
      if (key === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      return (...args: unknown[]) => {
        calls.push({ c: id, op: key, args });
        return key === 'createPattern' ? {} : undefined;
      };
    },
    set(t, key: string, v) {
      t[key] = v;
      calls.push({ c: id, op: `=${key}`, args: [v] });
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const ctxs = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
beforeEach(() => {
  calls = [];
  clearRenderCaches();
  setCanvasFilterSupport(true);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    let c = ctxs.get(this);
    if (!c) {
      c = recorder(this);
      ctxs.set(this, c);
    }
    return c as never;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  setCanvasFilterSupport(null);
});

const base = (over: Partial<FillLayer> = {}): FillLayer => ({
  id: 'base',
  name: 'Base',
  visible: true,
  locked: false,
  opacity: 1,
  x: 10,
  y: 10,
  width: 100,
  height: 100,
  rotation: 0,
  type: 'fill',
  color: '#ffffff',
  regionId: null,
  ...over,
});
const shade = (over: Partial<FillLayer> = {}): FillLayer => base({ id: 'shade', name: 'Shade', color: '#1e1b2e', opacity: 0.25, x: 20, y: 20, width: 40, height: 40, ...over });

function render(layers: Layer[], background: string | null = '#ffffff'): { main: CanvasRenderingContext2D; mainId: number } {
  const doc: ProjectDocument = { ...createProjectDocument('shirt', 'T'), layers };
  doc.canvas.background = background;
  const canvas = document.createElement('canvas');
  canvas.width = doc.canvas.width;
  canvas.height = doc.canvas.height;
  const main = canvas.getContext('2d')!;
  const mainId = nextId - 1;
  calls = [];
  renderDesign(main, doc, () => null);
  return { main, mainId };
}
const ops = (c: number) => calls.filter((x) => x.c === c).map((x) => (x.op.startsWith('=') ? `${x.op}${String(x.args[0])}` : x.op));

describe('old projects render the same', () => {
  it('normal, unclipped layers never touch composite ops or offscreen canvases', () => {
    const { mainId } = render([base(), shade()]);
    expect(calls.every((c) => c.c === mainId)).toBe(true);
    expect(ops(mainId).some((o) => o.startsWith('=globalCompositeOperation'))).toBe(false);
    expect(ops(mainId).filter((o) => o.startsWith('=globalAlpha'))).toEqual(['=globalAlpha1', '=globalAlpha0.25']);
    // Background first, as before.
    expect(ops(mainId).slice(0, 4)).toEqual(['clearRect', '=fillStyle#ffffff', 'fillRect', 'save']);
  });
});

describe('blend modes', () => {
  for (const blend of ['multiply', 'screen', 'overlay', 'soft-light', 'darken', 'lighten'] as BlendMode[]) {
    it(`${blend} sets the matching composite op`, () => {
      const { mainId } = render([base(), shade({ blend })]);
      expect(ops(mainId)).toContain(`=globalCompositeOperation${blend}`);
    });
  }
  it('normal maps to source-over', () => expect(compositeOp('normal')).toBe('source-over'));
});

describe('clipping', () => {
  it('clip to the design with normal blend is one source-atop draw, background last', () => {
    const { mainId } = render([base(), shade({ clip: 'design' })]);
    const o = ops(mainId);
    expect(o).toContain('=globalCompositeOperationsource-atop');
    expect(calls.every((c) => c.c === mainId)).toBe(true);
    const bgAt = o.lastIndexOf('=globalCompositeOperationdestination-over');
    expect(bgAt).toBeGreaterThan(o.indexOf('=globalCompositeOperationsource-atop'));
    expect(o[0]).toBe('clearRect');
    expect(o[1]).not.toBe('=fillStyle#ffffff');
  });

  it('clip to the design with multiply masks a scratch copy with the design, then multiplies it on', () => {
    const { mainId } = render([base(), shade({ clip: 'design', blend: 'multiply' })]);
    const scratch = calls.find((c) => c.c !== mainId)!.c;
    expect(ops(scratch)).toEqual(expect.arrayContaining(['clearRect', 'fillRect', '=globalCompositeOperationdestination-in', 'drawImage']));
    const o = ops(mainId);
    const mul = o.indexOf('=globalCompositeOperationmultiply');
    expect(mul).toBeGreaterThan(-1);
    expect(o[mul + 1]).toBe('drawImage');
    // Only the layer's bounds (padded) are copied, not the whole canvas.
    const draw = calls.filter((c) => c.c === mainId && c.op === 'drawImage').at(-1)!;
    expect((draw.args[3] as number) < 100).toBe(true);
  });

  it('clip to the layer below renders the base once as a mask for every clipped layer above it', () => {
    const { mainId } = render([base(), shade({ id: 'a', clip: 'layer' }), shade({ id: 'b', clip: 'layer', blend: 'screen' })]);
    const others = [...new Set(calls.filter((c) => c.c !== mainId).map((c) => c.c))];
    expect(others).toHaveLength(2); // mask + scratch
    const mask = others.find((id) => ops(id).includes('=fillStyle#ffffff'))!;
    expect(ops(mask).filter((o) => o === 'fillRect')).toHaveLength(1);
    expect(ops(mainId)).toContain('=globalCompositeOperationscreen');
  });

  it('hides clipped layers when their base is hidden', () => {
    const { mainId } = render([base({ visible: false }), shade({ clip: 'layer' })]);
    expect(ops(mainId).filter((o) => o === 'fillRect')).toHaveLength(1); // the background only
  });
});

describe('gradients, dashes and blur', () => {
  const grad = (over: Partial<GradientLayer>): GradientLayer => ({ ...base(), type: 'gradient', kind: 'linear', from: '#000000', to: '#ffffff', angle: 90, ...over }) as GradientLayer;

  it('adds every stop in order, from and to at the ends', () => {
    const g = grad({ stops: [{ at: 0.5, color: '#ff0000' }] });
    expect(gradientStops(g)).toEqual([{ at: 0, color: '#000000' }, { at: 0.5, color: '#ff0000' }, { at: 1, color: '#ffffff' }]);
    const { mainId } = render([g]);
    expect(calls.filter((c) => c.c === mainId && c.op === 'addColorStop').map((c) => c.args)).toEqual([[0, '#000000'], [0.5, '#ff0000'], [1, '#ffffff']]);
  });

  it('draws an elliptical gradient as a unit circle scaled to the box', () => {
    const { mainId } = render([grad({ kind: 'elliptical', width: 80, height: 40 })]);
    const scale = calls.find((c) => c.c === mainId && c.op === 'scale')!;
    expect(scale.args).toEqual([40, 20]);
    expect(calls.find((c) => c.op === 'createRadialGradient')!.args).toEqual([0, 0, 0, 0, 0, 1]);
  });

  it('dashes lines and outlines with butt caps', () => {
    const line: ShapeLayer = { ...base(), type: 'shape', shape: 'line', fill: null, stroke: '#000000', strokeWidth: 2, dash: { on: 3, off: 2 } } as ShapeLayer;
    expect(lineDash(line)).toEqual([3, 2]);
    expect(lineDash({})).toEqual([]);
    const { mainId } = render([line]);
    const dash = calls.find((c) => c.c === mainId && c.op === 'setLineDash')!;
    expect(dash.args).toEqual([[3, 2]]);
    expect(ops(mainId)).toContain('=lineCapbutt');
  });

  it('rasterises a blurred layer once and reuses it', () => {
    const soft = shade({ blur: 4 });
    const layers = [base(), soft];
    const first = render(layers);
    const blurCanvas = calls.find((c) => c.op === '=filter');
    expect(blurCanvas?.args).toEqual(['blur(4px)']);
    expect(ops(first.mainId)).toContain('drawImage');
    render(layers);
    expect(calls.some((c) => c.op === '=filter')).toBe(false);
  });

  it('falls back to a downscaled draw where canvas filters are unsupported', () => {
    setCanvasFilterSupport(false);
    render([base(), shade({ blur: 8 })]);
    expect(calls.some((c) => c.op === '=filter')).toBe(false);
    expect(calls.some((c) => c.op === '=imageSmoothingEnabled')).toBe(true);
  });

  it('pads bounds for blur and rotation', () => {
    const b = layerBounds(shade({ blur: 4, rotation: 45 }));
    expect(b.w).toBeGreaterThan(56 + 20);
  });
});

describe('adaptive shading', () => {
  it('is stronger over dark fabric and softer over light', () => {
    expect(adaptiveFactor(1)).toBeCloseTo(0.72);
    expect(adaptiveFactor(0)).toBeCloseTo(1.44);
    const light = adaptiveScale([base({ color: '#f5f5f5' }), shade({ adaptive: true })], 1, null);
    const dark = adaptiveScale([base({ color: '#151515' }), shade({ adaptive: true })], 1, null);
    expect(light).toBeLessThan(0.85);
    expect(dark).toBeGreaterThan(1.3);
    expect(adaptiveScale([base({ color: '#151515' }), shade()], 1, null)).toBe(1);
  });

  it('reads the colour under the layer, skipping other detail layers, then the background', () => {
    const layers = [base({ color: '#ff0000' }), shade({ adaptive: true, opacity: 0.9 }), shade({ id: 'x', adaptive: true })];
    expect(colorBeneath(layers, 2, 40, 40, '#000000')).toBe('#ff0000');
    expect(colorBeneath(layers, 2, 500, 500, '#000000')).toBe('#000000');
  });

  it('applies the factor to the drawn opacity', () => {
    const { mainId } = render([base({ color: '#000000' }), shade({ adaptive: true })]);
    const alphas = ops(mainId).filter((o) => o.startsWith('=globalAlpha'));
    expect(Number(alphas[1]!.slice('=globalAlpha'.length))).toBeCloseTo(0.25 * 1.44);
  });
});
