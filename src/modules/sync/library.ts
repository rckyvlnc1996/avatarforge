import { applySyncedProgress, clearProgressReset, getProgressForSync, pendingProgressReset } from '../academy/store';
import { notifyCollections } from '../core/product';
import {
  afterTime,
  collectionSyncKey,
  deleteCloudSync,
  deleteCollectionIfUnchanged,
  getCloudSync,
  listAllExports,
  listCloudSync,
  listCollections,
  putCloudSync,
  putCollectionIfUnchanged,
  putSyncedExports,
  type CloudSyncRecord,
  type CollectionRecord,
  type ExportRecord,
  type MemberClock,
} from '../core/storage';
import { friendlySyncError, retryAt, SyncError } from './errors';
import { isMember, lastChange, mergeCollection, mergeProgress, sameClock, type CollectionSide, type ProgressEntry } from './merge';

/**
 * Cloud sync for the user's library besides projects: collections (with membership), export history (metadata only,
 * never the files) and Forge Academy progress. Runs after the projects in each sync pass and follows the same rules:
 * local-first, dirty tracking, conditional cloud updates on a version number, soft deletes with tombstones,
 * back-off per item, and never silently overwriting newer data. Unlike projects these never need the user to
 * choose: they merge automatically (rules in merge.ts, mirrored by database triggers).
 */

export interface RemoteCollectionMeta {
  id: string;
  version: number;
  updatedAt: string;
  deletedAt: string | null;
}

export interface RemoteMember extends MemberClock {
  projectId: string;
  position: number;
}

export interface RemoteCollection extends RemoteCollectionMeta {
  name: string;
  nameUpdatedAt: string;
  createdAt: string;
  members: RemoteMember[];
}

export interface CollectionFields {
  id: string;
  name: string;
  nameUpdatedAt: string;
  createdAt: string;
}

export interface RemoteTutorialProgress {
  tutorialId: string;
  step: number;
  completed: boolean;
  updatedAt: string;
}

export interface LibraryRemote {
  /** Every collection of the signed-in user, including soft-deleted ones, without members. */
  listCollections(): Promise<RemoteCollectionMeta[]>;
  getCollection(id: string): Promise<RemoteCollection | null>;
  /** Creates the row at version 1; 'exists' if a row with this id is already there. */
  insertCollection(ownerId: string, c: CollectionFields): Promise<RemoteCollectionMeta | 'exists'>;
  /** Updates name (the newer name wins on the server too), clears a soft delete and bumps the version, only if still at `expectedVersion`. */
  updateCollection(c: CollectionFields, expectedVersion: number): Promise<RemoteCollectionMeta | null>;
  softDeleteCollection(id: string, expectedVersion: number, deletedAt: string): Promise<boolean>;
  /** Writes membership rows; the server keeps the later add/remove time of each, so this can't undo a newer change. */
  upsertMembers(ownerId: string, collectionId: string, members: RemoteMember[]): Promise<void>;
  listExports(): Promise<ExportRecord[]>;
  /** Stores export records; ones already in the cloud are left as they are. */
  insertExports(ownerId: string, records: ExportRecord[]): Promise<void>;
  listAcademyProgress(): Promise<RemoteTutorialProgress[]>;
  /** The server keeps the furthest step and the completed flag, so this can't lower progress. */
  upsertAcademyProgress(ownerId: string, rows: RemoteTutorialProgress[]): Promise<void>;
  /** Deletes the user's cloud progress saved up to `before` ("reset progress" on a device). */
  resetAcademyProgress(before: string): Promise<void>;
}

export interface LibraryOptions {
  remote: LibraryRemote;
  userId: string;
  force: boolean;
  now: () => Date;
  signal?: AbortSignal;
  /** Projects that exist in the cloud (membership and export rows must point at one). */
  cloudProjectIds: Set<string>;
  /** This account's projects on this device: their exports and memberships may be synced. */
  localProjectIds: Set<string>;
}

export interface LibrarySummary {
  pushed: number;
  pulled: number;
  deletedLocally: number;
  deletedInCloud: number;
  errors: number;
  nextRetryAt: string | null;
  notices: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TUTORIAL_ID = /^[a-z0-9-]{1,60}$/;
export const EXPORTS_KEY = 'exports';
export const ACADEMY_KEY = 'academy';
export const COLLECTIONS_KEY = 'collections';

function newCloudState(key: string, ownerId: string): CloudSyncRecord {
  return { key, ownerId, remoteVersion: 0, localStamp: null, deleted: false, deletedAt: null, lastSyncedAt: null, error: null, failures: 0, nextRetryAt: null };
}

function ok(state: CloudSyncRecord, now: Date, patch: Partial<CloudSyncRecord> = {}): CloudSyncRecord {
  return { ...state, ...patch, lastSyncedAt: now.toISOString(), error: null, failures: 0, nextRetryAt: null };
}

// ---------- collections ----------

function localSide(c: CollectionRecord): CollectionSide {
  const members = { ...(c.members ?? {}) };
  for (const id of c.projectIds) if (!isMember(members[id])) members[id] = { addedAt: c.updatedAt, removedAt: members[id]?.removedAt ?? null };
  return { name: c.name, nameUpdatedAt: c.nameUpdatedAt ?? c.createdAt, members, order: c.projectIds };
}

function remoteSide(r: RemoteCollection): CollectionSide {
  const members: Record<string, MemberClock> = {};
  for (const m of r.members) members[m.projectId] = { addedAt: m.addedAt, removedAt: m.removedAt };
  const order = [...r.members].sort((a, b) => a.position - b.position || a.projectId.localeCompare(b.projectId)).map((m) => m.projectId);
  return { name: r.name, nameUpdatedAt: r.nameUpdatedAt, members, order: order.filter((id) => isMember(members[id])) };
}

function toRecord(side: CollectionSide, base: { id: string; createdAt: string }, ownerId: string, updatedAt: string): CollectionRecord {
  return { id: base.id, name: side.name, projectIds: side.order, createdAt: base.createdAt, updatedAt, ownerId, nameUpdatedAt: side.nameUpdatedAt, members: side.members };
}

class CollectionSync {
  constructor(
    private readonly o: LibraryOptions,
    private readonly summary: LibrarySummary,
  ) {}

  private changed = false;

  /** Membership rows that differ from the cloud and can be stored there (their project is in the cloud). */
  private memberRows(merged: CollectionSide, remote: CollectionSide | null): { rows: RemoteMember[]; waiting: boolean } {
    const rows: RemoteMember[] = [];
    let waiting = false;
    for (const [projectId, clock] of Object.entries(merged.members)) {
      if (remote && sameClock(clock, remote.members[projectId])) continue;
      if (!this.o.cloudProjectIds.has(projectId)) {
        // A design of this account that isn't backed up yet: its membership follows on a later run.
        if (UUID.test(projectId) && this.o.localProjectIds.has(projectId) && isMember(clock)) waiting = true;
        continue;
      }
      const position = merged.order.indexOf(projectId);
      rows.push({ projectId, position: position < 0 ? merged.order.length : position, ...clock });
    }
    return { rows, waiting };
  }

  private fields(id: string, createdAt: string, side: CollectionSide): CollectionFields {
    return { id, name: side.name, nameUpdatedAt: side.nameUpdatedAt, createdAt };
  }

  /** Saves the merged collection on this device and the bookkeeping. False if it was edited here meanwhile. */
  private async saveLocal(merged: CollectionSide, local: CollectionRecord | null, base: { id: string; createdAt: string }, state: CloudSyncRecord, version: number, waiting: boolean): Promise<boolean> {
    const now = this.o.now();
    let stamp = local?.updatedAt ?? null;
    const same =
      local !== null &&
      local.name === merged.name &&
      local.nameUpdatedAt === merged.nameUpdatedAt &&
      local.projectIds.join() === merged.order.join() &&
      Object.keys(merged.members).every((id) => sameClock(merged.members[id], local.members?.[id])) &&
      local.ownerId === this.o.userId;
    if (!same) {
      const at = now.toISOString();
      const record = toRecord(merged, base, this.o.userId, local && at <= local.updatedAt ? afterTime(local.updatedAt) : at);
      if (!(await putCollectionIfUnchanged(record, local?.updatedAt ?? null))) return false;
      stamp = record.updatedAt;
      this.changed = true;
    }
    // `waiting` keeps it marked as changed so the memberships still to upload are retried next time.
    await putCloudSync(ok(state, now, { remoteVersion: version, localStamp: waiting ? '' : stamp, deleted: false, deletedAt: null }));
    return true;
  }

  /** Merges this device's collection with the cloud's and writes the result to both. */
  private async mergeAndPush(local: CollectionRecord, state: CloudSyncRecord, remote: RemoteCollection | null): Promise<'pushed' | 'pulled' | 'same'> {
    const { remote: cloud, userId } = this.o;
    const mine = localSide(local);
    if (!remote) {
      const inserted = await cloud.insertCollection(userId, this.fields(local.id, local.createdAt, mine));
      if (inserted === 'exists') return this.mergeAndPush(local, state, await this.mustGet(local.id));
      const { rows, waiting } = this.memberRows(mine, null);
      if (rows.length) await cloud.upsertMembers(userId, local.id, rows);
      await this.saveLocal(mine, local, local, state, inserted.version, waiting);
      return 'pushed';
    }
    let current = remote;
    for (let attempt = 0; ; attempt++) {
      const theirs = remoteSide(current);
      const merged = mergeCollection(mine, theirs);
      const { rows, waiting } = this.memberRows(merged, theirs);
      const nameDiffers = merged.name !== current.name || merged.nameUpdatedAt !== current.nameUpdatedAt;
      let version = current.version;
      if (rows.length || nameDiffers || current.deletedAt) {
        // Members first, then the version bump, so other devices never see the new version without its members.
        if (rows.length) await cloud.upsertMembers(userId, local.id, rows);
        const updated = await cloud.updateCollection(this.fields(local.id, current.createdAt, merged), current.version);
        if (!updated) {
          // Changed on another device in between: merge again with the newer cloud copy.
          if (attempt >= 2) throw new SyncError('A collection keeps changing on another device. Trying again soon.');
          current = await this.mustGet(local.id);
          continue;
        }
        version = updated.version;
      }
      const wrote = await this.saveLocal(merged, local, { id: local.id, createdAt: local.createdAt }, state, version, waiting);
      if (!wrote) return 'same'; // Edited here meanwhile; the next run merges that edit too.
      return version !== current.version ? 'pushed' : 'pulled';
    }
  }

  private async mustGet(id: string): Promise<RemoteCollection> {
    const r = await this.o.remote.getCollection(id);
    if (!r) throw new SyncError('A collection disappeared from the cloud while syncing. Trying again soon.');
    return r;
  }

  private async pullNew(r: RemoteCollection, state: CloudSyncRecord): Promise<void> {
    const side = remoteSide(r);
    const now = this.o.now();
    const record = toRecord(side, r, this.o.userId, now.toISOString());
    if (!(await putCollectionIfUnchanged(record, null))) return;
    this.changed = true;
    this.summary.pulled++;
    await putCloudSync(ok(state, now, { remoteVersion: r.version, localStamp: record.updatedAt, deleted: false, deletedAt: null }));
  }

  /** A collection deleted on this device: delete the cloud copy, unless it changed elsewhere after the deletion. */
  private async pushDeletion(state: CloudSyncRecord, r: RemoteCollectionMeta | undefined): Promise<void> {
    const id = state.key.slice('collection:'.length);
    const deletedAt = state.deletedAt ?? this.o.now().toISOString();
    if (!r || r.deletedAt) return deleteCloudSync(state.key);
    if (r.version === state.remoteVersion && (await this.o.remote.softDeleteCollection(id, r.version, deletedAt))) {
      this.summary.deletedInCloud++;
      return deleteCloudSync(state.key);
    }
    const full = await this.mustGet(id);
    if (!full.deletedAt && lastChange(remoteSide(full)) > deletedAt) {
      this.summary.notices.push('A collection you deleted had newer changes from another device, so it was kept.');
      return this.pullNew(full, { ...state, deleted: false, deletedAt: null });
    }
    if (full.deletedAt || (await this.o.remote.softDeleteCollection(id, full.version, deletedAt))) {
      this.summary.deletedInCloud++;
      return deleteCloudSync(state.key);
    }
    throw new SyncError('A collection changed on another device while deleting it. Trying again soon.');
  }

  /** The cloud copy was deleted on another device. */
  private async applyRemoteDeletion(local: CollectionRecord, state: CloudSyncRecord | undefined, r: RemoteCollectionMeta): Promise<void> {
    const dirty = !state || local.updatedAt !== state.localStamp;
    if (dirty && r.deletedAt && local.updatedAt > r.deletedAt) {
      // Changed here after it was deleted elsewhere: keep it and back it up again.
      this.summary.notices.push('A collection deleted on another device had newer changes here, so it was kept.');
      await this.mergeAndPush(local, state ?? newCloudState(collectionSyncKey(local.id), this.o.userId), await this.mustGet(local.id));
      this.summary.pushed++;
      return;
    }
    if (await deleteCollectionIfUnchanged(local.id, local.updatedAt)) {
      this.changed = true;
      this.summary.deletedLocally++;
    }
  }

  async run(record: (key: string, err: unknown) => Promise<void>): Promise<void> {
    const { remote, userId } = this.o;
    const remoteList = await remote.listCollections();
    const remoteById = new Map(remoteList.map((r) => [r.id, r]));
    const locals = new Map<string, CollectionRecord>();
    const others = new Set<string>();
    for (const c of await listCollections()) {
      if (c.ownerId === userId) locals.set(c.id, c);
      else if (!c.ownerId && UUID.test(c.id)) {
        // Made before signing in: claim it for this account (without counting as an edit).
        const claimed = { ...c, ownerId: userId };
        if (await putCollectionIfUnchanged(claimed, c.updatedAt)) locals.set(c.id, claimed);
      } else others.add(c.id); // Another account's collection on this phone, or an old id the cloud can't store.
    }
    const states = new Map((await listCloudSync()).filter((s) => s.ownerId === userId && s.key.startsWith('collection:')).map((s) => [s.key.slice(11), s]));
    const ids = new Set([...locals.keys(), ...states.keys(), ...remoteById.keys()]);
    const due = (s: CloudSyncRecord | undefined) => this.o.force || !s?.nextRetryAt || s.nextRetryAt <= this.o.now().toISOString();

    for (const id of ids) {
      if (this.o.signal?.aborted) break;
      if (others.has(id)) continue;
      const state = states.get(id);
      if (!due(state)) continue;
      const local = locals.get(id) ?? null;
      const r = remoteById.get(id);
      const key = collectionSyncKey(id);
      try {
        if (!local) {
          if (state?.deleted) await this.pushDeletion(state, r);
          else if (r && !r.deletedAt) await this.pullNew(await this.mustGet(id), state ?? newCloudState(key, userId));
          else if (state) await deleteCloudSync(key);
          continue;
        }
        if (r?.deletedAt) {
          await this.applyRemoteDeletion(local, state, r);
          continue;
        }
        const dirty = !state || local.updatedAt !== state.localStamp;
        const remoteChanged = !r || !state || r.version !== state.remoteVersion;
        if (!dirty && !remoteChanged) {
          if (state?.error) await putCloudSync(ok(state, this.o.now()));
          continue;
        }
        const result = await this.mergeAndPush(local, state ?? newCloudState(key, userId), r ? await this.mustGet(id) : null);
        if (result === 'pushed') this.summary.pushed++;
        else if (result === 'pulled' && remoteChanged) this.summary.pulled++;
      } catch (err) {
        await record(key, err);
      }
    }
    if (this.changed) notifyCollections();
  }
}

// ---------- export history ----------

async function syncExports(o: LibraryOptions): Promise<{ pushed: number; pulled: number }> {
  const local = await listAllExports();
  const toPush = local.filter((e) => !e.synced && UUID.test(e.id) && o.localProjectIds.has(e.projectId) && o.cloudProjectIds.has(e.projectId));
  if (toPush.length) {
    await o.remote.insertExports(o.userId, toPush);
    await putSyncedExports(toPush);
  }
  const have = new Set(local.map((e) => e.id));
  const incoming = (await o.remote.listExports()).filter((e) => !have.has(e.id) && o.localProjectIds.has(e.projectId));
  const pulled = await putSyncedExports(incoming);
  return { pushed: toPush.length, pulled };
}

// ---------- Academy progress ----------

async function syncAcademy(o: LibraryOptions): Promise<void> {
  const reset = pendingProgressReset();
  if (reset) {
    await o.remote.resetAcademyProgress(reset);
    clearProgressReset(reset);
  }
  const local = getProgressForSync();
  const remoteRows = await o.remote.listAcademyProgress();
  const remote: Record<string, ProgressEntry> = {};
  for (const r of remoteRows) remote[r.tutorialId] = { step: r.step, completed: r.completed, updatedAt: r.updatedAt };
  const merged = mergeProgress(local, remote);
  const toPush: RemoteTutorialProgress[] = [];
  for (const [tutorialId, m] of Object.entries(merged)) {
    const r = remote[tutorialId];
    if (!TUTORIAL_ID.test(tutorialId) || m.step > 1000) continue; // Not a tutorial id the cloud accepts.
    if (!r || r.step !== m.step || r.completed !== m.completed) toPush.push({ tutorialId, step: m.step, completed: m.completed, updatedAt: m.updatedAt });
  }
  if (toPush.length) await o.remote.upsertAcademyProgress(o.userId, toPush);
  applySyncedProgress(merged);
}

// ---------- one pass ----------

/** Syncs collections, export history and Academy progress. Failures are recorded per item and retried with back-off. */
export async function runLibrarySync(o: LibraryOptions): Promise<LibrarySummary> {
  const summary: LibrarySummary = { pushed: 0, pulled: 0, deletedLocally: 0, deletedInCloud: 0, errors: 0, nextRetryAt: null, notices: [] };
  const record = async (key: string, err: unknown) => {
    summary.errors++;
    try {
      const state = (await getCloudSync(key)) ?? newCloudState(key, o.userId);
      const failures = state.failures + 1;
      const next = retryAt(o.now(), failures, err);
      await putCloudSync({ ...state, failures, nextRetryAt: next, error: friendlySyncError(err) });
      if (!summary.nextRetryAt || next < summary.nextRetryAt) summary.nextRetryAt = next;
    } catch {
      // Couldn't even save the error: the next run tries again anyway.
    }
  };
  const phase = async (key: string, work: () => Promise<void>) => {
    if (o.signal?.aborted) return;
    const state = await getCloudSync(key);
    if (!o.force && state?.nextRetryAt && state.nextRetryAt > o.now().toISOString()) return;
    try {
      await work();
      await putCloudSync(ok(state ?? newCloudState(key, o.userId), o.now(), { ownerId: o.userId }));
    } catch (err) {
      await record(key, err);
    }
  };

  // A failure listing collections (e.g. tables not deployed yet) backs off as a whole; single collections back off on their own.
  await phase(COLLECTIONS_KEY, () => new CollectionSync(o, summary).run(record));
  await phase(EXPORTS_KEY, async () => {
    const r = await syncExports(o);
    summary.pushed += r.pushed;
    summary.pulled += r.pulled;
  });
  await phase(ACADEMY_KEY, () => syncAcademy(o));
  return summary;
}
