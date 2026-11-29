import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProject, getProject, saveProject } from '../core/projects';
import type { Layer, ProjectDocument } from '../core/schema';
import { getAsset, putAsset, type AssetRecord } from '../core/storage';
import { ToastProvider } from './ui';
import { resetProjectSessionsForTests, useProjectSession, type ProjectSessionApi } from './useProjects';

// Lets a test make the next saves fail (the module is otherwise the real IndexedDB-backed one).
const failing = vi.hoisted(() => ({ on: false }));
vi.mock('../core/projects', async (importOriginal) => {
  const real = await importOriginal<typeof import('../core/projects')>();
  return {
    ...real,
    saveProject: (doc: ProjectDocument) => (failing.on ? Promise.reject(new Error('The quota has been exceeded.')) : real.saveProject(doc)),
  };
});

afterEach(() => {
  failing.on = false;
  resetProjectSessionsForTests();
});

function asset(id: string, projectId: string): AssetRecord {
  const blob = new Blob(['x'], { type: 'image/png' });
  return { id, projectId, ownerId: null, blob, format: 'png', width: 1, height: 1, size: blob.size, assetType: 'paint', createdAt: new Date().toISOString() };
}

function paint(id: string, assetId: string): Layer {
  return { id, type: 'paint', name: 'Drawing 1', visible: true, locked: false, opacity: 1, rotation: 0, x: 0, y: 0, width: 10, height: 10, assetId } as Layer;
}

function Session({ id, onApi }: { id: string; onApi: (api: ProjectSessionApi) => void }) {
  const s = useProjectSession(id, { pruneOnClose: true });
  if (s.status === 'ready') onApi(s.data);
  return <p>{s.status}</p>;
}

function Harness({ id, open, onApi }: { id: string; open: boolean; onApi: (api: ProjectSessionApi) => void }) {
  return <ToastProvider>{open && <Session id={id} onApi={onApi} />}</ToastProvider>;
}

async function setupProject() {
  const doc = await createProject('tshirt', 'Prune');
  await putAsset(asset('old', doc.id));
  await saveProject({ ...doc, layers: [paint('layer-1', 'old')] });
  return doc.id;
}

describe('useProjectSession closing', () => {
  it('prunes only after the final save, so a drawing made just before closing survives', async () => {
    const id = await setupProject();
    let api: ProjectSessionApi | null = null;
    const view = render(<Harness id={id} open onApi={(a) => (api = a)} />);
    await screen.findByText('ready');
    await putAsset(asset('new', id));
    act(() => api!.update((d) => ({ ...d, layers: [paint('layer-1', 'new')] })));
    // Close well within the autosave delay.
    view.rerender(<Harness id={id} open={false} onApi={() => undefined} />);
    await waitFor(async () => expect(await getAsset('old')).toBeNull());
    const stored = await getProject(id);
    expect(stored?.layers[0]).toMatchObject({ assetId: 'new' });
    expect(await getAsset('new')).not.toBeNull();
  });

  it('keeps edits whose final save failed, shows an error, and restores them on reopen', async () => {
    const id = await setupProject();
    let api: ProjectSessionApi | null = null;
    const view = render(<Harness id={id} open onApi={(a) => (api = a)} />);
    await screen.findByText('ready');
    failing.on = true;
    act(() => api!.update((d) => ({ ...d, name: 'Unsaved name' })));
    view.rerender(<Harness id={id} open={false} onApi={() => undefined} />);
    expect((await screen.findByRole('alert', {}, { timeout: 4000 })).textContent).toMatch(/out of space/);
    expect((await getProject(id))?.name).toBe('Prune');
    // Nothing was pruned while the stored document is out of date.
    expect(await getAsset('old')).not.toBeNull();

    failing.on = false;
    api = null;
    view.rerender(<Harness id={id} open onApi={(a) => (api = a)} />);
    await waitFor(() => expect(api?.doc.name).toBe('Unsaved name'));
    await act(() => api!.flush());
    expect((await getProject(id))?.name).toBe('Unsaved name');
  });
});
