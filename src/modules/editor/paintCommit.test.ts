import { describe, expect, it, vi } from 'vitest';
import { createProjectDocument, type Layer } from '../core/schema';
import { AssetCache } from './assets';
import { makePaint } from './layers';
import { commitPaint, type PaintCommitDeps } from './paintCommit';

function setup(store: PaintCommitDeps['store']) {
  const canvas = createProjectDocument('tshirt', 'A').canvas;
  let layers: Layer[] = [makePaint('old-asset', canvas, 'Drawing 1')];
  const apply = (change: (l: Layer[]) => Layer[]) => {
    layers = change(layers);
  };
  const assets = new AssetCache(() => undefined, 2);
  const holds: Promise<unknown>[] = [];
  const onError = vi.fn();
  const deps: PaintCommitDeps = {
    assets,
    commitLayers: apply,
    live: apply,
    hold: (w) => holds.push(w),
    store,
    makeLayer: (id) => makePaint(id, canvas, 'Drawing 2'),
    onError,
  };
  return { deps, assets, holds, onError, layers: () => layers };
}

const px = () => document.createElement('canvas');

describe('commitPaint', () => {
  it('points the layer at the new pixels immediately, so a stroke started during the save builds on them', async () => {
    const pending: (() => void)[] = [];
    const store = vi.fn(() => new Promise<void>((r) => pending.push(r)));
    const t = setup(store);
    const layerId = t.layers()[0]!.id;
    const first = px();
    const a = commitPaint({ layerId, aboveId: null }, first, t.deps);
    // Before the IndexedDB write finishes the next stroke reads the layer's asset: it must be these pixels.
    const layer = t.layers()[0]!;
    expect(layer.type === 'paint' && layer.assetId).toBe(a.assetId);
    expect(t.assets.get(a.assetId)).toBe(first);
    // Pinned while unsaved, even past the cache limit.
    const second = px();
    const b = commitPaint({ layerId, aboveId: null }, second, t.deps);
    t.assets.set('x', px());
    t.assets.set('y', px());
    expect(t.assets.isReady(a.assetId)).toBe(true);
    expect(t.assets.isReady(b.assetId)).toBe(true);
    const now = t.layers()[0]!;
    expect(now.type === 'paint' && now.assetId).toBe(b.assetId);
    pending.forEach((r) => r());
    await Promise.all(t.holds);
    expect(t.onError).not.toHaveBeenCalled();
  });

  it('adds a new drawing layer above the target', () => {
    const t = setup(async () => undefined);
    const above = t.layers()[0]!.id;
    const r = commitPaint({ layerId: null, aboveId: above }, px(), t.deps);
    expect(t.layers().map((l) => l.id)).toEqual([above, r.layer!.id]);
  });

  it('retries once, then reverts to the previous pixels and reports the error', async () => {
    const store = vi.fn(async () => {
      throw new Error('QuotaExceededError');
    });
    const t = setup(store);
    const layerId = t.layers()[0]!.id;
    commitPaint({ layerId, aboveId: null }, px(), t.deps);
    await Promise.all(t.holds);
    expect(store).toHaveBeenCalledTimes(2);
    const l = t.layers()[0]!;
    expect(l.type === 'paint' && l.assetId).toBe('old-asset');
    expect(t.onError).toHaveBeenCalledTimes(1);

    commitPaint({ layerId: null, aboveId: null }, px(), t.deps);
    await Promise.all(t.holds);
    expect(t.layers()).toHaveLength(1); // the new drawing that couldn't be stored is removed
  });
});
