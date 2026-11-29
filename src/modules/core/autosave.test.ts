import { describe, expect, it, vi } from 'vitest';
import { AutosaveSession, type SaveState } from './autosave';
import { createProjectDocument, type ProjectDocument } from './schema';

function fakeSave(delay = 0) {
  const saved: ProjectDocument[] = [];
  const save = vi.fn(async (doc: ProjectDocument) => {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const out = { ...doc, version: doc.version + 1, sync: { ...doc.sync, local: 'saved' as const } };
    saved.push(out);
    return out;
  });
  return { save, saved };
}

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('AutosaveSession', () => {
  it('debounces rapid edits into one save', async () => {
    const { save, saved } = fakeSave();
    const s = new AutosaveSession(createProjectDocument('tshirt', 'A'), { delayMs: 20, save, snapshot: vi.fn() });
    s.update((d) => ({ ...d, name: 'B' }));
    s.update((d) => ({ ...d, name: 'C' }));
    s.update((d) => ({ ...d, name: 'D' }));
    expect(s.saveState).toBe('unsaved');
    expect(s.current.name).toBe('D');
    await tick(60);
    expect(save).toHaveBeenCalledTimes(1);
    expect(saved[0]?.name).toBe('D');
    expect(s.saveState).toBe('saved');
    expect(s.current.version).toBe(2);
  });

  it('flush saves immediately and does nothing when clean', async () => {
    const { save } = fakeSave();
    const s = new AutosaveSession(createProjectDocument('tshirt', 'A'), { delayMs: 10_000, save, snapshot: vi.fn() });
    await s.flush();
    expect(save).not.toHaveBeenCalled();
    s.update((d) => ({ ...d, description: 'x' }));
    await s.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(s.hasUnsavedChanges).toBe(false);
  });

  it('never loses edits made while a save is in progress', async () => {
    const { save, saved } = fakeSave(30);
    const s = new AutosaveSession(createProjectDocument('tshirt', 'A'), { delayMs: 5, save, snapshot: vi.fn() });
    s.update((d) => ({ ...d, name: 'first' }));
    await tick(15); // save of "first" is now in flight
    s.update((d) => ({ ...d, description: 'during save' }));
    expect(s.current.description).toBe('during save');
    await tick(150);
    expect(s.current).toMatchObject({ name: 'first', description: 'during save' });
    expect(saved.at(-1)).toMatchObject({ name: 'first', description: 'during save' });
    expect(s.saveState).toBe('saved');
  });

  it('reports errors, keeps edits, and retries', async () => {
    let fail = true;
    const save = vi.fn(async (doc: ProjectDocument) => {
      if (fail) throw new Error('Disk full');
      return { ...doc, version: doc.version + 1 };
    });
    const states: SaveState[] = [];
    const s = new AutosaveSession(createProjectDocument('tshirt', 'A'), {
      delayMs: 5,
      save,
      snapshot: vi.fn(),
      onChange: (_d, st) => states.push(st),
    });
    s.update((d) => ({ ...d, name: 'keep me' }));
    await s.flush();
    expect(s.saveState).toBe('error');
    expect(s.current.name).toBe('keep me');
    fail = false;
    await s.flush();
    expect(s.saveState).toBe('saved');
    expect(states).toContain('error');
    await s.dispose();
  });

  it('takes a version snapshot at most once per interval', async () => {
    let now = 0;
    const { save } = fakeSave();
    const snapshot = vi.fn(async () => undefined);
    const s = new AutosaveSession(createProjectDocument('tshirt', 'A'), { delayMs: 1, save, snapshot, snapshotIntervalMs: 1000, now: () => now });
    s.update((d) => ({ ...d, name: '1' }));
    await s.flush();
    expect(snapshot).not.toHaveBeenCalled();
    now = 1500;
    s.update((d) => ({ ...d, name: '2' }));
    await s.flush();
    expect(snapshot).toHaveBeenCalledTimes(1);
    now = 1600;
    s.update((d) => ({ ...d, name: '3' }));
    await s.flush();
    expect(snapshot).toHaveBeenCalledTimes(1);
  });
});
