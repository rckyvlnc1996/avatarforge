import { newId, type Layer } from '../core/schema';
import type { AssetCache } from './assets';
import type { PaintTarget } from './EditorCanvas';
import { insertLayer } from './layers';

export interface PaintCommitDeps {
  assets: Pick<AssetCache, 'set' | 'unpin'>;
  /** Records an undoable layer change (synchronously applied to the open document). */
  commitLayers: (change: (layers: Layer[]) => Layer[]) => void;
  /** Applies a layer change without an undo step. */
  live: (change: (layers: Layer[]) => Layer[]) => void;
  /** Makes saving (and closing) wait until the pixels are stored. */
  hold: (work: Promise<unknown>) => void;
  /** Writes the pixels to IndexedDB under the given asset id. */
  store: (assetId: string, pixels: HTMLCanvasElement) => Promise<unknown>;
  /** Builds the layer for a brand-new drawing. */
  makeLayer: (assetId: string) => Layer;
  onError: (err: unknown) => void;
}

/**
 * Puts finished drawing pixels into the design *now* and stores them in the background.
 *
 * The new asset id is allocated and set on the layer synchronously, and the pixels stay pinned in the asset cache
 * until they're in IndexedDB. So the next stroke or fill, even one that starts while this save is still running,
 * builds on these pixels instead of the previous ones (which used to silently drop the earlier stroke).
 * The asset it replaces is left alone: unreferenced assets are pruned after the editor's final save.
 *
 * Returns the new asset id and, for a new drawing, the new layer.
 */
export function commitPaint(target: PaintTarget, pixels: HTMLCanvasElement, deps: PaintCommitDeps): { assetId: string; layer: Layer | null } {
  const assetId = newId();
  deps.assets.set(assetId, pixels, true);
  const previous: { id: string | null } = { id: null };
  let layer: Layer | null = null;
  if (target.layerId) {
    const id = target.layerId;
    deps.commitLayers((layers) =>
      layers.map((l) => {
        if (l.id !== id || l.type !== 'paint') return l;
        previous.id = l.assetId;
        return { ...l, assetId };
      }),
    );
  } else {
    const made = deps.makeLayer(assetId);
    layer = made;
    deps.commitLayers((layers) => insertLayer(layers, made, target.aboveId));
  }

  const work = deps
    .store(assetId, pixels)
    // One quick retry: IndexedDB transactions occasionally abort on busy phones.
    .catch(() => deps.store(assetId, pixels))
    .then(
      () => deps.assets.unpin(assetId),
      (err: unknown) => {
        // Couldn't store the pixels: don't leave the design pointing at a picture that doesn't exist on disk.
        deps.live((layers) =>
          layers.flatMap((l) => {
            if (l.type !== 'paint' || l.assetId !== assetId) return [l];
            return previous.id ? [{ ...l, assetId: previous.id }] : [];
          }),
        );
        deps.assets.unpin(assetId);
        deps.onError(err);
      },
    );
  deps.hold(work);
  return { assetId, layer };
}

