import { beforeEach, describe, expect, it } from 'vitest';
import { createAccessoryProject, createBodyProject, createProject, deleteProject, getProject, saveProject, updateProject } from '../core/projects';
import { getAsset, getSyncState, listProjects, listVersions, putAsset, resetDatabaseForTests } from '../core/storage';
import { createAccessoryDocument, createBodyDocument, type ProjectDocument } from '../core/schema';
import { emptyBody } from '../core/body';
import { rowFields } from './supabaseRemote';
import {
  MAX_DOCUMENT_CHARS,
  resolveConflict,
  runSync,
  type ProjectRow,
  type RemoteAssetMeta,
  type RemoteProject,
  type RemoteProjectMeta,
  type SyncRemote,
} from './engine';

const USER = '11111111-1111-4111-8111-111111111111';

/** In-memory stand-in for Supabase with the same conditional-update rules as the real tables. */
class FakeCloud implements SyncRemote {
  rows = new Map<string, RemoteProject>();
  files = new Map<string, { meta: RemoteAssetMeta; blob: Blob }>();
  clock = 0;
  offline = false;
  failUploadsAfter = Infinity;
  failUpdatesFor = new Set<string>();
  uploads = 0;
  /** Every row the engine sent (insert or update), newest last. */
  sent: ProjectRow[] = [];

  private stamp() {
    this.clock++;
    return new Date(Date.UTC(2026, 10, 30, 0, 0, this.clock)).toISOString();
  }
  private check() {
    if (this.offline) throw new TypeError('Failed to fetch');
  }
  private meta(r: RemoteProject): RemoteProjectMeta {
    return { id: r.id, version: r.version, updatedAt: r.updatedAt, deletedAt: r.deletedAt };
  }
  async listProjects() {
    this.check();
    return [...this.rows.values()].map((r) => this.meta(r));
  }
  async getProject(id: string) {
    this.check();
    const r = this.rows.get(id);
    return r ? structuredClone(r) : null;
  }
  async insertProject(row: ProjectRow) {
    this.check();
    this.sent.push(structuredClone(row));
    if (this.rows.has(row.id)) return 'exists' as const;
    const r: RemoteProject = { id: row.id, version: 1, updatedAt: this.stamp(), deletedAt: null, document: structuredClone(row.document) };
    this.rows.set(row.id, r);
    return this.meta(r);
  }
  async updateProject(row: ProjectRow, expectedVersion: number) {
    this.check();
    if (this.failUpdatesFor.has(row.id)) throw new TypeError('Failed to fetch');
    this.sent.push(structuredClone(row));
    const r = this.rows.get(row.id);
    if (!r || r.version !== expectedVersion) return null;
    const next: RemoteProject = { ...r, version: r.version + 1, updatedAt: this.stamp(), deletedAt: null, document: structuredClone(row.document) };
    this.rows.set(row.id, next);
    return this.meta(next);
  }
  async softDeleteProject(id: string, expectedVersion: number) {
    this.check();
    const r = this.rows.get(id);
    if (!r || r.version !== expectedVersion) return false;
    this.rows.set(id, { ...r, version: r.version + 1, deletedAt: this.stamp() });
    return true;
  }
  async listAssets(projectId: string) {
    this.check();
    return [...this.files.values()].filter((f) => f.meta.projectId === projectId).map((f) => f.meta);
  }
  async uploadAsset(_owner: string, meta: RemoteAssetMeta, blob: Blob) {
    this.check();
    if (this.uploads >= this.failUploadsAfter) throw new TypeError('Failed to fetch');
    this.uploads++;
    this.files.set(meta.id, { meta, blob });
  }
  async downloadAsset(_owner: string, meta: RemoteAssetMeta) {
    this.check();
    const f = this.files.get(meta.id);
    if (!f) throw new Error('not found');
    return f.blob;
  }
  /** Simulates an edit made on another phone. */
  editFromOtherDevice(id: string, change: (d: ProjectDocument) => ProjectDocument) {
    const r = this.rows.get(id)!;
    const doc = change(structuredClone(r.document as ProjectDocument));
    this.rows.set(id, { ...r, version: r.version + 1, updatedAt: this.stamp(), document: doc });
  }
}

let cloud: FakeCloud;
const sync = (force = false) => runSync({ remote: cloud, userId: USER, force });

async function addPicture(projectId: string): Promise<string> {
  const id = crypto.randomUUID();
  await putAsset({
    id,
    projectId,
    ownerId: null,
    blob: new Blob(['png-bytes']),
    format: 'png',
    width: 4,
    height: 4,
    size: 9,
    assetType: 'product',
    createdAt: new Date().toISOString(),
  });
  await updateProject(projectId, (d) => ({ ...d, product: { ...d.product, pictureAssetIds: [...d.product.pictureAssetIds, id] } }));
  return id;
}

beforeEach(async () => {
  await resetDatabaseForTests();
  cloud = new FakeCloud();
});

describe('cloud sync engine', () => {
  it('claims a local-only project for the account and backs it up with its pictures', async () => {
    const doc = await createProject('shirt', 'Flame Shirt');
    const pic = await addPicture(doc.id);
    const summary = await sync();
    expect(summary.pushed).toBe(1);
    expect(cloud.rows.get(doc.id)?.version).toBe(1);
    expect(cloud.files.has(pic)).toBe(true);
    const local = await getProject(doc.id);
    expect(local?.ownerId).toBe(USER);
    expect(local?.sync.cloud).toBe('synced');
    expect((await getSyncState(doc.id))?.uploadedAssetIds).toContain(pic);
  });

  it('pushes later edits as a conditional update and does nothing when unchanged', async () => {
    const doc = await createProject('tshirt', 'Tee');
    await sync();
    await updateProject(doc.id, (d) => ({ ...d, name: 'Tee v2' }));
    expect((await sync()).pushed).toBe(1);
    expect(cloud.rows.get(doc.id)?.version).toBe(2);
    expect((cloud.rows.get(doc.id)?.document as ProjectDocument).name).toBe('Tee v2');
    const quiet = await sync();
    expect(quiet.pushed + quiet.pulled).toBe(0);
  });

  it('pulls changes made on another device when this one has none', async () => {
    const doc = await createProject('pants', 'Jeans');
    await sync();
    cloud.editFromOtherDevice(doc.id, (d) => ({ ...d, name: 'Jeans (edited on tablet)' }));
    expect((await sync()).pulled).toBe(1);
    expect((await getProject(doc.id))?.name).toBe('Jeans (edited on tablet)');
  });

  it('restores every design on a new phone, including pictures', async () => {
    const doc = await createProject('shirt', 'Backed up');
    const pic = await addPicture(doc.id);
    await sync();
    await resetDatabaseForTests(); // "new phone": nothing local
    const summary = await sync();
    expect(summary.pulled).toBe(1);
    expect((await getProject(doc.id))?.name).toBe('Backed up');
    expect(await getAsset(pic)).not.toBeNull();
  });

  describe('project type columns', () => {
    it('sends project_type and clothing_type for a clothing project', async () => {
      const doc = await createProject('pants', 'Jeans');
      await sync();
      const row = cloud.sent.at(-1)!;
      expect(row.projectType).toBe('classic-clothing');
      expect(row.clothingType).toBe('pants');
      expect(rowFields(row)).toMatchObject({ project_type: 'classic-clothing', clothing_type: 'pants' });
      expect(row.id).toBe(doc.id);
    });

    it('sends project_type accessory and no clothing type for an accessory (the local placeholder stays local)', async () => {
      const doc = await createAccessoryProject('Top hat');
      expect(doc.clothingType).toBe('tshirt'); // local placeholder, see ProjectRow.clothingType
      await sync();
      await updateProject(doc.id, (d) => ({ ...d, name: 'Top hat v2' }));
      await sync();
      expect(cloud.sent).toHaveLength(2);
      for (const row of cloud.sent) {
        expect(row.projectType).toBe('accessory');
        expect(row.clothingType).toBeNull();
        expect(rowFields(row)).toMatchObject({ project_type: 'accessory', clothing_type: null });
      }
    });

    it('pulls an accessory row onto a new phone as an accessory project', async () => {
      const doc = createAccessoryDocument('Cloud wings', 'BodyBackAttachment');
      cloud.rows.set(doc.id, { id: doc.id, version: 1, updatedAt: new Date().toISOString(), deletedAt: null, document: { ...doc, ownerId: USER } });
      expect((await sync()).pulled).toBe(1);
      const local = await getProject(doc.id);
      expect(local?.projectType).toBe('accessory');
      expect(local?.accessory?.attachment).toBe('BodyBackAttachment');
      expect(local?.clothingType).toBe('tshirt');
    });

    it('sends project_type body and no clothing type for a game character, also after edits', async () => {
      const doc = await createBodyProject('Big Tank', { ...emptyBody(), skin: '#8d5524' });
      await sync();
      await updateProject(doc.id, (d) => ({ ...d, body: d.body && { ...d.body, addons: ['tail'] } }));
      await sync();
      expect(cloud.sent).toHaveLength(2);
      for (const row of cloud.sent) {
        expect(row.projectType).toBe('body');
        expect(row.clothingType).toBeNull();
        expect(rowFields(row)).toMatchObject({ project_type: 'body', clothing_type: null });
      }
      expect(cloud.sent.at(-1)!.document.body).toMatchObject({ skin: '#8d5524', addons: ['tail'] });
      expect((await getSyncState(doc.id))?.remoteVersion).toBe(2);
    });

    it('pulls a game character row onto a new phone as a body project', async () => {
      const doc = createBodyDocument('Cloud hero', { ...emptyBody(), symmetry: false, addons: ['horns'] });
      cloud.rows.set(doc.id, { id: doc.id, version: 1, updatedAt: new Date().toISOString(), deletedAt: null, document: { ...doc, ownerId: USER } });
      expect((await sync()).pulled).toBe(1);
      const local = await getProject(doc.id);
      expect(local?.projectType).toBe('body');
      expect(local?.body).toMatchObject({ symmetry: false, addons: ['horns'] });
      expect(local?.accessory).toBeNull();
      expect((await listProjects()).filter((p) => p.projectType === 'body')).toHaveLength(1);
    });

    it('still pulls a clothing row created before project_type was synced', async () => {
      const doc = await createProject('shirt', 'Old shirt');
      await sync();
      await resetDatabaseForTests();
      const legacy = structuredClone(cloud.rows.get(doc.id)!.document) as Record<string, unknown>;
      delete legacy.projectType;
      delete legacy.accessory;
      legacy.schemaVersion = 5;
      cloud.rows.set(doc.id, { ...cloud.rows.get(doc.id)!, document: legacy });
      expect((await sync()).pulled).toBe(1);
      const local = await getProject(doc.id);
      expect(local?.projectType).toBe('classic-clothing');
      expect(local?.clothingType).toBe('shirt');
    });
  });

  describe('conflicts (both sides changed)', () => {
    async function makeConflict() {
      const doc = await createProject('shirt', 'Original');
      await sync();
      cloud.editFromOtherDevice(doc.id, (d) => ({ ...d, name: 'Cloud edit' }));
      await updateProject(doc.id, (d) => ({ ...d, name: 'Phone edit' }));
      const summary = await sync();
      return { doc, summary };
    }

    it('never overwrites either side and asks the user', async () => {
      const { doc, summary } = await makeConflict();
      expect(summary.conflicts).toBe(1);
      expect(summary.conflictIds).toEqual([doc.id]);
      expect((await getProject(doc.id))?.name).toBe('Phone edit');
      expect((cloud.rows.get(doc.id)?.document as ProjectDocument).name).toBe('Cloud edit');
      expect((await getProject(doc.id))?.sync.cloud).toBe('conflict');
      // Stays put until resolved.
      expect((await sync()).conflicts).toBe(1);
      expect((cloud.rows.get(doc.id)?.document as ProjectDocument).name).toBe('Cloud edit');
    });

    it('keep mine: this phone’s version goes to the cloud', async () => {
      const { doc } = await makeConflict();
      await resolveConflict(cloud, USER, doc.id, 'mine');
      expect((cloud.rows.get(doc.id)?.document as ProjectDocument).name).toBe('Phone edit');
      expect((await getSyncState(doc.id))?.conflict).toBeNull();
      expect((await getProject(doc.id))?.sync.cloud).toBe('synced');
    });

    it('keep cloud: the phone’s version is kept in history first', async () => {
      const { doc } = await makeConflict();
      await resolveConflict(cloud, USER, doc.id, 'cloud');
      expect((await getProject(doc.id))?.name).toBe('Cloud edit');
      const history = await listVersions(doc.id);
      expect(history.some((v) => v.reason === 'before-sync' && v.document.name === 'Phone edit')).toBe(true);
    });

    it('keep both: the cloud version becomes a separate copy', async () => {
      const { doc } = await makeConflict();
      await resolveConflict(cloud, USER, doc.id, 'both');
      const names = (await listProjects()).map((p) => p.name).sort();
      expect(names).toEqual(['Cloud edit (other device)', 'Phone edit']);
      expect((cloud.rows.get(doc.id)?.document as ProjectDocument).name).toBe('Phone edit');
    });
  });

  describe('deletions', () => {
    it('deleting on the phone soft-deletes the cloud copy', async () => {
      const doc = await createProject('tshirt', 'Old tee');
      await sync();
      await deleteProject(doc.id);
      expect((await sync()).deletedInCloud).toBe(1);
      expect(cloud.rows.get(doc.id)?.deletedAt).not.toBeNull();
      expect(await getSyncState(doc.id)).toBeNull();
    });

    it('a deletion on another device removes the unchanged local copy', async () => {
      const doc = await createProject('tshirt', 'Gone');
      await sync();
      await cloud.softDeleteProject(doc.id, 1);
      expect((await sync()).deletedLocally).toBe(1);
      expect(await getProject(doc.id)).toBeNull();
    });

    it('a deletion elsewhere does not destroy unsynced edits on this phone', async () => {
      const doc = await createProject('tshirt', 'Keep me');
      await sync();
      await cloud.softDeleteProject(doc.id, 1);
      await updateProject(doc.id, (d) => ({ ...d, name: 'Keep me (edited)' }));
      expect((await sync()).conflicts).toBe(1);
      expect((await getProject(doc.id))?.name).toBe('Keep me (edited)');
      await resolveConflict(cloud, USER, doc.id, 'mine');
      expect(cloud.rows.get(doc.id)?.deletedAt).toBeNull();
    });

    it('keeps the cloud version when a design deleted here was changed elsewhere', async () => {
      const doc = await createProject('tshirt', 'Shared');
      await sync();
      await deleteProject(doc.id);
      cloud.editFromOtherDevice(doc.id, (d) => ({ ...d, name: 'Shared (newer)' }));
      const summary = await sync();
      expect(summary.notices.length).toBe(1);
      expect((await getProject(doc.id))?.name).toBe('Shared (newer)');
    });
  });

  describe('failures', () => {
    it('records a friendly error, backs off, and retries on "Sync now"', async () => {
      const doc = await createProject('shirt', 'Flaky');
      await sync();
      await updateProject(doc.id, (d) => ({ ...d, name: 'Flaky 2' }));
      cloud.failUpdatesFor.add(doc.id);
      const failed = await sync();
      expect(failed.errors).toBe(1);
      expect(failed.nextRetryAt).not.toBeNull();
      const state = await getSyncState(doc.id);
      expect(state?.error).toMatch(/try again/i);
      cloud.failUpdatesFor.clear();
      expect((await sync()).pushed).toBe(0); // still backing off
      expect((await sync(true)).pushed).toBe(1);
      expect((await getSyncState(doc.id))?.error).toBeNull();
    });

    it('one failing project does not stop the others', async () => {
      const a = await createProject('shirt', 'A');
      const b = await createProject('pants', 'B');
      await sync();
      await updateProject(a.id, (d) => ({ ...d, name: 'A2' }));
      await updateProject(b.id, (d) => ({ ...d, name: 'B2' }));
      cloud.failUpdatesFor.add(a.id);
      const summary = await sync();
      expect(summary.errors).toBe(1);
      expect(summary.pushed).toBe(1);
      expect((cloud.rows.get(b.id)?.document as ProjectDocument).name).toBe('B2');
    });

    it('resumes an interrupted picture upload without re-sending finished ones', async () => {
      const doc = await createProject('shirt', 'Pictures');
      await sync();
      const first = await addPicture(doc.id);
      const second = await addPicture(doc.id);
      cloud.failUploadsAfter = cloud.uploads + 1;
      expect((await sync()).errors).toBe(1);
      expect((await getSyncState(doc.id))?.uploadedAssetIds).toContain(first);
      expect(cloud.rows.get(doc.id)?.version).toBe(1); // document not pushed before its pictures
      cloud.failUploadsAfter = Infinity;
      const before = cloud.uploads;
      expect((await sync(true)).pushed).toBe(1);
      expect(cloud.uploads - before).toBe(1);
      expect(cloud.files.has(second)).toBe(true);
    });

    it('refuses designs too large to back up without retrying forever', async () => {
      const doc = await createProject('tshirt', 'Huge');
      await updateProject(doc.id, (d) => ({ ...d, description: 'x'.repeat(900) }));
      const summary = await runSync({ remote: cloud, userId: USER, maxDocumentChars: 500 });
      expect(MAX_DOCUMENT_CHARS).toBeGreaterThan(100_000);
      expect(summary.errors).toBe(1);
      expect((await getSyncState(doc.id))?.error).toMatch(/too large/);
    });

    it('fails the whole run when offline, without touching local data', async () => {
      await createProject('tshirt', 'Offline');
      cloud.offline = true;
      await expect(sync()).rejects.toThrow();
      expect((await listProjects())[0]?.name).toBe('Offline');
    });
  });

  it('Journey D: offline edits never overwrite newer cloud changes after reconnecting', async () => {
    const doc = await createProject('shirt', 'Journey D');
    await sync();
    cloud.offline = true;
    const local = await getProject(doc.id);
    await saveProject({ ...local!, name: 'Edited offline' });
    await expect(sync()).rejects.toThrow();
    cloud.offline = false;
    cloud.editFromOtherDevice(doc.id, (d) => ({ ...d, name: 'Edited on laptop' }));
    const summary = await sync();
    expect(summary.conflicts).toBe(1);
    expect((cloud.rows.get(doc.id)?.document as ProjectDocument).name).toBe('Edited on laptop');
    expect((await getProject(doc.id))?.name).toBe('Edited offline');
  });

  it('leaves projects of another account on this phone alone', async () => {
    const doc = await createProject('tshirt', 'Sibling’s');
    await updateProject(doc.id, (d) => ({ ...d, ownerId: '22222222-2222-4222-8222-222222222222' }));
    expect((await sync()).pushed).toBe(0);
    expect(cloud.rows.size).toBe(0);
  });
});
