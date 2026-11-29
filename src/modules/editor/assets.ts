import { newId } from '../core/schema';
import { getAsset, putAsset, type AssetRecord } from '../core/storage';
import { downscaleSize, probeImageSize } from './imageImport';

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

/** Bytes read from the start of a file to find its size (EXIF blocks before the JPEG frame header can be large). */
const PROBE_BYTES = 256 * 1024;

/**
 * Decodes an image no bigger than `maxSide` on its longest side (aspect kept). Large photos are decoded straight to
 * the small size with createImageBitmap's resize options, so a 12 MP photo never needs ~48 MB of pixels at once.
 * Falls back to a full decode when the size can't be read, resizing isn't supported, or the result looks wrong.
 */
export async function decodeBlobWithin(blob: Blob, maxSide: number): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const size = await blob
      .slice(0, PROBE_BYTES)
      .arrayBuffer()
      .then((buf) => probeImageSize(new Uint8Array(buf)))
      .catch(() => null);
    if (size && Math.max(size.width, size.height) > maxSide) {
      const target = downscaleSize(size.width, size.height, maxSide);
      try {
        const bmp = await createImageBitmap(blob, { resizeWidth: target.width, resizeHeight: target.height, resizeQuality: 'high' });
        // Guard against a misread header (e.g. unexpected rotation): the aspect ratio must match.
        if (Math.abs(bmp.width / bmp.height - target.width / target.height) < 0.02) return bmp;
        bmp.close();
      } catch {
        // Resize options unsupported: decode normally below.
      }
    }
  }
  return decodeBlob(blob);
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
