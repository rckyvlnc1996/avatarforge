import { beforeEach, describe, expect, it } from 'vitest';
import { NO_ADJUST, NO_CROP } from './schema';
import {
  createProject,
  defaultProjectName,
  deleteProject,
  duplicateProject,
  filterProjects,
  getProject,
  listProjects,
  MAX_VERSIONS,
  onProjectsChanged,
  renameProject,
  restoreVersion,
  saveProject,
  setArchived,
  setFavorite,
  snapshotVersion,
} from './projects';
import { closeDatabase, getAsset, listAssets, listVersions, putAsset, resetDatabaseForTests } from './storage';

beforeEach(async () => {
  await resetDatabaseForTests();
});

describe('project storage (IndexedDB)', () => {
  it('creates a project that can be read back after "reopening" the database', async () => {
    const doc = await createProject('tshirt', 'Flame Tee');
    await closeDatabase(); // simulate closing the app
    const reopened = await getProject(doc.id);
    expect(reopened).toEqual(doc);
    expect(await listVersions(doc.id)).toHaveLength(1);
  });

  it('lists projects newest first', async () => {
    const a = await createProject('tshirt', 'A');
    await new Promise((r) => setTimeout(r, 5));
    const b = await createProject('tshirt', 'B');
    expect((await listProjects()).map((p) => p.id)).toEqual([b.id, a.id]);
    await new Promise((r) => setTimeout(r, 5));
    await renameProject(a.id, 'A2');
    expect((await listProjects()).map((p) => p.name)).toEqual(['A2', 'B']);
  });

  it('saving bumps version and updatedAt', async () => {
    const doc = await createProject('tshirt', 'V');
    await new Promise((r) => setTimeout(r, 5));
    const saved = await saveProject({ ...doc, description: 'changed' });
    expect(saved.version).toBe(2);
    expect(saved.updatedAt > doc.updatedAt).toBe(true);
    expect((await getProject(doc.id))?.description).toBe('changed');
  });

  it('rename validates the name', async () => {
    const doc = await createProject('tshirt', 'Name');
    await expect(renameProject(doc.id, '   ')).rejects.toThrow(/name/);
    await renameProject(doc.id, '  New name ');
    expect((await getProject(doc.id))?.name).toBe('New name');
  });

  it('favorite and archive flags persist', async () => {
    const doc = await createProject('tshirt', 'F');
    await setFavorite(doc.id, true);
    await setArchived(doc.id, true);
    expect((await getProject(doc.id))?.metadata).toMatchObject({ favorite: true, archived: true });
  });

  it('duplicate copies layers and assets with new ids, leaving the original untouched', async () => {
    const doc = await createProject('tshirt', 'Original');
    await putAsset({
      id: 'asset-1', projectId: doc.id, ownerId: null, blob: new Blob(['x']), format: 'png', width: 10, height: 10, size: 1,
      assetType: 'image', createdAt: new Date().toISOString(),
    });
    await saveProject({
      ...doc,
      layers: [{ id: 'img', type: 'image', name: 'Pic', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 10, height: 10, rotation: 0, assetId: 'asset-1', crop: { ...NO_CROP }, adjust: { ...NO_ADJUST } }],
    });
    const copy = await duplicateProject(doc.id);
    expect(copy.id).not.toBe(doc.id);
    expect(copy.name).toBe('Original (copy)');
    const layer = copy.layers[0];
    expect(layer?.type).toBe('image');
    expect(layer?.id).not.toBe('img');
    const copiedAssetId = layer && layer.type === 'image' ? layer.assetId : '';
    expect(copiedAssetId).not.toBe('asset-1');
    expect((await getAsset(copiedAssetId))?.projectId).toBe(copy.id);
    expect(await listAssets(doc.id)).toHaveLength(1);
  });

  it('delete removes the project with its versions and assets', async () => {
    const doc = await createProject('tshirt', 'Doomed');
    await putAsset({
      id: 'a', projectId: doc.id, ownerId: null, blob: new Blob(['x']), format: 'png', width: 1, height: 1, size: 1,
      assetType: 'image', createdAt: new Date().toISOString(),
    });
    const other = await createProject('tshirt', 'Keeper');
    await deleteProject(doc.id);
    expect(await getProject(doc.id)).toBeNull();
    expect(await listVersions(doc.id)).toEqual([]);
    expect(await listAssets(doc.id)).toEqual([]);
    expect(await getProject(other.id)).not.toBeNull();
  });

  it('restoring a version keeps the id, snapshots the current state first, and keeps the version counter rising', async () => {
    const doc = await createProject('tshirt', 'Before');
    const [created] = await listVersions(doc.id);
    const edited = await saveProject({ ...doc, name: 'After', description: 'new' });
    const restored = await restoreVersion(created!.id);
    expect(restored.id).toBe(doc.id);
    expect(restored.name).toBe('Before');
    expect(restored.version).toBeGreaterThan(edited.version);
    const history = await listVersions(doc.id);
    expect(history.some((v) => v.reason === 'before-restore' && v.document.name === 'After')).toBe(true);
  });

  it('prunes version history to the newest MAX_VERSIONS', async () => {
    const doc = await createProject('tshirt', 'Many');
    for (let i = 0; i < MAX_VERSIONS + 3; i++) await snapshotVersion({ ...doc, description: String(i) }, 'autosave');
    expect(await listVersions(doc.id)).toHaveLength(MAX_VERSIONS);
  });

  it('notifies listeners after mutations', async () => {
    let count = 0;
    const off = onProjectsChanged(() => count++);
    const doc = await createProject('tshirt', 'N');
    await renameProject(doc.id, 'N2');
    await deleteProject(doc.id);
    off();
    expect(count).toBe(3);
  });
});

describe('defaultProjectName', () => {
  it('avoids duplicate names', async () => {
    const a = await createProject('tshirt', 'My T-shirt');
    expect(defaultProjectName('tshirt', [a])).toBe('My T-shirt 2');
    expect(defaultProjectName('pants', [a])).toBe('My Pants');
  });
});

describe('filterProjects', () => {
  it('searches names/descriptions and filters by favorites, type and archive', async () => {
    const a = await createProject('tshirt', 'Purple flames');
    const b = await setFavorite((await createProject('tshirt', 'Stars')).id, true);
    const c = await setArchived((await createProject('tshirt', 'Old flames')).id, true);
    const all = await listProjects();
    expect(filterProjects(all, 'flames', 'all').map((p) => p.id)).toEqual([a.id]);
    expect(filterProjects(all, '', 'favorites').map((p) => p.id)).toEqual([b.id]);
    expect(filterProjects(all, '', 'archived').map((p) => p.id)).toEqual([c.id]);
    expect(filterProjects(all, '', 'pants')).toEqual([]);
    expect(filterProjects(all, 't-shirt', 'all')).toHaveLength(2);
  });
});
