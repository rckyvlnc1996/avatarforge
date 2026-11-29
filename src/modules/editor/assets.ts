import { newId } from '../core/schema';
import { getAsset, putAsset, type AssetRecord } from '../core/storage';

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t encode the image.'))), type, quality);
  });
}

/** Decodes a blob into something drawImage accepts. Prefers ImageBitmap (off the main thread on Chrome). */
export async function decodeBlob(blob: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves canvas pixels as a new immutable asset of the project. */
export async function saveCanvasAsset(
  projectId: string,
  canvas: HTMLCanvasElement,
  assetType: AssetRecord['assetType'],
  format: 'png' | 'jpeg' = 'png',
  id = newId(),
): Promise<AssetRecord> {
  const blob = await canvasToBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg', format === 'jpeg' ? 0.92 : undefined);
  const record: AssetRecord = {
    id,
    projectId,
    ownerId: null,
    blob,
    format,
    width: canvas.width,
    height: canvas.height,
    size: blob.size,
    assetType,
    createdAt: new Date().toISOString(),
  };
  await putAsset(record);
  return record;
}

interface Entry {
  source: CanvasImageSource;
  /** Not yet written to IndexedDB: must not be evicted. */
  pinned: boolean;
}

/**
 * Decoded image/drawing pixels by asset id, with a small LRU so long undo histories don't exhaust memory on budget
 * phones. Evicted entries are simply decoded again from IndexedDB when needed.
 */
export class AssetCache {
  private entries = new Map<string, Entry>();
  private loading = new Set<string>();
  private failed = new Set<string>();
  private disposed = false;

  constructor(
    private readonly onLoaded: () => void,
    private readonly limit = 16,
  ) {}

  /** Pixels for an asset, or null while loading / if missing. Starts loading on first request. */
  get(id: string): CanvasImageSource | null {
    const hit = this.entries.get(id);
    if (hit) {
      // Refresh LRU order.
      this.entries.delete(id);
      this.entries.set(id, hit);
      return hit.source;
    }
    if (!this.loading.has(id) && !this.failed.has(id)) void this.load(id);
    return null;
  }

  isMissing(id: string): boolean {
    return this.failed.has(id);
  }

  isReady(id: string): boolean {
    return this.entries.has(id);
  }

  set(id: string, source: CanvasImageSource, pinned = false) {
    this.entries.delete(id);
    this.entries.set(id, { source, pinned });
    this.failed.delete(id);
    this.evict();
  }

  unpin(id: string) {
    const e = this.entries.get(id);
    if (e) e.pinned = false;
    this.evict();
  }

  private evict() {
    if (this.entries.size <= this.limit) return;
    for (const [id, e] of this.entries) {
      if (this.entries.size <= this.limit) break;
      if (e.pinned) continue;
      this.entries.delete(id);
      if (typeof ImageBitmap !== 'undefined' && e.source instanceof ImageBitmap) e.source.close();
    }
  }

  private async load(id: string) {
    this.loading.add(id);
    try {
      const rec = await getAsset(id);
      if (!rec) throw new Error('missing');
      const source = await decodeBlob(rec.blob);
      if (this.disposed) return;
      this.set(id, source);
    } catch {
      this.failed.add(id);
    } finally {
      this.loading.delete(id);
      if (!this.disposed) this.onLoaded();
    }
  }

  dispose() {
    this.disposed = true;
    for (const e of this.entries.values()) {
      if (typeof ImageBitmap !== 'undefined' && e.source instanceof ImageBitmap) e.source.close();
    }
    this.entries.clear();
  }
}
