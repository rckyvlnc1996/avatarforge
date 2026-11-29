import { migrateProject, type ProjectDocument } from './schema';

/**
 * Small IndexedDB wrapper (no dependency). Stores:
 * - projects: full ProjectDocument JSON, keyed by id
 * - versions: snapshots for version history, indexed by projectId
 * - assets:   binary assets (images, paint layers, thumbnails), indexed by projectId
 * - exports:  export history records (no file contents), indexed by projectId (added in DB version 2)
 * - collections: user-made groups of projects for organising products (added in DB version 3)
 * - avatarThumbs: cached 3D avatar pictures of each design for cards (added in DB version 4), keyed by projectId.
 *   Kept apart from `assets` so they never end up in backups, duplicates or unused-image clean-up.
 */
export const DB_NAME = 'avatarforge';
const DB_VERSION = 4;

export type VersionReason = 'created' | 'autosave' | 'before-restore' | 'manual';

export interface VersionRecord {
  id: string;
  projectId: string;
  createdAt: string;
  reason: VersionReason;
  /** Project document at that point in time. */
  document: ProjectDocument;
}

export interface AssetRecord {
  id: string;
  projectId: string;
  ownerId: string | null;
  blob: Blob;
  format: 'png' | 'jpeg' | 'webp';
  width: number;
  height: number;
  size: number;
  /** 'product' = a 3D product picture saved for the Product page (Milestone 9). */
  assetType: 'image' | 'paint' | 'thumbnail' | 'product';
  createdAt: string;
}

/** One generated export file. The file itself is handed to the user (download/share) and not kept. */
export interface ExportRecord {
  id: string;
  projectId: string;
  /** What was exported. */
  exportType: 'clothing' | 'thumbnail' | 'backup';
  format: 'png' | 'json';
  fileName: string;
  width: number | null;
  height: number | null;
  size: number;
  /** Validation outcome at export time (clothing exports only). */
  validation: { passed: number; warnings: number; failures: number } | null;
  createdAt: string;
}

/** A named group of projects (e.g. "Summer drop"). Order of projectIds = display order. */
export interface CollectionRecord {
  id: string;
  name: string;
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** Cached avatar picture of a project; `sourceKey` says which version of the design it shows. */
export interface AvatarThumbRecord {
  projectId: string;
  sourceKey: string;
  blob: Blob;
  createdAt: string;
}

export class StorageError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'StorageError';
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new StorageError('Saving was interrupted.'));
  });
}

export function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new StorageError('This browser can’t save projects (IndexedDB is unavailable). Try Chrome, outside private mode.'));
  }
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('versions')) {
        db.createObjectStore('versions', { keyPath: 'id' }).createIndex('projectId', 'projectId');
      }
      if (!db.objectStoreNames.contains('assets')) {
        db.createObjectStore('assets', { keyPath: 'id' }).createIndex('projectId', 'projectId');
      }
      if (!db.objectStoreNames.contains('exports')) {
        db.createObjectStore('exports', { keyPath: 'id' }).createIndex('projectId', 'projectId');
      }
      if (!db.objectStoreNames.contains('collections')) {
        db.createObjectStore('collections', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('avatarThumbs')) {
        db.createObjectStore('avatarThumbs', { keyPath: 'projectId' });
      }
    };
    open.onsuccess = () => {
      const db = open.result;
      // Another tab upgraded the schema: close so it can proceed, and reopen lazily next time.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    open.onerror = () => reject(new StorageError('Couldn’t open project storage on this device.', { cause: open.error }));
    open.onblocked = () => reject(new StorageError('AvatarForge is open in another tab that is blocking an update. Close other tabs and reload.'));
  }).catch((err: unknown) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

/** Closes the connection; the next call reopens it (used when simulating an app restart). */
export async function closeDatabase(): Promise<void> {
  const db = await dbPromise?.catch(() => null);
  db?.close();
  dbPromise = null;
}

/** For tests: drop the cached connection and delete the database. */
export async function resetDatabaseForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise.catch(() => null);
    db?.close();
  }
  dbPromise = null;
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
    r.onblocked = () => resolve();
  });
}

function wrap(err: unknown, action: string): never {
  if (err instanceof StorageError) throw err;
  if (err instanceof DOMException && err.name === 'QuotaExceededError') {
    throw new StorageError('Your phone is out of storage space for AvatarForge. Free up space or delete old projects.', { cause: err });
  }
  throw new StorageError(`Couldn’t ${action}. Please try again.`, { cause: err });
}

// ---------- projects ----------

export async function putProject(doc: ProjectDocument): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('projects', 'readwrite');
    tx.objectStore('projects').put(doc);
    await done(tx);
  } catch (err) {
    wrap(err, 'save the project');
  }
}

export async function getProject(id: string): Promise<ProjectDocument | null> {
  const db = await openDatabase();
  const raw = await req(db.transaction('projects').objectStore('projects').get(id));
  return raw ? migrateProject(raw) : null;
}

/** All projects, most recently updated first. Unreadable records are skipped (and reported) rather than hiding everything. */
export async function listProjects(): Promise<ProjectDocument[]> {
  const db = await openDatabase();
  const raws = await req(db.transaction('projects').objectStore('projects').getAll());
  const docs: ProjectDocument[] = [];
  for (const raw of raws) {
    try {
      docs.push(migrateProject(raw));
    } catch (err) {
      console.warn('Skipping unreadable project', err);
    }
  }
  return docs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Deletes a project together with its versions, assets and export history in one transaction, and takes it out of collections. */
export async function deleteProjectRecords(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(['projects', 'versions', 'assets', 'exports', 'collections', 'avatarThumbs'], 'readwrite');
    tx.objectStore('projects').delete(id);
    tx.objectStore('avatarThumbs').delete(id);
    for (const store of ['versions', 'assets', 'exports'] as const) {
      const index = tx.objectStore(store).index('projectId');
      const keys = await req(index.getAllKeys(IDBKeyRange.only(id)));
      for (const key of keys) tx.objectStore(store).delete(key);
    }
    const collections = tx.objectStore('collections');
    for (const c of (await req(collections.getAll())) as CollectionRecord[]) {
      if (c.projectIds.includes(id)) collections.put({ ...c, projectIds: c.projectIds.filter((p) => p !== id) });
    }
    await done(tx);
  } catch (err) {
    wrap(err, 'delete the project');
  }
}

// ---------- versions ----------

export async function putVersion(record: VersionRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('versions', 'readwrite');
    tx.objectStore('versions').put(record);
    await done(tx);
  } catch (err) {
    wrap(err, 'save a version');
  }
}

/** Newest first. */
export async function listVersions(projectId: string): Promise<VersionRecord[]> {
  const db = await openDatabase();
  const records = await req(db.transaction('versions').objectStore('versions').index('projectId').getAll(IDBKeyRange.only(projectId)));
  return (records as VersionRecord[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getVersion(id: string): Promise<VersionRecord | null> {
  const db = await openDatabase();
  const rec = (await req(db.transaction('versions').objectStore('versions').get(id))) as VersionRecord | undefined;
  return rec ? { ...rec, document: migrateProject(rec.document) } : null;
}

/** Keeps the newest `keep` versions of a project. */
export async function pruneVersions(projectId: string, keep: number): Promise<number> {
  const versions = await listVersions(projectId);
  const extra = versions.slice(keep);
  if (extra.length === 0) return 0;
  const db = await openDatabase();
  const tx = db.transaction('versions', 'readwrite');
  for (const v of extra) tx.objectStore('versions').delete(v.id);
  await done(tx);
  return extra.length;
}

// ---------- assets ----------

export async function putAsset(record: AssetRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('assets', 'readwrite');
    tx.objectStore('assets').put(record);
    await done(tx);
  } catch (err) {
    wrap(err, 'save the image');
  }
}

export async function getAsset(id: string): Promise<AssetRecord | null> {
  const db = await openDatabase();
  return ((await req(db.transaction('assets').objectStore('assets').get(id))) as AssetRecord | undefined) ?? null;
}

export async function listAssets(projectId: string): Promise<AssetRecord[]> {
  const db = await openDatabase();
  return (await req(db.transaction('assets').objectStore('assets').index('projectId').getAll(IDBKeyRange.only(projectId)))) as AssetRecord[];
}

/** Deletes the given assets (ignores ids that don't exist). */
export async function deleteAssets(ids: Iterable<string>): Promise<void> {
  const list = [...ids];
  if (list.length === 0) return;
  try {
    const db = await openDatabase();
    const tx = db.transaction('assets', 'readwrite');
    for (const id of list) tx.objectStore('assets').delete(id);
    await done(tx);
  } catch (err) {
    wrap(err, 'clean up unused images');
  }
}

// ---------- avatar thumbnails (cache) ----------

export async function getAvatarThumb(projectId: string): Promise<AvatarThumbRecord | null> {
  const db = await openDatabase();
  return ((await req(db.transaction('avatarThumbs').objectStore('avatarThumbs').get(projectId))) as AvatarThumbRecord | undefined) ?? null;
}

/** Saves a cached avatar picture. Failing to cache is not an error worth showing: the card just re-renders next time. */
export async function putAvatarThumb(record: AvatarThumbRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('avatarThumbs', 'readwrite');
    tx.objectStore('avatarThumbs').put(record);
    await done(tx);
  } catch {
    // Out of space or storage unavailable: skip caching.
  }
}

// ---------- export history ----------

export async function putExport(record: ExportRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('exports', 'readwrite');
    tx.objectStore('exports').put(record);
    await done(tx);
  } catch (err) {
    wrap(err, 'save the export history');
  }
}

/** Newest first. */
export async function listExports(projectId: string): Promise<ExportRecord[]> {
  const db = await openDatabase();
  const index = db.transaction('exports').objectStore('exports').index('projectId');
  const all = await req(index.getAll(IDBKeyRange.only(projectId)) as IDBRequest<ExportRecord[]>);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ---------- collections ----------

export async function putCollection(record: CollectionRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('collections', 'readwrite');
    tx.objectStore('collections').put(record);
    await done(tx);
  } catch (err) {
    wrap(err, 'save the collection');
  }
}

export async function getCollection(id: string): Promise<CollectionRecord | null> {
  const db = await openDatabase();
  return ((await req(db.transaction('collections').objectStore('collections').get(id))) as CollectionRecord | undefined) ?? null;
}

/** Alphabetical by name. */
export async function listCollections(): Promise<CollectionRecord[]> {
  const db = await openDatabase();
  const all = (await req(db.transaction('collections').objectStore('collections').getAll())) as CollectionRecord[];
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

export async function deleteCollectionRecord(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('collections', 'readwrite');
    tx.objectStore('collections').delete(id);
    await done(tx);
  } catch (err) {
    wrap(err, 'delete the collection');
  }
}
