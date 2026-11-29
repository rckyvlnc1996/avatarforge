import { describe, expect, it } from 'vitest';
import { createProject, pruneUnusedAssets, saveProject, snapshotVersion } from './projects';
import { listAssets, putAsset, type AssetRecord } from './storage';

const asset = (id: string, projectId: string): AssetRecord => ({
  id,
  projectId,
  ownerId: null,
  blob: new Blob(['x'], { type: 'image/png' }),
  format: 'png',
  width: 1,
  height: 1,
  size: 1,
  assetType: 'paint',
  createdAt: new Date().toISOString(),
});

const paintLayer = (assetId: string) => ({
  id: `l-${assetId}`, type: 'paint' as const, name: 'Drawing', visible: true, locked: false, opacity: 1,
  x: 0, y: 0, width: 585, height: 559, rotation: 0, assetId,
});

describe('pruneUnusedAssets', () => {
  it('keeps assets used by the project, its history and the keep list; deletes the rest', async () => {
    const p = await createProject('shirt', 'GC');
    for (const id of ['current', 'historic', 'kept', 'orphan']) await putAsset(asset(id, p.id));
    await putAsset(asset('other-project', 'someone-else'));

    await snapshotVersion({ ...p, layers: [paintLayer('historic')] }, 'manual');
    await saveProject({ ...p, layers: [paintLayer('current')] });

    expect(await pruneUnusedAssets(p.id, ['kept'])).toBe(1);
    expect((await listAssets(p.id)).map((a) => a.id).sort()).toEqual(['current', 'historic', 'kept']);
    expect(await listAssets('someone-else')).toHaveLength(1);
  });
});
