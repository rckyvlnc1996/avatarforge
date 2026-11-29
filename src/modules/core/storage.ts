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
 * - syncState: per-project cloud sync bookkeeping (added in DB version 5, Milestone 10), keyed by projectId.
 *   Survives local deletion as a "tombstone" until the cloud copy has been deleted too.
 * - cloudSync: cloud sync bookkeeping for everything that isn't a project (added in DB version 6): one record per
 *   collection (`collection:<id>`, with a tombstone after local deletion) plus `exports` and `academy` (back-off only).
 */
export const DB_NAME = 'avatarforge';
const DB_VERSION = 6;

export type VersionReason = 'created' | 'autosave' | 'before-restore' | 'manual' | 'before-sync';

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
  /** True once the record is in the cloud (or came from it). Only metadata is ever synced, never the file. */
  synced?: boolean;
}

/** When a project was last added to / removed from a collection (ISO times). Removals stay as tombstones so they sync. */
export interface MemberClock {
  addedAt: string | null;
  removedAt: string | null;
}

/** A named group of projects (e.g. "Summer drop"). Order of projectIds = display order. */
export interface CollectionRecord {
  id: string;
  name: string;
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
  /** Account the collection is synced with; null/missing = not claimed yet (made while signed out). */
  ownerId?: string | null;
  /** When the name last changed (last writer wins across devices). Filled in by putCollection. */
  nameUpdatedAt?: string;
  /** Add/remove times per project, including removed ones. Filled in by putCollection. */
  members?: Record<string, MemberClock>;
}

/**
 * Fills in the sync clocks of a collection from what changed since `prev`: a renamed collection gets a new
 * `nameUpdatedAt`, added projects a new `addedAt`, removed projects a `removedAt` tombstone. `at` = time of the change.
 */
export function stampCollection(prev: CollectionRecord | undefined, next: CollectionRecord, changeAt: string): CollectionRecord {
  // Every change gets a strictly later time, even two in the same millisecond: sync spots changes by `updatedAt`.
  const at = prev && changeAt <= prev.updatedAt ? afterTime(prev.updatedAt) : changeAt;
  next = { ...next, updatedAt: at > next.updatedAt ? at : next.updatedAt };
  const members: Record<string, MemberClock> = { ...(prev?.members ?? next.members ?? {}) };
  const before = new Set(prev?.projectIds ?? []);
  // Older records (before sync) have no clocks: their projects count as added when the collection last changed.
  for (const id of before) if (!members[id]) members[id] = { addedAt: prev?.updatedAt ?? at, removedAt: null };
  const after = new Set(next.projectIds);
  for (const id of after) {
    if (!before.has(id) || !members[id]) members[id] = { addedAt: at, removedAt: members[id]?.removedAt ?? null };
  }
  for (const id of before) if (!after.has(id)) members[id] = { addedAt: members[id]?.addedAt ?? null, removedAt: at };
  const nameUpdatedAt = !prev ? (next.nameUpdatedAt ?? at) : prev.name !== next.name ? at : (prev.nameUpdatedAt ?? prev.createdAt);
  return { ...next, nameUpdatedAt, members };
}

/** One millisecond after an ISO time. */
export function afterTime(iso: string): string {
  return new Date(new Date(iso).getTime() + 1).toISOString();
}

/** Sync bookkeeping for a collection (`collection:<id>`), the export history (`exports`) or Academy progress (`academy`). */
export interface CloudSyncRecord {
  key: string;
  ownerId: string;
  /** Cloud revision last seen (collections). */
  remoteVersion: number;
  /** Local `updatedAt` at the last sync; a different value means unsynced local changes (collections). */
  localStamp: string | null;
  /** Deleted on this device; the cloud copy still has to be deleted (collections). */
  deleted: boolean;
  deletedAt: string | null;
  lastSyncedAt: string | null;
  error: string | null;
  failures: number;
  nextRetryAt: string | null;
}

export const collectionSyncKey = (id: string): string => `collection:${id}`;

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
      if (!db.objectStoreNames.contains('syncState')) {
        db.createObjectStore('syncState', { keyPath: 'projectId' });
      }
      if (!db.objectStoreNames.contains('cloudSync')) {
        db.createObjectStore('cloudSync', { keyPath: 'key' });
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

/**
 * Writes `doc` only if the stored project still has `expectedVersion` (or doesn't exist when `expectedVersion` is null),
 * in one transaction, so a background sync can never overwrite an edit that was saved in the meantime.
 * Returns false when the stored project changed.
 */
export async function putProjectIfVersion(doc: ProjectDocument, expectedVersion: number | null): Promise<boolean> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('projects', 'readwrite');
    const store = tx.objectStore('projects');
    const current = (await req(store.get(doc.id))) as { version?: number } | undefined;
    const matches = expectedVersion === null ? current === undefined : current?.version === expectedVersion;
    if (matches) store.put(doc);
    await done(tx);
    return matches;
  } catch (err) {
    wrap(err, 'save the project');
  }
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
    const at = new Date().toISOString();
    for (const c of (await req(collections.getAll())) as CollectionRecord[]) {
      if (c.projectIds.includes(id)) collections.put(stampCollection(c, { ...c, projectIds: c.projectIds.filter((p) => p !== id), updatedAt: at }, at));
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

/** Every export record on this device (for cloud sync). */
export async function listAllExports(): Promise<ExportRecord[]> {
  const db = await openDatabase();
  return (await req(db.transaction('exports').objectStore('exports').getAll())) as ExportRecord[];
}

/**
 * Saves export records from cloud sync in one transaction. A record is skipped if its project is no longer on this
 * device (deleted meanwhile), so history never outlives its design.
 */
export async function putSyncedExports(records: ExportRecord[]): Promise<number> {
  if (records.length === 0) return 0;
  try {
    const db = await openDatabase();
    const tx = db.transaction(['exports', 'projects'], 'readwrite');
    let written = 0;
    for (const r of records) {
      if ((await req(tx.objectStore('projects').getKey(r.projectId))) === undefined) continue;
      tx.objectStore('exports').put({ ...r, synced: true });
      written++;
    }
    await done(tx);
    return written;
  } catch (err) {
    wrap(err, 'save the export history');
  }
}

// ---------- collections ----------

/** Saves a change made on this device; the sync clocks (name time, add/remove times) are filled in from the change. */
export async function putCollection(record: CollectionRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('collections', 'readwrite');
    const store = tx.objectStore('collections');
    const prev = (await req(store.get(record.id))) as CollectionRecord | undefined;
    store.put(stampCollection(prev, record, record.updatedAt));
    await done(tx);
  } catch (err) {
    wrap(err, 'save the collection');
  }
}

/**
 * Cloud sync's write: stores `record` as is (clocks already merged), only if the stored collection still has
 * `expectedUpdatedAt` (or doesn't exist when null), so a change made meanwhile on this device is never lost.
 */
export async function putCollectionIfUnchanged(record: CollectionRecord, expectedUpdatedAt: string | null): Promise<boolean> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('collections', 'readwrite');
    const store = tx.objectStore('collections');
    const current = (await req(store.get(record.id))) as CollectionRecord | undefined;
    const matches = expectedUpdatedAt === null ? current === undefined : current?.updatedAt === expectedUpdatedAt;
    if (matches) store.put(record);
    await done(tx);
    return matches;
  } catch (err) {
    wrap(err, 'save the collection');
  }
}

/** Cloud sync's delete (the cloud copy is already deleted): only if unchanged since `expectedUpdatedAt`. */
export async function deleteCollectionIfUnchanged(id: string, expectedUpdatedAt: string): Promise<boolean> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(['collections', 'cloudSync'], 'readwrite');
    const current = (await req(tx.objectStore('collections').get(id))) as CollectionRecord | undefined;
    const matches = current?.updatedAt === expectedUpdatedAt;
    if (matches) {
      tx.objectStore('collections').delete(id);
      tx.objectStore('cloudSync').delete(collectionSyncKey(id));
    }
    await done(tx);
    return matches;
  } catch (err) {
    wrap(err, 'delete the collection');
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

/** Deletes a collection on this device. If it was backed up, a tombstone remembers to delete the cloud copy too. */
export async function deleteCollectionRecord(id: string, now = new Date()): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(['collections', 'cloudSync'], 'readwrite');
    tx.objectStore('collections').delete(id);
    const syncStore = tx.objectStore('cloudSync');
    const state = (await req(syncStore.get(collectionSyncKey(id)))) as CloudSyncRecord | undefined;
    if (state) syncStore.put({ ...state, deleted: true, deletedAt: now.toISOString() });
    await done(tx);
  } catch (err) {
    wrap(err, 'delete the collection');
  }
}

// ---------- cloud sync bookkeeping (Milestone 10) ----------

export interface SyncStateRecord {
  projectId: string;
  /** Account the project was synced with. */
  ownerId: string;
  /** Cloud revision this device last saw. */
  remoteVersion: number;
  /** Local document version at that moment; a different current version means unsynced local edits. */
  localVersion: number;
  /** Images already stored in the cloud (so an interrupted upload resumes where it stopped). */
  uploadedAssetIds: string[];
  lastSyncedAt: string | null;
  /** Last error shown to the user, cleared on success. */
  error: string | null;
  failures: number;
  /** Earliest time to retry after an error (backoff). */
  nextRetryAt: string | null;
  /** Deleted on this device; the cloud copy still has to be deleted. */
  deleted: boolean;
  /** Both this device and the cloud changed since the last sync; waits for the user to choose. */
  conflict: { remoteVersion: number; remoteUpdatedAt: string; remoteDeleted: boolean } | null;
}

export async function getSyncState(projectId: string): Promise<SyncStateRecord | null> {
  const db = await openDatabase();
  return ((await req(db.transaction('syncState').objectStore('syncState').get(projectId))) as SyncStateRecord | undefined) ?? null;
}

export async function listSyncStates(): Promise<SyncStateRecord[]> {
  const db = await openDatabase();
  return (await req(db.transaction('syncState').objectStore('syncState').getAll())) as SyncStateRecord[];
}

export async function putSyncState(record: SyncStateRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('syncState', 'readwrite');
    tx.objectStore('syncState').put(record);
    await done(tx);
  } catch (err) {
    wrap(err, 'save the sync status');
  }
}

export async function deleteSyncState(projectId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction('syncState', 'readwrite');
  tx.objectStore('syncState').delete(projectId);
  await done(tx);
}

// ---------- cloud sync bookkeeping for collections, export history and Academy progress (DB version 6) ----------

export async function getCloudSync(key: string): Promise<CloudSyncRecord | null> {
  const db = await openDatabase();
  return ((await req(db.transaction('cloudSync').objectStore('cloudSync').get(key))) as CloudSyncRecord | undefined) ?? null;
}

export async function listCloudSync(): Promise<CloudSyncRecord[]> {
  const db = await openDatabase();
  return (await req(db.transaction('cloudSync').objectStore('cloudSync').getAll())) as CloudSyncRecord[];
}

export async function putCloudSync(record: CloudSyncRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction('cloudSync', 'readwrite');
    tx.objectStore('cloudSync').put(record);
    await done(tx);
  } catch (err) {
    wrap(err, 'save the sync status');
  }
}

export async function deleteCloudSync(key: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction('cloudSync', 'readwrite');
  tx.objectStore('cloudSync').delete(key);
  await done(tx);
}
