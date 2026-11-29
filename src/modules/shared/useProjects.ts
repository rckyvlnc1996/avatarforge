import { useCallback, useEffect, useRef, useState } from 'react';
import { AutosaveSession, SAVE_FAILED_MESSAGE, type SaveState } from '../core/autosave';
import { documentAssetIds, getProject, listProjects, onProjectsChanged, pruneUnusedAssets } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { useOptionalToast, type ToastApi } from './ui/Toast';

type Loadable<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

function message(err: unknown) {
  return err instanceof Error ? err.message : 'Something went wrong while loading.';
}

/** All local projects, refreshed automatically after any create/rename/delete/etc. */
export function useProjectList(): Loadable<ProjectDocument[]> {
  const [state, setState] = useState<Loadable<ProjectDocument[]>>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    const load = () =>
      listProjects()
        .then((data) => alive && setState({ status: 'ready', data }))
        .catch((err: unknown) => alive && setState({ status: 'error', message: message(err) }));
    void load();
    const off = onProjectsChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state;
}

export interface ProjectSessionApi {
  doc: ProjectDocument;
  saveState: SaveState;
  saveError: string | null;
  update: (change: (doc: ProjectDocument) => ProjectDocument) => void;
  /** Replace the document after an external change (e.g. version restore). */
  replace: (doc: ProjectDocument) => void;
  /** Saves now. Rejects (SaveError) when the edits couldn't be stored, so callers must not carry on as if saved. */
  flush: () => Promise<void>;
  /** Saves (and closing) wait for this work, e.g. storing the pixels of a drawing the document already uses. */
  hold: (work: Promise<unknown>) => void;
}

export interface ProjectSessionOptions {
  /** After the final save on close, delete this project's assets nothing references any more (editor). */
  pruneOnClose?: boolean;
}

/**
 * Documents whose final save failed when their screen closed. Kept in memory (never localStorage: project
 * documents belong in IndexedDB) so reopening the project in this app session restores them and saves again.
 */
const unsavedDocs = new Map<string, ProjectDocument>();
/** Final saves still running, so reopening a project waits for them instead of loading the older stored copy. */
const closingSessions = new Map<string, Promise<void>>();

/** Test hook: forget recovered documents. */
export function resetProjectSessionsForTests() {
  unsavedDocs.clear();
  closingSessions.clear();
}

async function closeSession(session: AutosaveSession, id: string, prune: boolean, toast: ToastApi | null): Promise<void> {
  try {
    await session.dispose();
    unsavedDocs.delete(id);
  } catch (err) {
    unsavedDocs.set(id, session.current);
    const msg = err instanceof Error && err.message ? err.message : SAVE_FAILED_MESSAGE;
    toast?.show(`${msg} Your latest changes are kept while the app stays open: reopen the project to save them.`, 'error');
    return;
  }
  // Only now is the stored document final, so anything it (or a version) doesn't use can go.
  if (prune) await pruneUnusedAssets(id, documentAssetIds(session.current)).catch(() => undefined);
}

/**
 * Opens a project for editing with autosave. Pending edits are flushed when the app is hidden
 * (switching apps, locking the phone) and when the screen closes, so closing the browser keeps work.
 */
export function useProjectSession(id: string, options: ProjectSessionOptions = {}): Loadable<ProjectSessionApi> {
  const prune = options.pruneOnClose === true;
  const toast = useOptionalToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);
  const [loadState, setLoadState] = useState<{ status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' }>({
    status: 'loading',
  });
  const [snapshot, setSnapshot] = useState<{ doc: ProjectDocument; saveState: SaveState; saveError: string | null } | null>(null);
  const sessionRef = useRef<AutosaveSession | null>(null);

  useEffect(() => {
    let alive = true;
    let session: AutosaveSession | null = null;
    (closingSessions.get(id) ?? Promise.resolve())
      .then(() => getProject(id))
      .then((doc) => {
        if (!alive) return;
        if (!doc) {
          unsavedDocs.delete(id);
          setLoadState({ status: 'error', message: 'This project isn’t on this device. It may have been deleted.' });
          return;
        }
        session = new AutosaveSession(doc, {
          onChange: (d, s, e) => alive && setSnapshot({ doc: d, saveState: s, saveError: e }),
        });
        sessionRef.current = session;
        setSnapshot({ doc, saveState: 'saved', saveError: null });
        const recovered = unsavedDocs.get(id);
        if (recovered) {
          unsavedDocs.delete(id);
          // Edits whose save failed on close: bring them back and save them again (keep the stored version number).
          session.update(() => ({ ...recovered, version: doc.version, updatedAt: doc.updatedAt }));
          toastRef.current?.show('Your unsaved changes were restored and are being saved.');
        }
        setLoadState({ status: 'ready' });
      })
      .catch((err: unknown) => alive && setLoadState({ status: 'error', message: message(err) }));

    const flushNow = () => void sessionRef.current?.flush().catch(() => undefined); // shown by the save state
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!sessionRef.current?.hasUnsavedChanges) return;
      flushNow();
      e.preventDefault();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', onBeforeUnload);
      sessionRef.current = null;
      if (session) {
        const closing: Promise<void> = closeSession(session, id, prune, toastRef.current).finally(() => {
          if (closingSessions.get(id) === closing) closingSessions.delete(id);
        });
        closingSessions.set(id, closing);
      }
    };
  }, [id, prune]);

  const update = useCallback((change: (doc: ProjectDocument) => ProjectDocument) => sessionRef.current?.update(change), []);
  const replace = useCallback((doc: ProjectDocument) => sessionRef.current?.replace(doc), []);
  const flush = useCallback(() => sessionRef.current?.flush() ?? Promise.resolve(), []);
  const hold = useCallback((work: Promise<unknown>) => sessionRef.current?.hold(work), []);

  if (loadState.status !== 'ready' || !snapshot) return loadState.status === 'error' ? loadState : { status: 'loading' };
  return { status: 'ready', data: { ...snapshot, update, replace, flush, hold } };
}
