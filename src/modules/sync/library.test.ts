import { beforeEach, describe, expect, it } from 'vitest';
import { getProgressForSync, reloadAcademyForTests, resetProgress, startTutorial, skipStep } from '../academy/store';
import { addToCollection, createCollection, deleteCollection, getCollection, removeFromCollection, renameCollection } from '../core/product';
import { createProject } from '../core/projects';
import { collectionSyncKey, getCloudSync, listAllExports, listCollections, putExport, resetDatabaseForTests, type ExportRecord } from '../core/storage';
import { recordExport } from '../export/history';
import { runSync, type ProjectRow, type RemoteProject, type SyncRemote } from './engine';
import {
  COLLECTIONS_KEY,
  runLibrarySync,
  type CollectionFields,
  type LibraryRemote,
  type RemoteCollection,
  type RemoteMember,
  type RemoteTutorialProgress,
} from './library';
import { later } from './merge';

const USER = '11111111-1111-4111-8111-111111111111';
const OLD = '2000-01-01T00:00:00.000Z';
const FUTURE = '2100-01-01T00:00:00.000Z';

interface CloudCollection extends Omit<RemoteCollection, 'members'> {
  members: Map<string, RemoteMember>;
}

/** In-memory stand-in for the Supabase tables, with the same rules as the database triggers. */
class FakeLibrary implements LibraryRemote {
  collections = new Map<string, CloudCollection>();
  exports = new Map<string, ExportRecord & { ownerId: string }>();
  academy = new Map<string, RemoteTutorialProgress>();
  offline = false;
  calls: string[] = [];
  /** Runs once just before the next updateCollection (simulates another device writing in between). */
  beforeUpdate: (() => void) | null = null;
  private clock = 0;

  stamp() {
    this.clock++;
    return new Date(Date.UTC(2026, 11, 1, 0, 0, this.clock)).toISOString();
  }
  private check(name: string) {
    if (this.offline) throw new TypeError('Failed to fetch');
    this.calls.push(name);
  }
  private meta(c: CloudCollection) {
    return { id: c.id, version: c.version, updatedAt: c.updatedAt, deletedAt: c.deletedAt };
  }
  async listCollections() {
    this.check('listCollections');
    return [...this.collections.values()].map((c) => this.meta(c));
  }
  async getCollection(id: string) {
    this.check('getCollection');
    const c = this.collections.get(id);
    return c ? { ...structuredClone({ ...c, members: [] }), members: [...c.members.values()].map((m) => ({ ...m })) } : null;
  }
  async insertCollection(_owner: string, c: CollectionFields) {
    this.check('insertCollection');
    if (this.collections.has(c.id)) return 'exists' as const;
    const row: CloudCollection = { ...c, version: 1, updatedAt: this.stamp(), deletedAt: null, members: new Map() };
    this.collections.set(c.id, row);
    return this.meta(row);
  }
  async updateCollection(c: CollectionFields, expectedVersion: number) {
    this.check('updateCollection');
    const run = this.beforeUpdate;
    this.beforeUpdate = null;
    run?.();
    const row = this.collections.get(c.id);
    if (!row || row.version !== expectedVersion) return null;
    const newer = c.nameUpdatedAt >= row.nameUpdatedAt;
    Object.assign(row, { name: newer ? c.name : row.name, nameUpdatedAt: newer ? c.nameUpdatedAt : row.nameUpdatedAt, version: row.version + 1, updatedAt: this.stamp(), deletedAt: null });
    return this.meta(row);
  }
  async softDeleteCollection(id: string, expectedVersion: number, deletedAt: string) {
    this.check('softDeleteCollection');
    const row = this.collections.get(id);
    if (!row || row.version !== expectedVersion) return false;
    Object.assign(row, { deletedAt, version: row.version + 1, updatedAt: this.stamp() });
    return true;
  }
  async upsertMembers(_owner: string, collectionId: string, members: RemoteMember[]) {
    this.check('upsertMembers');
    const row = this.collections.get(collectionId)!;
    for (const m of members) {
      const old = row.members.get(m.projectId);
      row.members.set(m.projectId, { ...m, addedAt: later(old?.addedAt ?? null, m.addedAt), removedAt: later(old?.removedAt ?? null, m.removedAt) });
    }
  }
  async listExports() {
    this.check('listExports');
    return [...this.exports.values()].map(({ ownerId: _o, ...e }) => ({ ...e, synced: true }));
  }
  async insertExports(ownerId: string, records: ExportRecord[]) {
    this.check('insertExports');
    for (const r of records) if (!this.exports.has(r.id)) this.exports.set(r.id, { ...structuredClone(r), ownerId });
  }
  async listAcademyProgress() {
    this.check('listAcademyProgress');
    return [...this.academy.values()].map((r) => ({ ...r }));
  }
  async upsertAcademyProgress(_owner: string, rows: RemoteTutorialProgress[]) {
    this.check('upsertAcademyProgress');
    for (const r of rows) {
      const old = this.academy.get(r.tutorialId);
      this.academy.set(r.tutorialId, { tutorialId: r.tutorialId, step: Math.max(old?.step ?? 0, r.step), completed: !!old?.completed || r.completed, updatedAt: this.stamp() });
    }
  }
  async resetAcademyProgress(before: string) {
    this.check('resetAcademyProgress');
    for (const [id, r] of this.academy) if (r.updatedAt <= before) this.academy.delete(id);
  }

  /** Simulates a change made on another phone. */
  editFromOtherDevice(id: string, change: (c: CloudCollection) => void) {
    const row = this.collections.get(id)!;
    change(row);
    row.version++;
    row.updatedAt = this.stamp();
  }
}

let lib: FakeLibrary;
let cloudProjects: Set<string>;
let localProjects: Set<string>;
const syncLib = (force = false) =>
  runLibrarySync({ remote: lib, userId: USER, force, now: () => new Date(), cloudProjectIds: cloudProjects, localProjectIds: localProjects });

async function project(name: string, inCloud = true): Promise<string> {
  const p = await createProject('shirt', name);
  localProjects.add(p.id);
  if (inCloud) cloudProjects.add(p.id);
  return p.id;
}

beforeEach(async () => {
  await resetDatabaseForTests();
  localStorage.clear();
  reloadAcademyForTests();
  lib = new FakeLibrary();
  cloudProjects = new Set();
  localProjects = new Set();
});

describe('collection sync', () => {
  it('backs up a new collection with its members, then does nothing while unchanged', async () => {
    const a = await project('A');
    const c = await createCollection('Summer', [a]);
    const s = await syncLib();
    expect(s.pushed).toBe(1);
    const row = lib.collections.get(c.id)!;
    expect(row.name).toBe('Summer');
    expect([...row.members.keys()]).toEqual([a]);
    expect((await getCollection(c.id))?.ownerId).toBe(USER);
    lib.calls = [];
    const again = await syncLib();
    expect(again).toMatchObject({ pushed: 0, pulled: 0, errors: 0 });
    expect(lib.calls.filter((x) => x !== 'listCollections' && x !== 'listExports' && x !== 'listAcademyProgress')).toEqual([]);
  });

  it('merges a rename here with a project added on another device', async () => {
    const a = await project('A');
    const b = await project('B');
    const c = await createCollection('Drop', [a]);
    await syncLib();
    await renameCollection(c.id, 'Drop 2');
    lib.editFromOtherDevice(c.id, (row) => row.members.set(b, { projectId: b, position: 1, addedAt: lib.stamp(), removedAt: null }));
    await syncLib();
    const local = await getCollection(c.id);
    expect(local?.name).toBe('Drop 2');
    expect(local?.projectIds).toEqual([a, b]);
    expect(lib.collections.get(c.id)?.name).toBe('Drop 2');
  });

  it('lets the newer rename win and never applies an older one', async () => {
    const c = await createCollection('Mine');
    await syncLib();
    lib.editFromOtherDevice(c.id, (row) => Object.assign(row, { name: 'Ancient', nameUpdatedAt: OLD }));
    await syncLib();
    expect((await getCollection(c.id))?.name).toBe('Mine');
    expect(lib.collections.get(c.id)?.name).toBe('Mine');
    lib.editFromOtherDevice(c.id, (row) => Object.assign(row, { name: 'Newest', nameUpdatedAt: FUTURE }));
    expect((await syncLib()).pulled).toBe(1);
    expect((await getCollection(c.id))?.name).toBe('Newest');
  });

  it('keeps removals as tombstones so an older add elsewhere does not bring a project back', async () => {
    const a = await project('A');
    const c = await createCollection('Set', [a]);
    await syncLib();
    await removeFromCollection(c.id, a);
    await syncLib();
    expect(lib.collections.get(c.id)?.members.get(a)?.removedAt).not.toBeNull();
    // Another device that still had an older add pushes it: the removal stays.
    lib.editFromOtherDevice(c.id, (row) => row.members.set(a, { ...row.members.get(a)!, addedAt: OLD }));
    await syncLib();
    expect((await getCollection(c.id))?.projectIds).toEqual([]);
    // A newer removal from another device takes the project out here too.
    await addToCollection(c.id, a);
    await syncLib();
    lib.editFromOtherDevice(c.id, (row) => row.members.set(a, { ...row.members.get(a)!, removedAt: FUTURE }));
    await syncLib();
    expect((await getCollection(c.id))?.projectIds).toEqual([]);
  });

  it('merges again when another device writes between reading and updating (conditional update)', async () => {
    const a = await project('A');
    const b = await project('B');
    const c = await createCollection('Race', [a]);
    await syncLib();
    await addToCollection(c.id, b);
    lib.beforeUpdate = () => lib.editFromOtherDevice(c.id, (row) => Object.assign(row, { name: 'Renamed there', nameUpdatedAt: FUTURE }));
    await syncLib();
    expect(lib.collections.get(c.id)?.name).toBe('Renamed there');
    expect((await getCollection(c.id))?.name).toBe('Renamed there');
    expect((await getCollection(c.id))?.projectIds).toEqual([a, b]);
    expect([...lib.collections.get(c.id)!.members.keys()].sort()).toEqual([a, b].sort());
  });

  it('pulls collections made on another device', async () => {
    const a = await project('A');
    const id = crypto.randomUUID();
    lib.collections.set(id, {
      id,
      name: 'From tablet',
      nameUpdatedAt: OLD,
      createdAt: OLD,
      version: 3,
      updatedAt: OLD,
      deletedAt: null,
      members: new Map([[a, { projectId: a, position: 0, addedAt: OLD, removedAt: null }]]),
    });
    expect((await syncLib()).pulled).toBe(1);
    expect((await getCollection(id))?.projectIds).toEqual([a]);
    expect((await getCloudSync(collectionSyncKey(id)))?.remoteVersion).toBe(3);
  });

  it('carries deletions both ways, but keeps a collection changed after it was deleted elsewhere', async () => {
    const c1 = await createCollection('Delete here');
    const c2 = await createCollection('Delete there');
    const c3 = await createCollection('Changed there later');
    await syncLib();
    await deleteCollection(c1.id);
    lib.editFromOtherDevice(c2.id, (row) => (row.deletedAt = new Date().toISOString()));
    await deleteCollection(c3.id);
    lib.editFromOtherDevice(c3.id, (row) => Object.assign(row, { name: 'Still wanted', nameUpdatedAt: FUTURE }));
    const s = await syncLib();
    expect(lib.collections.get(c1.id)?.deletedAt).not.toBeNull();
    expect(await getCollection(c2.id)).toBeNull();
    expect((await getCollection(c3.id))?.name).toBe('Still wanted');
    expect(s.notices.join()).toMatch(/newer changes/);
    expect(await getCloudSync(collectionSyncKey(c1.id))).toBeNull();
  });

  it('waits to sync a membership until its design is in the cloud', async () => {
    const a = await project('A', false);
    const c = await createCollection('Later', [a]);
    await syncLib();
    expect(lib.collections.get(c.id)?.members.size).toBe(0);
    cloudProjects.add(a);
    await syncLib();
    expect([...lib.collections.get(c.id)!.members.keys()]).toEqual([a]);
  });

  it('backs off after a failure and retries when forced', async () => {
    await createCollection('Offline');
    lib.offline = true;
    const s = await syncLib();
    expect(s.errors).toBeGreaterThan(0);
    expect(s.nextRetryAt).not.toBeNull();
    expect((await getCloudSync(COLLECTIONS_KEY))?.error).toMatch(/reach the cloud/);
    lib.offline = false;
    lib.calls = [];
    await syncLib();
    expect(lib.calls).not.toContain('listCollections'); // still waiting
    await syncLib(true);
    expect(lib.collections.size).toBe(1);
    expect((await getCloudSync(COLLECTIONS_KEY))?.error).toBeNull();
  });
});

describe('export history sync', () => {
  it('backs up export metadata only and pulls other devices’ records for designs on this phone', async () => {
    const a = await project('A');
    const local = await recordExport({ projectId: a, exportType: 'clothing', format: 'png', fileName: 'a.png', width: 585, height: 559, size: 900, validation: null });
    await syncLib();
    const stored = lib.exports.get(local.id)!;
    expect(Object.keys(stored).sort()).toEqual(['createdAt', 'exportType', 'fileName', 'format', 'height', 'id', 'ownerId', 'projectId', 'size', 'validation', 'width']);
    const remote = { ...local, id: crypto.randomUUID(), fileName: 'other.png', ownerId: USER };
    const unknown = { ...local, id: crypto.randomUUID(), projectId: crypto.randomUUID(), ownerId: USER };
    lib.exports.set(remote.id, remote);
    lib.exports.set(unknown.id, unknown);
    lib.calls = [];
    expect((await syncLib()).pulled).toBe(1);
    expect(lib.calls).not.toContain('insertExports'); // nothing new to back up
    const all = await listAllExports();
    expect(all.map((e) => e.fileName).sort()).toEqual(['a.png', 'other.png']);
    expect(all.every((e) => e.synced)).toBe(true);
  });

  it('keeps exports of designs not in the cloud yet until they are', async () => {
    const a = await project('A', false);
    const rec: ExportRecord = { id: crypto.randomUUID(), projectId: a, exportType: 'backup', format: 'json', fileName: 'a.json', width: null, height: null, size: 10, validation: null, createdAt: OLD };
    await putExport(rec);
    await syncLib();
    expect(lib.exports.size).toBe(0);
    cloudProjects.add(a);
    await syncLib();
    expect(lib.exports.has(rec.id)).toBe(true);
  });
});

describe('Academy progress sync', () => {
  it('merges to the furthest step and keeps completion from either side', async () => {
    startTutorial('first-shirt');
    skipStep();
    lib.academy.set('first-shirt', { tutorialId: 'first-shirt', step: 0, completed: true, updatedAt: OLD });
    lib.academy.set('first-pants', { tutorialId: 'first-pants', step: 2, completed: false, updatedAt: OLD });
    await syncLib();
    const p = getProgressForSync();
    expect(p['first-shirt']).toMatchObject({ step: 1, completed: true });
    expect(p['first-pants']).toMatchObject({ step: 2, completed: false });
    expect(lib.academy.get('first-shirt')).toMatchObject({ step: 1, completed: true });
  });

  it('clears the cloud copy after "reset progress" on this device', async () => {
    startTutorial('first-shirt');
    skipStep();
    await syncLib();
    expect(lib.academy.size).toBe(1);
    resetProgress(new Date(FUTURE));
    await syncLib();
    expect(lib.academy.size).toBe(0);
    expect(getProgressForSync()).toEqual({});
  });
});

describe('runSync with library sync', () => {
  /** A minimal project cloud: enough for runSync to back up projects before the library. */
  class ProjectsOnly implements SyncRemote {
    rows = new Map<string, RemoteProject>();
    constructor(readonly library: LibraryRemote) {}
    async listProjects() {
      return [...this.rows.values()].map(({ document: _d, ...m }) => m);
    }
    async getProject(id: string) {
      return this.rows.get(id) ?? null;
    }
    async insertProject(row: ProjectRow) {
      const r = { id: row.id, version: 1, updatedAt: OLD, deletedAt: null, document: row.document };
      this.rows.set(row.id, r);
      return { id: r.id, version: 1, updatedAt: OLD, deletedAt: null };
    }
    async updateProject() {
      return null;
    }
    async softDeleteProject() {
      return false;
    }
    async listAssets() {
      return [];
    }
    async uploadAsset() {}
    async downloadAsset(): Promise<Blob> {
      throw new Error('none');
    }
  }

  it('backs up a design and then its collection membership and export history in the same run', async () => {
    const p = await createProject('pants', 'Jeans');
    const c = await createCollection('Denim', [p.id]);
    await recordExport({ projectId: p.id, exportType: 'clothing', format: 'png', fileName: 'j.png', width: 585, height: 559, size: 1, validation: null });
    const remote = new ProjectsOnly(lib);
    const summary = await runSync({ remote, userId: USER });
    expect(remote.rows.has(p.id)).toBe(true);
    expect([...lib.collections.get(c.id)!.members.keys()]).toEqual([p.id]);
    expect(lib.exports.size).toBe(1);
    expect(summary.pushed).toBe(3); // project + collection + export
    expect((await listCollections())[0]?.ownerId).toBe(USER);
  });
});
