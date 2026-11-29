import { addNewProject, documentAssetIds } from '../core/projects';
import { resetPublishing } from '../core/publishing';
import { migrateProject, newId, productForCopy, ProjectFormatError, type ProjectDocument } from '../core/schema';
import { deleteAssets, getAsset, putAsset, type AssetRecord } from '../core/storage';

/**
 * Project backups: one self-contained `.avatarforge.json` file with the editable project (layers, not a flat image)
 * and the pictures/drawings it uses, embedded as base64. Restoring always creates a NEW project (never overwrites).
 */

export const BACKUP_KIND = 'avatarforge-project-backup';
export const BACKUP_VERSION = 1;
/** Refuse to build or read backups larger than this (keeps low-memory phones from crashing). */
export const MAX_BACKUP_BYTES = 60 * 1024 * 1024;

const FORMATS = ['png', 'jpeg', 'webp'] as const;
type AssetFormat = (typeof FORMATS)[number];
const ASSET_TYPES = ['image', 'paint', 'thumbnail', 'product'] as const;
const MIME: Record<AssetFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

export interface BackupAsset {
  id: string;
  format: AssetFormat;
  width: number;
  height: number;
  assetType: AssetRecord['assetType'];
  /** Base64 of the file bytes. */
  data: string;
}

export interface BackupFile {
  kind: typeof BACKUP_KIND;
  backupVersion: number;
  app: 'AvatarForge';
  exportedAt: string;
  project: ProjectDocument;
  assets: BackupAsset[];
}

export class BackupError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BackupError';
  }
}

/** Bytes of a blob. Uses FileReader when `arrayBuffer()` is missing (blobs restored by some IndexedDB shims). */
export async function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Couldn’t read the file.'));
    reader.readAsArrayBuffer(blob);
  });
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Builds the backup file for a saved project. Version history isn't included (only the current design). */
export async function createBackup(doc: ProjectDocument, now = new Date()): Promise<Blob> {
  const assets: BackupAsset[] = [];
  let total = 0;
  for (const id of documentAssetIds(doc)) {
    const rec = await getAsset(id);
    if (!rec) continue; // Missing pictures are skipped, as in the editor.
    total += rec.size;
    if (total > MAX_BACKUP_BYTES) throw new BackupError('This project’s pictures are too large to back up in one file.');
    assets.push({ id: rec.id, format: rec.format, width: rec.width, height: rec.height, assetType: rec.assetType, data: bytesToBase64(await blobBytes(rec.blob)) });
  }
  const file: BackupFile = { kind: BACKUP_KIND, backupVersion: BACKUP_VERSION, app: 'AvatarForge', exportedAt: now.toISOString(), project: doc, assets };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function readAsset(raw: unknown): BackupAsset {
  if (!isObj(raw)) throw new BackupError('The backup contains a damaged picture.');
  const { id, format, width, height, assetType, data } = raw;
  if (typeof id !== 'string' || !id || typeof data !== 'string') throw new BackupError('The backup contains a damaged picture.');
  if (!FORMATS.includes(format as AssetFormat)) throw new BackupError('The backup contains a picture in an unsupported format.');
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) throw new BackupError('The backup contains a damaged picture.');
  const type = ASSET_TYPES.includes(assetType as AssetRecord['assetType']) ? (assetType as AssetRecord['assetType']) : 'image';
  return { id, format: format as AssetFormat, width: w, height: h, assetType: type, data };
}

/** Parses and checks a backup file without saving anything. Upgrades older project formats. */
export function parseBackup(text: string): { project: ProjectDocument; assets: BackupAsset[] } {
  if (text.length > MAX_BACKUP_BYTES * 1.4) throw new BackupError('This file is too large to restore on this phone.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('This file isn’t an AvatarForge backup (it couldn’t be read).');
  }
  if (!isObj(raw) || raw.kind !== BACKUP_KIND) throw new BackupError('This file isn’t an AvatarForge backup.');
  if (typeof raw.backupVersion !== 'number' || raw.backupVersion > BACKUP_VERSION) {
    throw new BackupError('This backup was made by a newer version of AvatarForge. Update the app and try again.');
  }
  let project: ProjectDocument;
  try {
    project = migrateProject(raw.project);
  } catch (err) {
    throw new BackupError(err instanceof ProjectFormatError ? err.message : 'The project in this backup is damaged.', { cause: err });
  }
  const assets = Array.isArray(raw.assets) ? raw.assets.map(readAsset) : [];
  return { project, assets };
}

/**
 * Restores a backup as a brand-new project (new project id, new layer ids, new asset ids), so it can never overwrite
 * an existing project, even when the same backup is imported twice.
 */
export async function importBackup(text: string, now = new Date()): Promise<ProjectDocument> {
  const { project, assets } = parseBackup(text);
  const copyId = newId();
  const iso = now.toISOString();
  const idMap = new Map<string, string>();
  // Decode every picture before writing anything, so a damaged one can't leave the others half-restored.
  const decoded = assets.map((a) => {
    try {
      return { a, bytes: base64ToBytes(a.data) };
    } catch (err) {
      throw new BackupError('The backup contains a damaged picture.', { cause: err });
    }
  });
  for (const { a } of decoded) idMap.set(a.id, newId());
  const remap = (id: string) => idMap.get(id) ?? id;
  // Assets and project live in separate stores, so if anything fails after the first asset write we delete what we wrote.
  const written: string[] = [];
  try {
    for (const { a, bytes } of decoded) {
      const newAssetId = remap(a.id);
      await putAsset({
        id: newAssetId,
        projectId: copyId,
        ownerId: null,
        blob: new Blob([bytes as BlobPart], { type: MIME[a.format] }),
        format: a.format,
        width: a.width,
        height: a.height,
        size: bytes.length,
        assetType: a.assetType,
        createdAt: iso,
      });
      written.push(newAssetId);
    }
    return await addNewProject(buildCopy());
  } catch (err) {
    try {
      await deleteAssets(written);
    } catch {
      // Best effort: the original error is what the user needs to see.
    }
    if (err instanceof BackupError) throw err;
    const reason = err instanceof Error && err.message ? ` ${err.message}` : '';
    throw new BackupError(`The backup couldn’t be restored, so nothing was saved.${reason}`, { cause: err });
  }

  function buildCopy(): ProjectDocument {
    return resetPublishing({
      ...project,
      id: copyId,
      ownerId: null,
      name: `${project.name} (restored)`.slice(0, 80),
      layers: project.layers.map((l) => (l.type === 'image' || l.type === 'paint' ? { ...l, id: newId(), assetId: remap(l.assetId) } : { ...l, id: newId() })),
      thumbnailAssetId: project.thumbnailAssetId && idMap.has(project.thumbnailAssetId) ? remap(project.thumbnailAssetId) : null,
      product: productForCopy(project.product, (id) => (idMap.has(id) ? remap(id) : null)),
      metadata: { ...project.metadata, favorite: false, archived: false, publishStatus: 'draft' },
      createdAt: iso,
      updatedAt: iso,
      version: 1,
      sync: { local: 'saved', cloud: 'local-only' },
    });
  }
}
