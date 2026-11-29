import { documentAssetIds, notifyProjectsChanged, snapshotVersion, addNewProject } from '../core/projects';
import { migrateProject, newId, type ProjectDocument } from '../core/schema';
import { notifyCollections } from '../core/product';
import {
  deleteCloudSync,
  deleteProjectRecords,
  deleteSyncState,
  getAsset,
  getProject,
  getSyncState,
  listCloudSync,
  listCollections,
  listProjects,
  listSyncStates,
  putCollectionIfUnchanged,
  putAsset,
  putProject,
  putProjectIfVersion,
  putSyncState,
  type AssetRecord,
  type SyncStateRecord,
} from '../core/storage';
import { friendlySyncError, retryAt, SyncError } from './errors';
import { runLibrarySync, type LibraryRemote } from './library';

export { friendlySyncError, SyncError };

/**
 * Cloud sync engine (spec §10 "Cloud synchronization", Milestone 10).
 *
 * Local-first: IndexedDB on the phone is the source of truth and the app works fully offline. When signed in and
 * online, each run:
 *   1. claims local-only projects for the signed-in account,
 *   2. pushes projects edited on this device (images first, then the document),
 *   3. pulls projects changed or created on other devices,
 *   4. carries deletions both ways (cloud rows are soft-deleted),
 *   5. syncs collections, export history and Academy progress (library.ts), which merge without asking.
 * Conflicts are detected with version numbers: this device remembers the cloud revision it last saw
 * (`remoteVersion`) and its own document version at that time (`localVersion`). Cloud updates are conditional
 * ("only if the cloud is still at remoteVersion"), so a newer change is never overwritten silently. When both
 * sides changed, nothing is overwritten: the project is marked as a conflict and the user chooses
 * (keep mine / keep the cloud's / keep both).
 *
 * The remote side is an interface so the engine is tested without a network (see engine.test.ts).
 */

export interface RemoteProjectMeta {
  id: string;
  version: number;
  updatedAt: string;
  deletedAt: string | null;
}

export interface RemoteProject extends RemoteProjectMeta {
  document: unknown;
}

export interface RemoteAssetMeta {
  id: string;
  projectId: string;
  format: AssetRecord['format'];
  width: number;
  height: number;
  size: number;
  assetType: AssetRecord['assetType'];
}

export interface ProjectRow {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  /** Cloud column project_type, copied from the document. */
  projectType: ProjectDocument["projectType"];
  /**
   * Cloud column clothing_type: only meaningful for classic clothing, so null for other project types. Locally an
   * accessory keeps a placeholder clothingType ("tshirt") so clothing-only code never sees a missing value; that
   * placeholder is never sent to the cloud. Pulls read the document, not these columns.
   */
  clothingType: string | null;
  schemaVersion: number;
  document: ProjectDocument;
  thumbnailAssetId: string | null;
}

export interface SyncRemote {
  /** Every project of the signed-in user, including soft-deleted ones, without documents. */
  listProjects(): Promise<RemoteProjectMeta[]>;
  getProject(id: string): Promise<RemoteProject | null>;
  /** Creates the cloud row at version 1. Returns 'exists' if a row with this id is already there. */
  insertProject(row: ProjectRow): Promise<RemoteProjectMeta | 'exists'>;
  /** Replaces the row (and clears a soft delete) only if the cloud is still at `expectedVersion`; null otherwise. */
  updateProject(row: ProjectRow, expectedVersion: number): Promise<RemoteProjectMeta | null>;
  /** Soft-deletes only if the cloud is still at `expectedVersion`. */
  softDeleteProject(id: string, expectedVersion: number): Promise<boolean>;
  listAssets(projectId: string): Promise<RemoteAssetMeta[]>;
  /** Stores the file and its record. Must succeed (not fail) if the same asset was uploaded before. */
  uploadAsset(ownerId: string, meta: RemoteAssetMeta, blob: Blob): Promise<void>;
  downloadAsset(ownerId: string, meta: RemoteAssetMeta): Promise<Blob>;
  /** Collections, export history and Academy progress. Without it only projects sync. */
  library?: LibraryRemote;
}

/** Biggest project document the cloud accepts (the database also enforces ~2 MB). */
export const MAX_DOCUMENT_CHARS = 1_500_000;
/** Biggest single image the cloud accepts (matches the Storage bucket limit). */
export const MAX_ASSET_BYTES = 10 * 1024 * 1024;

export type SyncPhase = 'checking' | 'uploading' | 'downloading' | 'done';

export interface SyncProgress {
  phase: SyncPhase;
  /** Projects handled so far / to handle in this run. */
  done: number;
  total: number;
  projectId: string | null;
}

export interface SyncSummary {
  pushed: number;
  pulled: number;
  deletedLocally: number;
  deletedInCloud: number;
  conflicts: number;
  errors: number;
  /** Ids of projects that ended the run in a conflict. */
  conflictIds: string[];
  /** Earliest time a failed project may be retried, if any failed. */
  nextRetryAt: string | null;
  /** Things worth telling the user (e.g. "kept a newer cloud version"). */
  notices: string[];
}

export interface SyncOptions {
  remote: SyncRemote;
  userId: string;
  /** Ignore retry back-off (manual "Sync now"). */
  force?: boolean;
  onProgress?: (p: SyncProgress) => void;
  /** Called with the project id whose sync is starting or finished (null), for per-project "Syncing…" badges. */
  onProject?: (projectId: string | null) => void;
  /** Stop between projects, e.g. when the app goes to the background. */
  signal?: AbortSignal;
  now?: () => Date;
  /** Override of MAX_DOCUMENT_CHARS (tests). */
  maxDocumentChars?: number;
}

function emptySummary(): SyncSummary {
  return { pushed: 0, pulled: 0, deletedLocally: 0, deletedInCloud: 0, conflicts: 0, errors: 0, conflictIds: [], nextRetryAt: null, notices: [] };
}

function newState(projectId: string, ownerId: string): SyncStateRecord {
  return {
    projectId,
    ownerId,
    remoteVersion: 0,
    localVersion: 0,
    uploadedAssetIds: [],
    lastSyncedAt: null,
    error: null,
    failures: 0,
    nextRetryAt: null,
    deleted: false,
    conflict: null,
  };
}

function toRow(doc: ProjectDocument, ownerId: string, maxChars = MAX_DOCUMENT_CHARS): ProjectRow {
  const document: ProjectDocument = { ...doc, ownerId, sync: { local: 'saved', cloud: 'synced' } };
  if (JSON.stringify(document).length > maxChars) {
    throw new SyncError('This design is too large to back up. Remove some layers or images and try again.', false);
  }
  return {
    id: doc.id,
    ownerId,
    name: doc.name,
    description: doc.description,
    projectType: doc.projectType,
    clothingType: doc.projectType === "classic-clothing" ? doc.clothingType : null,
    schemaVersion: doc.schemaVersion,
    document,
    thumbnailAssetId: doc.thumbnailAssetId,
  };
}

/** Same design? Compares documents ignoring bookkeeping fields that differ between devices. */
function sameDesign(a: ProjectDocument, b: ProjectDocument): boolean {
  const strip = (d: ProjectDocument) => JSON.stringify({ ...d, ownerId: null, version: 0, updatedAt: '', sync: null });
  return strip(a) === strip(b);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sets the cloud badge on the stored project without counting as an edit (no version bump). */
async function setCloudStatus(id: string, expectedVersion: number, cloud: ProjectDocument['sync']['cloud'], ownerId?: string): Promise<void> {
  const doc = await getProject(id);
  if (!doc || doc.version !== expectedVersion) return;
  if (doc.sync.cloud === cloud && (ownerId === undefined || doc.ownerId === ownerId)) return;
  await putProjectIfVersion({ ...doc, ownerId: ownerId ?? doc.ownerId, sync: { ...doc.sync, cloud } }, expectedVersion);
}

// ---------- push ----------

async function uploadAssets(remote: SyncRemote, doc: ProjectDocument, state: SyncStateRecord, ownerId: string): Promise<SyncStateRecord> {
  let current = state;
  for (const assetId of documentAssetIds(doc)) {
    if (current.uploadedAssetIds.includes(assetId)) continue;
    const asset = await getAsset(assetId);
    if (!asset) continue; // Referenced but missing on this device (e.g. a removed thumbnail): nothing to upload.
    if (!UUID.test(asset.id)) continue;
    if (asset.size > MAX_ASSET_BYTES) throw new SyncError('An image in this design is larger than 10 MB and can’t be backed up.', false);
    await remote.uploadAsset(
      ownerId,
      { id: asset.id, projectId: doc.id, format: asset.format, width: asset.width, height: asset.height, size: asset.size, assetType: asset.assetType },
      asset.blob,
    );
    // Remember each finished upload right away so an interrupted run resumes here.
    current = { ...current, uploadedAssetIds: [...current.uploadedAssetIds, assetId] };
    await putSyncState(current);
  }
  return current;
}

async function finishPush(doc: ProjectDocument, state: SyncStateRecord, meta: RemoteProjectMeta, now: Date): Promise<void> {
  await putSyncState({
    ...state,
    remoteVersion: meta.version,
    localVersion: doc.version,
    lastSyncedAt: now.toISOString(),
    error: null,
    failures: 0,
    nextRetryAt: null,
    conflict: null,
    deleted: false,
  });
  await setCloudStatus(doc.id, doc.version, 'synced');
}

async function markConflict(doc: ProjectDocument, state: SyncStateRecord, remote: RemoteProjectMeta | null): Promise<void> {
  await putSyncState({
    ...state,
    error: null,
    failures: 0,
    nextRetryAt: null,
    conflict: {
      remoteVersion: remote?.version ?? 0,
      remoteUpdatedAt: remote?.updatedAt ?? '',
      remoteDeleted: !remote || remote.deletedAt !== null,
    },
  });
  await setCloudStatus(doc.id, doc.version, 'conflict');
}

/** Pushes `doc`. Returns 'conflict' when the cloud moved on in the meantime. */
async function push(
  remote: SyncRemote,
  doc: ProjectDocument,
  state: SyncStateRecord,
  remoteMeta: RemoteProjectMeta | null,
  ownerId: string,
  now: Date,
  maxChars?: number,
): Promise<'pushed' | 'conflict'> {
  const row = toRow(doc, ownerId, maxChars);
  if (!remoteMeta) {
    const inserted = await remote.insertProject(row);
    if (inserted === 'exists') {
      await markConflict(doc, state, await remote.getProject(doc.id));
      return 'conflict';
    }
    // The row exists now, so the images (which reference it) can follow.
    const withAssets = await uploadAssets(remote, doc, state, ownerId);
    await finishPush(doc, withAssets, inserted, now);
    return 'pushed';
  }
  // Images first, so another device never pulls a document whose pictures aren't in the cloud yet.
  const withAssets = await uploadAssets(remote, doc, state, ownerId);
  const updated = await remote.updateProject(row, remoteMeta.version);
  if (!updated) {
    await markConflict(doc, withAssets, await remote.getProject(doc.id));
    return 'conflict';
  }
  await finishPush(doc, withAssets, updated, now);
  return 'pushed';
}

// ---------- pull ----------

/** Downloads the images a cloud document needs that aren't on this device (stored under `projectId`). */
async function downloadMissingAssets(
  remote: SyncRemote,
  doc: ProjectDocument,
  ownerId: string,
  projectId: string,
  idMap?: Map<string, string>,
): Promise<string[]> {
  const needed = [...documentAssetIds(doc)];
  const remoteAssets = new Map((await remote.listAssets(doc.id)).map((a) => [a.id, a]));
  const present: string[] = [];
  for (const id of needed) {
    const meta = remoteAssets.get(id);
    const localId = idMap?.get(id) ?? id;
    if (!idMap && (await getAsset(id))) {
      if (meta) present.push(id);
      continue;
    }
    if (!meta) {
      // The other device saved the document but its pictures are still uploading. Try again later.
      if (doc.thumbnailAssetId === id) continue;
      throw new SyncError('Some pictures for a design are still uploading from another device. Trying again soon.');
    }
    const blob = await remote.downloadAsset(ownerId, meta);
    await putAsset({
      id: localId,
      projectId,
      ownerId,
      blob,
      format: meta.format,
      width: meta.width,
      height: meta.height,
      size: blob.size,
      assetType: meta.assetType,
      createdAt: new Date().toISOString(),
    });
    present.push(id);
  }
  return present;
}

function fromCloud(remoteProject: RemoteProject, ownerId: string): ProjectDocument {
  let doc: ProjectDocument;
  try {
    doc = migrateProject(remoteProject.document);
  } catch {
    throw new SyncError('A design in the cloud was saved by a newer version of AvatarForge. Update the app to open it.', false);
  }
  return { ...doc, id: remoteProject.id, ownerId, sync: { local: 'saved', cloud: 'synced' } };
}

/** Writes the cloud version of a project locally. `expectedLocalVersion` null = it must not exist locally yet. */
async function pull(
  remote: SyncRemote,
  remoteProject: RemoteProject,
  state: SyncStateRecord | null,
  ownerId: string,
  expectedLocalVersion: number | null,
  now: Date,
): Promise<boolean> {
  const doc = fromCloud(remoteProject, ownerId);
  const present = await downloadMissingAssets(remote, doc, ownerId, doc.id);
  const written = await putProjectIfVersion(doc, expectedLocalVersion);
  if (!written) return false; // Edited (or created) on this device meanwhile: the next run sorts it out.
  await putSyncState({
    ...(state ?? newState(doc.id, ownerId)),
    ownerId,
    remoteVersion: remoteProject.version,
    localVersion: doc.version,
    uploadedAssetIds: present,
    lastSyncedAt: now.toISOString(),
    error: null,
    failures: 0,
    nextRetryAt: null,
    conflict: null,
    deleted: false,
  });
  return true;
}

// ---------- one run ----------

async function recordFailure(projectId: string, ownerId: string, err: unknown, now: Date): Promise<string> {
  const state = (await getSyncState(projectId)) ?? newState(projectId, ownerId);
  const failures = state.failures + 1;
  const nextRetryAt = retryAt(now, failures, err);
  await putSyncState({ ...state, failures, nextRetryAt, error: friendlySyncError(err) });
  return nextRetryAt;
}

/** Runs one sync pass. Never throws for a single project's failure: it's recorded and retried with back-off. */
export async function runSync(options: SyncOptions): Promise<SyncSummary> {
  const { remote, userId, force = false, onProgress, onProject, signal } = options;
  const now = () => (options.now ? options.now() : new Date());
  const summary = emptySummary();
  let changedLocally = false;

  onProgress?.({ phase: 'checking', done: 0, total: 0, projectId: null });
  const remoteList = await remote.listProjects(); // A failure here (offline, signed out) fails the whole run.
  const remoteById = new Map(remoteList.map((r) => [r.id, r]));

  // 1. Claim projects made before signing in, so they get backed up to this account.
  const locals: ProjectDocument[] = [];
  for (const doc of await listProjects()) {
    if (doc.ownerId === null) {
      const claimed = { ...doc, ownerId: userId, sync: { ...doc.sync, cloud: 'pending' as const } };
      if (await putProjectIfVersion(claimed, doc.version)) {
        locals.push(claimed);
        changedLocally = true;
      }
    } else if (doc.ownerId === userId) {
      locals.push(doc);
    }
    // Projects of another account on this phone are left alone.
  }
  const states = new Map((await listSyncStates()).filter((s) => s.ownerId === userId).map((s) => [s.projectId, s]));
  const localIds = new Set(locals.map((d) => d.id));

  type Job = { id: string; run: () => Promise<void> };
  const jobs: Job[] = [];
  const due = (s: SyncStateRecord | undefined) => force || !s?.nextRetryAt || s.nextRetryAt <= now().toISOString();

  // 2. Local deletions waiting to reach the cloud.
  for (const state of states.values()) {
    if (!state.deleted || localIds.has(state.projectId) || !due(state)) continue;
    jobs.push({
      id: state.projectId,
      run: async () => {
        const r = remoteById.get(state.projectId);
        if (!r || r.deletedAt) {
          await deleteSyncState(state.projectId);
          return;
        }
        if (r.version === state.remoteVersion && (await remote.softDeleteProject(state.projectId, state.remoteVersion))) {
          await deleteSyncState(state.projectId);
          summary.deletedInCloud++;
          return;
        }
        // Someone changed it on another device after this phone last synced: keep their newer version.
        const full = await remote.getProject(state.projectId);
        if (full && !full.deletedAt && (await pull(remote, full, { ...state, deleted: false }, userId, null, now()))) {
          summary.pulled++;
          changedLocally = true;
          summary.notices.push('A design you deleted had newer changes from another device, so it was kept.');
        } else {
          await deleteSyncState(state.projectId);
        }
      },
    });
  }

  // 3. Projects on this device.
  for (const doc of locals) {
    const state = states.get(doc.id);
    if (state?.conflict) {
      summary.conflicts++;
      summary.conflictIds.push(doc.id);
      continue; // Waits for the user's choice.
    }
    if (!due(state)) continue;
    if (!UUID.test(doc.id)) continue; // Older ids can't be stored in the cloud; they stay on this device.
    jobs.push({
      id: doc.id,
      run: async () => {
        const r = remoteById.get(doc.id) ?? null;
        const s = state ?? newState(doc.id, userId);
        if (!state) {
          if (!r) {
            await push(remote, doc, s, null, userId, now(), options.maxDocumentChars);
            summary.pushed++;
            return;
          }
          // Same id already in the cloud but never synced from here (e.g. sync data was cleared).
          const full = r.deletedAt ? null : await remote.getProject(doc.id);
          if (full && sameDesign(fromCloud(full, userId), doc)) {
            await finishPush(doc, { ...s, uploadedAssetIds: [] }, r, now());
            return;
          }
          await markConflict(doc, s, r);
          summary.conflicts++;
          summary.conflictIds.push(doc.id);
          return;
        }
        const localDirty = doc.version !== state.localVersion;
        if (!r) {
          // The cloud row is gone entirely: back it up again rather than deleting the user's work.
          await push(remote, doc, { ...state, uploadedAssetIds: [] }, null, userId, now(), options.maxDocumentChars);
          summary.pushed++;
          return;
        }
        const remoteChanged = r.version !== state.remoteVersion || r.deletedAt !== null;
        if (!localDirty && !remoteChanged) {
          await setCloudStatus(doc.id, doc.version, 'synced');
          if (state.error) await putSyncState({ ...state, error: null, failures: 0, nextRetryAt: null });
          return;
        }
        if (localDirty && !remoteChanged) {
          if ((await push(remote, doc, state, r, userId, now(), options.maxDocumentChars)) === 'pushed') summary.pushed++;
          else {
            summary.conflicts++;
            summary.conflictIds.push(doc.id);
          }
          return;
        }
        if (!localDirty && remoteChanged) {
          if (r.deletedAt) {
            await deleteProjectRecords(doc.id);
            await deleteSyncState(doc.id);
            summary.deletedLocally++;
            changedLocally = true;
            return;
          }
          const full = await remote.getProject(doc.id);
          if (full && (await pull(remote, full, state, userId, doc.version, now()))) {
            summary.pulled++;
            changedLocally = true;
          }
          return;
        }
        // Both changed: never overwrite either side.
        await markConflict(doc, state, r);
        summary.conflicts++;
        summary.conflictIds.push(doc.id);
      },
    });
  }

  // 4. New projects from other devices (or a new phone restoring from the cloud).
  for (const r of remoteList) {
    if (r.deletedAt || localIds.has(r.id)) continue;
    const state = states.get(r.id);
    if (state?.deleted) continue; // Handled above.
    if (!due(state)) continue;
    jobs.push({
      id: r.id,
      run: async () => {
        const full = await remote.getProject(r.id);
        if (full && !full.deletedAt && (await pull(remote, full, null, userId, null, now()))) {
          summary.pulled++;
          changedLocally = true;
        }
      },
    });
  }

  let done = 0;
  for (const job of jobs) {
    if (signal?.aborted) break;
    onProject?.(job.id);
    onProgress?.({ phase: 'uploading', done, total: jobs.length, projectId: job.id });
    try {
      await job.run();
    } catch (err) {
      summary.errors++;
      const next = await recordFailure(job.id, userId, err, now()).catch(() => null);
      if (next && (!summary.nextRetryAt || next < summary.nextRetryAt)) summary.nextRetryAt = next;
    }
    done++;
  }
  onProject?.(null);

  // 5. Collections, export history and Academy progress (after projects, which they point at).
  if (remote.library && !signal?.aborted) {
    const cloudProjectIds = new Set(remoteList.map((r) => r.id));
    for (const s of await listSyncStates()) if (s.ownerId === userId && s.remoteVersion > 0 && !s.deleted) cloudProjectIds.add(s.projectId);
    const localProjectIds = new Set((await listProjects()).filter((d) => d.ownerId === userId).map((d) => d.id));
    const lib = await runLibrarySync({ remote: remote.library, userId, force, now, signal, cloudProjectIds, localProjectIds });
    summary.pushed += lib.pushed;
    summary.pulled += lib.pulled;
    summary.deletedLocally += lib.deletedLocally;
    summary.deletedInCloud += lib.deletedInCloud;
    summary.errors += lib.errors;
    summary.notices.push(...lib.notices);
    if (lib.nextRetryAt && (!summary.nextRetryAt || lib.nextRetryAt < summary.nextRetryAt)) summary.nextRetryAt = lib.nextRetryAt;
  }
  onProgress?.({ phase: 'done', done, total: jobs.length, projectId: null });
  if (changedLocally || summary.pushed > 0) notifyProjectsChanged();
  return summary;
}

// ---------- conflict resolution (user's choice) ----------

export type ConflictChoice = 'mine' | 'cloud' | 'both';

/**
 * Resolves a conflict the user was shown.
 * - mine: this device's version replaces the cloud's (the cloud keeps the old one in its history).
 * - cloud: the cloud's version replaces this device's (this device's version is kept in version history first).
 * - both: the cloud's version is saved as a separate copy, then this device's version is backed up.
 */
export async function resolveConflict(remote: SyncRemote, userId: string, projectId: string, choice: ConflictChoice, now = new Date()): Promise<void> {
  const doc = await getProject(projectId);
  const state = await getSyncState(projectId);
  if (!doc || !state) throw new SyncError('That design is no longer on this device.', false);
  const r = await remote.getProject(projectId);
  const cloudGone = !r || r.deletedAt !== null;

  if (choice === 'cloud') {
    await snapshotVersion(doc, 'before-sync');
    if (cloudGone) {
      await deleteProjectRecords(projectId);
      await deleteSyncState(projectId);
    } else if (!(await pull(remote, r, { ...state, conflict: null }, userId, doc.version, now))) {
      throw new SyncError('The design changed while resolving. Try again.');
    }
    notifyProjectsChanged();
    return;
  }

  if (choice === 'both' && !cloudGone) {
    const cloudDoc = fromCloud(r, userId);
    const copyId = newId();
    const idMap = new Map([...documentAssetIds(cloudDoc)].map((id) => [id, newId()]));
    await downloadMissingAssets(remote, cloudDoc, userId, copyId, idMap);
    const remap = (id: string) => idMap.get(id) ?? id;
    const copy: ProjectDocument = {
      ...cloudDoc,
      id: copyId,
      name: `${cloudDoc.name} (other device)`.slice(0, 80),
      layers: cloudDoc.layers.map((l) => (l.type === 'image' || l.type === 'paint' ? { ...l, id: newId(), assetId: remap(l.assetId) } : { ...l, id: newId() })),
      thumbnailAssetId: cloudDoc.thumbnailAssetId ? remap(cloudDoc.thumbnailAssetId) : null,
      product: { ...cloudDoc.product, pictureAssetIds: cloudDoc.product.pictureAssetIds.map(remap) },
      version: 1,
      sync: { local: 'saved', cloud: 'pending' },
    };
    await addNewProject(copy);
  }

  // 'mine' (and the second half of 'both'): back up this device's version over the cloud's.
  const base = { ...state, conflict: null };
  if (cloudGone && !r) {
    await push(remote, doc, { ...base, uploadedAssetIds: [] }, null, userId, now);
  } else {
    const result = await push(remote, doc, base, r, userId, now);
    if (result === 'conflict') throw new SyncError('The cloud changed again while resolving. Try again.');
  }
  notifyProjectsChanged();
}

/** Clears sync bookkeeping for an account (used after account deletion). Local designs stay on the phone. */
export async function forgetAccountSync(userId: string): Promise<void> {
  for (const s of await listSyncStates()) if (s.ownerId === userId) await deleteSyncState(s.projectId);
  for (const doc of await listProjects()) {
    if (doc.ownerId === userId) await putProject({ ...doc, ownerId: null, sync: { ...doc.sync, cloud: 'local-only' } });
  }
  for (const s of await listCloudSync()) if (s.ownerId === userId) await deleteCloudSync(s.key);
  for (const c of await listCollections()) {
    if (c.ownerId === userId) await putCollectionIfUnchanged({ ...c, ownerId: null }, c.updatedAt);
  }
  notifyProjectsChanged();
  notifyCollections();
}
