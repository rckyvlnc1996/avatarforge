import { migrateBody, type BodyDesign } from './design';

/**
 * Body Morph Studio storage: its own small IndexedDB database, so the project schema and the main database
 * (core/storage.ts) stay untouched. Characters stay on this device (no cloud backup yet; the screen says so).
 */
export const BODY_DB_NAME = 'avatarforge-body';
const BODY_DB_VERSION = 1;
const STORE = 'bodies';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(BODY_DB_NAME, BODY_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      opening = null;
      reject(req.error ?? new Error('Couldn’t open the character storage.'));
    };
  });
  return opening;
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error ?? new Error('Couldn’t save the character.'));
        tx.onabort = () => reject(tx.error ?? new Error('Couldn’t save the character.'));
      }),
  );
}

/** All characters, newest change first. Broken records are skipped. */
export async function listBodies(): Promise<BodyDesign[]> {
  const raw = await run<unknown[]>('readonly', (s) => s.getAll());
  return raw
    .map(migrateBody)
    .filter((d): d is BodyDesign => d !== null)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export async function getBody(id: string): Promise<BodyDesign | null> {
  return migrateBody(await run<unknown>('readonly', (s) => s.get(id)));
}

/** Saves and stamps updatedAt. Returns the saved document. */
export async function putBody(doc: BodyDesign): Promise<BodyDesign> {
  const saved = { ...doc, updatedAt: new Date().toISOString() };
  await run('readwrite', (s) => s.put(saved));
  return saved;
}

export async function deleteBody(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id));
}

/** Tests: forget the open connection (after fake-indexeddb is reset). */
export function resetBodyStoreForTests() {
  opening = null;
}
