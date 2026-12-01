/**
 * Persistent cache of template thumbnails (PNG blobs) in its own small IndexedDB database, separate from the
 * project database in core/storage. Everything here is best effort: when IndexedDB is missing or fails, callers
 * just render again.
 */

const DB_NAME = 'avatarforge-thumbs';
const STORE = 'templates';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch {
      return resolve(null);
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      // Let other tabs (or a test reset) upgrade/delete the database.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve) => {
        if (!db) return resolve(undefined);
        try {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          tx.oncomplete = () => resolve(req ? req.result : undefined);
          tx.onerror = () => resolve(undefined);
          tx.onabort = () => resolve(undefined);
        } catch {
          resolve(undefined);
        }
      }),
  );
}

export async function getTemplateThumb(key: string): Promise<Blob | null> {
  const v = await run<unknown>('readonly', (s) => s.get(key));
  // Structured clone keeps Blobs; anything else (e.g. a missing key) means no cached picture.
  return v && typeof v === 'object' ? (v as Blob) : null;
}

export async function putTemplateThumb(key: string, blob: Blob): Promise<void> {
  await run('readwrite', (s) => s.put(blob, key));
}

/** Deletes cached thumbnails whose key doesn't start with `prefix` (old preview/library versions). */
export async function pruneTemplateThumbs(prefix: string): Promise<void> {
  await run('readwrite', (s) => {
    const req = s.openKeyCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return;
      if (!String(c.key).startsWith(prefix)) s.delete(c.key);
      c.continue();
    };
  });
}

/** Closes the connection (tests). */
export async function closeTemplateThumbsForTests() {
  const db = await dbPromise;
  db?.close();
  dbPromise = null;
}
