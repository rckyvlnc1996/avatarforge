import { normalizeBody } from '../core/body';
import { notifyProjectsChanged, snapshotVersion } from '../core/projects';
import { createBodyDocument, type ProjectDocument } from '../core/schema';
import { getProject, putProjectIfVersion } from '../core/storage';

/**
 * One-time move of Body Morph Studio characters from their old database ('avatarforge-body', phase 1, device only)
 * into the main project store as projectType 'body' projects (schema v11), so they get the Library, version history
 * and cloud sync. Idempotent: a character whose id is already a project is skipped, and the old database is deleted
 * only after every character was stored, so an interrupted run simply repeats next start.
 */
export const LEGACY_BODY_DB_NAME = 'avatarforge-body';
const LEGACY_STORE = 'bodies';

/** The phase 1 record: its own id, name and dates around the design. */
export interface LegacyBodyRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** Turns a stored phase 1 record into a body project; null when it isn't one (no id). */
export function legacyToProject(raw: unknown): ProjectDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  const doc = createBodyDocument(typeof o.name === 'string' ? o.name : '', normalizeBody(o));
  const created = typeof o.createdAt === 'string' ? o.createdAt : doc.createdAt;
  const updated = typeof o.updatedAt === 'string' ? o.updatedAt : created;
  return { ...doc, id: o.id.slice(0, 100), createdAt: created, updatedAt: updated };
}

async function legacyDbExists(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  // Chrome/Android and current browsers can list databases without creating one.
  if (typeof indexedDB.databases === 'function') {
    try {
      return (await indexedDB.databases()).some((d) => d.name === LEGACY_BODY_DB_NAME);
    } catch {
      // Fall through: opening creates an empty database, which is deleted again below.
    }
  }
  return true;
}

function readAll(): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(LEGACY_BODY_DB_NAME);
    open.onupgradeneeded = () => {
      // The database didn't exist (or had no store): nothing to move.
      if (!open.result.objectStoreNames.contains(LEGACY_STORE)) open.result.createObjectStore(LEGACY_STORE, { keyPath: 'id' });
    };
    open.onerror = () => reject(open.error ?? new Error('Couldn’t open the old character storage.'));
    open.onblocked = () => reject(new Error('The old character storage is in use.'));
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(LEGACY_STORE)) {
        db.close();
        resolve([]);
        return;
      }
      const req = db.transaction(LEGACY_STORE).objectStore(LEGACY_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        resolve(req.result as unknown[]);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Couldn’t read the old characters.'));
      };
    };
  });
}

function deleteLegacyDb(): Promise<void> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(LEGACY_BODY_DB_NAME);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error ?? new Error('Couldn’t delete the old character storage.'));
    // Another tab still has it open; it is deleted once that tab lets go.
    r.onblocked = () => resolve();
  });
}

let running: Promise<number> | null = null;

/**
 * Moves every old character into the project store and then deletes the old database. Returns how many characters
 * were added. Safe to call on every start: without the old database it does nothing.
 */
export function migrateLegacyBodies(): Promise<number> {
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

async function run(): Promise<number> {
  if (!(await legacyDbExists())) return 0;
  const records = await readAll();
  let added = 0;
  for (const raw of records) {
    const doc = legacyToProject(raw);
    if (!doc || (await getProject(doc.id))) continue;
    // Only if no project with this id appeared meanwhile (e.g. another tab ran the same move).
    if (await putProjectIfVersion(doc, null)) {
      await snapshotVersion(doc, 'created');
      added++;
    }
  }
  await deleteLegacyDb();
  if (added) notifyProjectsChanged();
  return added;
}
