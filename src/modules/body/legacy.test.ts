import { describe, expect, it } from 'vitest';
import { addNewProject, getProject, listProjects } from '../core/projects';
import { createBodyDocument } from '../core/schema';
import { listVersions } from '../core/storage';
import { LEGACY_BODY_DB_NAME, legacyToProject, migrateLegacyBodies } from './legacy';

/** Writes records the way the phase 1 store did (database 'avatarforge-body', store 'bodies', keyPath id). */
function seedLegacy(records: unknown[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(LEGACY_BODY_DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('bodies', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('bodies', 'readwrite');
      for (const r of records) tx.objectStore('bodies').put(r);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

async function legacyExists(): Promise<boolean> {
  return (await indexedDB.databases()).some((d) => d.name === LEGACY_BODY_DB_NAME);
}

const OLD = {
  version: 1,
  id: '0b9d7c1e-3f55-4a43-9d7e-6c2f1d1a0001',
  name: 'Big Tank',
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T11:00:00.000Z',
  shape: { torsoWidth: 3.4, rightArm: { length: 2.3, thickness: 1.4 } },
  symmetry: false,
  skin: '#8d5524',
  addons: ['tail'],
  wear: { shirtId: 'shirt-1', pantsId: null, tshirtId: null },
};

describe('moving phase 1 characters into projects', () => {
  it('turns an old record into a body project with the same id, name, dates and design', () => {
    const doc = legacyToProject(OLD)!;
    expect(doc).toMatchObject({ id: OLD.id, name: 'Big Tank', projectType: 'body', createdAt: OLD.createdAt, updatedAt: OLD.updatedAt, accessory: null });
    expect(doc.body).toMatchObject({ symmetry: false, skin: '#8d5524', addons: ['tail'], wear: { shirtId: 'shirt-1', pantsId: null, tshirtId: null } });
    expect(doc.body?.shape.torsoWidth).toBe(3.4);
    expect(legacyToProject({ name: 'no id' })).toBeNull();
    expect(legacyToProject(null)).toBeNull();
  });

  it('moves every character once, records a first version, then deletes the old database', async () => {
    await seedLegacy([OLD, { id: '0b9d7c1e-3f55-4a43-9d7e-6c2f1d1a0002', name: 'Chibi' }, { id: '', name: 'Broken' }]);
    expect(await legacyExists()).toBe(true);

    expect(await migrateLegacyBodies()).toBe(2);
    const bodies = (await listProjects()).filter((p) => p.projectType === 'body');
    expect(bodies.map((p) => p.name).sort()).toEqual(['Big Tank', 'Chibi']);
    expect((await getProject(OLD.id))?.body?.skin).toBe('#8d5524');
    expect((await listVersions(OLD.id)).map((v) => v.reason)).toEqual(['created']);
    expect(await legacyExists()).toBe(false);

    // Idempotent: nothing left to move, nothing duplicated.
    expect(await migrateLegacyBodies()).toBe(0);
    expect((await listProjects()).filter((p) => p.projectType === 'body')).toHaveLength(2);
  });

  it('skips characters that are already projects (an earlier interrupted run) and never overwrites them', async () => {
    const existing = { ...createBodyDocument('Renamed since'), id: OLD.id };
    await addNewProject(existing);
    await seedLegacy([OLD]);
    expect(await migrateLegacyBodies()).toBe(0);
    expect((await getProject(OLD.id))?.name).toBe('Renamed since');
    expect(await legacyExists()).toBe(false);
  });

  it('does nothing without an old database', async () => {
    expect(await migrateLegacyBodies()).toBe(0);
    expect(await listProjects()).toEqual([]);
    expect(await legacyExists()).toBe(false);
  });
});
