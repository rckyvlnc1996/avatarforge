import { describe, expect, it, vi } from 'vitest';
import { createProjectDocument, type Layer, type ProjectDocument } from '../core/schema';
import { applyPlan } from './apply';
import { aiEndpoint, fetchCredits, requestDesign } from './client';
import { buildContext, downscaledSize } from './context';

const fill = (id: string, color: string, extra: Partial<Layer> = {}): Layer =>
  ({ id, name: id, visible: true, locked: false, opacity: 1, x: 231, y: 74, width: 128, height: 128, rotation: 0, type: 'fill', color, regionId: 'torso-F', ...extra }) as Layer;

function shirt(layers: Layer[]): ProjectDocument {
  return { ...createProjectDocument('shirt', 'Test'), layers };
}

describe('buildContext', () => {
  it('summarises layers without pixels', () => {
    const doc = shirt([
      fill('body', '#000000', { colorRoles: { color: 'primary' } }),
      { id: 'img', name: 'Photo', visible: true, locked: true, opacity: 1, x: 0, y: 0, width: 10, height: 10, rotation: 0, type: 'image', assetId: 'asset-1', crop: { left: 0, top: 0, right: 0, bottom: 0 }, adjust: { brightness: 100, contrast: 100, saturation: 100 } },
    ]);
    const ctx = buildContext(doc);
    expect(ctx.clothingType).toBe('shirt');
    expect(ctx.palette).toEqual({ primary: '#000000' });
    expect(ctx.layers[0]).toEqual({ id: 'body', type: 'fill', name: 'body', visible: true, colors: { color: '#000000' }, roles: { color: 'primary' }, part: 'torso-F' });
    expect(ctx.layers[1]).toMatchObject({ id: 'img', type: 'image', detail: 'locked' });
    expect(JSON.stringify(ctx)).not.toContain('asset-1');
  });

  it('downscales reference images to ≤512 px without upscaling', () => {
    expect(downscaledSize(4000, 3000)).toEqual({ width: 512, height: 384 });
    expect(downscaledSize(300, 200)).toEqual({ width: 300, height: 200 });
    expect(downscaledSize(1000, 4000)).toEqual({ width: 128, height: 512 });
  });
});

describe('applyPlan', () => {
  it('changes only the role layers and leaves the original untouched', () => {
    const own = fill('mine', '#123456');
    const doc = shirt([fill('body', '#000000', { colorRoles: { color: 'primary' } }), own]);
    const before = structuredClone(doc);
    const r = applyPlan(doc, { summary: 's', ops: [{ op: 'setRoleColor', role: 'primary', color: '#ff0000' }] });
    expect(r.layers[0]).toMatchObject({ color: '#ff0000' });
    expect(r.layers[1]).toBe(own);
    expect(doc).toEqual(before);
    expect(r.changed).toBe(true);
  });

  it('skips missing roles and locked layers with a note', () => {
    const doc = shirt([fill('a', '#000000', { locked: true })]);
    const r = applyPlan(doc, {
      summary: 's',
      ops: [
        { op: 'setRoleColor', role: 'accent', color: '#ff0000' },
        { op: 'setLayerColor', layerId: 'a', prop: null, color: '#ff0000' },
        { op: 'removeLayer', layerId: 'a' },
      ],
    });
    expect(r.changed).toBe(false);
    expect(r.layers).toEqual(doc.layers);
    expect(r.changes).toHaveLength(3);
  });

  it('fills every face of a part and adds clipped patterns', () => {
    const doc = shirt([]);
    const r = applyPlan(doc, {
      summary: 's',
      ops: [
        { op: 'fillPart', target: 'part-right', color: '#00ff00' },
        { op: 'addPattern', target: 'torso-B', pattern: 'stars', color: '#ffffff', background: null, size: 24, angle: 0 },
      ],
    });
    const fills = r.layers.filter((l) => l.type === 'fill');
    expect(fills).toHaveLength(6);
    expect(fills.every((l) => l.type === 'fill' && l.regionId?.startsWith('right-'))).toBe(true);
    expect(r.layers[6]).toMatchObject({ type: 'pattern', clipRegionId: 'torso-B', x: 427, y: 74, width: 128, height: 128 });
  });

  it('fits text inside its part and centres shapes', () => {
    const doc = shirt([]);
    const r = applyPlan(doc, {
      summary: 's',
      ops: [
        { op: 'addText', target: 'right-F', text: 'LEGENDARY CREATOR', color: '#ffffff', size: 60 },
        { op: 'addShape', target: 'torso-F', shape: 'star', color: '#ffff00', scale: 0.5 },
      ],
    });
    const text = r.layers[0]!;
    expect(text.x).toBeGreaterThanOrEqual(217);
    expect(text.x + text.width).toBeLessThanOrEqual(217 + 64);
    expect(r.layers[1]).toMatchObject({ x: 263, y: 106, width: 64, height: 64 });
  });

  it('reorders, hides, removes, sets background and suggests a matching item', () => {
    const doc = shirt([fill('a', '#000000'), fill('b', '#111111'), fill('c', '#222222')]);
    const r = applyPlan(doc, {
      summary: 's',
      ops: [
        { op: 'moveLayer', layerId: 'a', to: 'top' },
        { op: 'setLayerVisibility', layerId: 'b', visible: false },
        { op: 'simplify', removeLayerIds: ['c'] },
        { op: 'setBackground', color: null },
        { op: 'createMatchingProject', clothingType: 'pants', style: null },
      ],
    });
    expect(r.layers.map((l) => l.id)).toEqual(['b', 'a']);
    expect(r.layers[0]!.visible).toBe(false);
    expect(r.background).toBeNull();
    expect(r.matching).toEqual({ clothingType: 'pants', style: null });
  });

  it('T-shirt targets use the whole canvas', () => {
    const doc = { ...createProjectDocument('tshirt', 'Tee'), layers: [] };
    const r = applyPlan(doc, { summary: 's', ops: [{ op: 'fillPart', target: 'canvas', color: '#000000' }] });
    expect(r.layers[0]).toMatchObject({ x: 0, y: 0, width: 512, height: 512, regionId: null });
  });
});

describe('client', () => {
  const opts = (fetchImpl: (url: string, init: RequestInit) => Promise<Response>) => ({ endpoint: 'https://x/functions/v1/ai-design', token: 't', anonKey: 'anon', fetchImpl });
  const respond = (status: number, body: unknown) => vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));

  it('builds the endpoint only when Supabase is configured', () => {
    expect(aiEndpoint(null)).toBeNull();
    expect(aiEndpoint({ url: 'https://p.supabase.co/', anonKey: 'k' })).toBe('https://p.supabase.co/functions/v1/ai-design');
  });

  it('sends the context and re-validates the returned plan against the real design', async () => {
    const doc = shirt([fill('body', '#000000')]);
    const f = respond(200, { ok: true, plan: { summary: 'Red', ops: [{ op: 'setLayerColor', layerId: 'body', color: '#ff0000' }] }, credits: { balance: 3 } });
    const r = await requestDesign(doc, 'make it red', null, opts(f));
    expect(r).toMatchObject({ ok: true, value: { balance: 3, plan: { summary: 'Red' } } });
    const [, init] = f.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ action: 'generate', prompt: 'make it red', context: { clothingType: 'shirt' } });
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer t');

    const bad = respond(200, { ok: true, plan: { summary: 'x', ops: [{ op: 'removeLayer', layerId: 'ghost' }] } });
    expect(await requestDesign(doc, 'x', null, opts(bad))).toMatchObject({ ok: false, code: 'invalid_output' });
  });

  it('maps server and network errors to clear messages', async () => {
    const doc = shirt([]);
    expect(await requestDesign(doc, 'x', null, opts(respond(402, { ok: false, code: 'no_credits', message: 'No credits left.' })))).toEqual({ ok: false, code: 'no_credits', message: 'No credits left.' });
    expect(await requestDesign(doc, 'x', null, opts(respond(404, 'not found')))).toMatchObject({ ok: false, code: 'not_configured' });
    const down = vi.fn(async (_url: string, _init: RequestInit): Promise<Response> => {
      throw new TypeError('Failed to fetch');
    });
    expect(await requestDesign(doc, 'x', null, opts(down))).toMatchObject({ ok: false, code: 'network' });
    expect(await fetchCredits(opts(respond(200, { ok: true, credits: { plan: 'free', balance: 7, monthlyCredits: 20, requestsPerMinute: 5 } })))).toEqual({
      ok: true,
      value: { plan: 'free', balance: 7, monthlyCredits: 20, requestsPerMinute: 5 },
    });
  });
});
