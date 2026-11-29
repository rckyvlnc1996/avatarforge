import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetRecord } from '../core/storage';

// fake-indexeddb turns jsdom Blobs into plain objects, so picture bytes can't round-trip through it in tests.
// Keep assets in memory instead (Chrome's real IndexedDB stores Blobs fine).
const memoryAssets = new Map<string, AssetRecord>();
/** Forced failures for the cleanup tests: fail the Nth asset write, or the project write. */
const failures = { putAssetCall: 0, putAssetCalls: 0, addProject: false };
vi.mock('../core/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../core/storage')>()),
  putAsset: async (r: AssetRecord) => {
    failures.putAssetCalls++;
    if (failures.putAssetCall && failures.putAssetCalls === failures.putAssetCall) throw new Error('Storage is full.');
    memoryAssets.set(r.id, r);
  },
  deleteAssets: async (ids: Iterable<string>) => {
    for (const id of ids) memoryAssets.delete(id);
  },
  getAsset: async (id: string) => memoryAssets.get(id) ?? null,
  listAssets: async (projectId: string) => [...memoryAssets.values()].filter((a) => a.projectId === projectId),
}));
vi.mock('../core/projects', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../core/projects')>();
  return {
    ...actual,
    addNewProject: async (doc: Parameters<typeof actual.addNewProject>[0]) => {
      if (failures.addProject) throw new Error('Schema error.');
      return actual.addNewProject(doc);
    },
  };
});
beforeEach(() => {
  memoryAssets.clear();
  Object.assign(failures, { putAssetCall: 0, putAssetCalls: 0, addProject: false });
});
import { createProject, getProject, listProjects, saveProject } from '../core/projects';
import { CURRENT_SCHEMA_VERSION } from '../core/schema';
import { getAsset, listAssets, putAsset } from '../core/storage';
import { base64ToBytes, BACKUP_KIND, blobBytes, bytesToBase64, createBackup, importBackup, parseBackup } from './backup';

const blobText = (b: Blob) => b.text();

async function projectWithPicture() {
  const p = await createProject('shirt', 'Flames');
  const bytes = new Uint8Array([1, 2, 3, 250, 255]);
  await putAsset({ id: 'pic-1', projectId: p.id, ownerId: null, blob: new Blob([bytes], { type: 'image/png' }), format: 'png', width: 4, height: 4, size: bytes.length, assetType: 'image', createdAt: new Date().toISOString() });
  const layer = { id: 'img', type: 'image' as const, name: 'Logo', visible: true, locked: false, opacity: 1, x: 10, y: 20, width: 40, height: 40, rotation: 0, assetId: 'pic-1' };
  const saved = await saveProject({ ...p, layers: [layer] } as typeof p);
  return { saved, bytes };
}

describe('base64', () => {
  it('round-trips bytes', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });
});

describe('project backup', () => {
  it('round-trips a project with its pictures as a new, independent copy', async () => {
    const { saved, bytes } = await projectWithPicture();
    const text = await blobText(await createBackup(saved));
    const restored = await importBackup(text);

    expect(restored.id).not.toBe(saved.id);
    expect(restored.name).toBe('Flames (restored)');
    expect(restored.layers).toHaveLength(1);
    const layer = restored.layers[0]!;
    expect(layer.id).not.toBe('img');
    expect(layer.type === 'image' && layer.assetId).not.toBe('pic-1');
    const asset = await getAsset(layer.type === 'image' ? layer.assetId : '');
    expect(asset?.projectId).toBe(restored.id);
    expect(await blobBytes(asset!.blob)).toEqual(bytes);

    // The original is untouched; importing the same file again makes another copy.
    expect((await getProject(saved.id))?.layers[0]?.id).toBe('img');
    await importBackup(text);
    expect(await listProjects()).toHaveLength(3);
    expect(await listAssets(saved.id)).toHaveLength(1);
  });

  it('upgrades older project formats when restoring', async () => {
    const { saved } = await projectWithPicture();
    const file = JSON.parse(await blobText(await createBackup(saved)));
    file.project.schemaVersion = 1;
    const restored = await importBackup(JSON.stringify(file));
    expect(restored.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('rejects files that are not backups, newer backups and damaged pictures', () => {
    expect(() => parseBackup('not json')).toThrow(/couldn’t be read/);
    expect(() => parseBackup(JSON.stringify({ kind: 'something-else' }))).toThrow(/isn’t an AvatarForge backup/);
    expect(() => parseBackup(JSON.stringify({ kind: BACKUP_KIND, backupVersion: 99 }))).toThrow(/newer version/);
    expect(() => parseBackup(JSON.stringify({ kind: BACKUP_KIND, backupVersion: 1, project: {} }))).toThrow();
  });

  it('deletes the pictures it wrote when saving the restored project fails', async () => {
    const { saved } = await projectWithPicture();
    const text = await blobText(await createBackup(saved));
    const before = [...memoryAssets.keys()];
    failures.addProject = true;
    await expect(importBackup(text)).rejects.toThrow(/couldn’t be restored, so nothing was saved/);
    expect([...memoryAssets.keys()]).toEqual(before);
    expect(await listProjects()).toHaveLength(1);
  });

  it('deletes the pictures it wrote when a later picture fails to save', async () => {
    const { saved } = await projectWithPicture();
    const file = JSON.parse(await blobText(await createBackup(saved)));
    file.assets.push({ ...file.assets[0], id: 'pic-2' });
    const before = [...memoryAssets.keys()];
    failures.putAssetCalls = 0;
    failures.putAssetCall = 2; // first restored picture is written, the second hits a full disk
    await expect(importBackup(JSON.stringify(file))).rejects.toThrow(/Storage is full/);
    expect([...memoryAssets.keys()]).toEqual(before);
  });

  it('writes nothing when any picture is damaged', async () => {
    const { saved } = await projectWithPicture();
    const file = JSON.parse(await blobText(await createBackup(saved)));
    file.assets.push({ ...file.assets[0], id: 'pic-2', data: '%%%not base64' });
    const before = [...memoryAssets.keys()];
    await expect(importBackup(JSON.stringify(file))).rejects.toThrow(/damaged picture/);
    expect([...memoryAssets.keys()]).toEqual(before);
  });
});
