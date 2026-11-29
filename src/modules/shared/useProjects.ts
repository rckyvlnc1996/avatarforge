import { useCallback, useEffect, useRef, useState } from 'react';
import { AutosaveSession, type SaveState } from '../core/autosave';
import { getProject, listProjects, onProjectsChanged } from '../core/projects';
import type { ProjectDocument } from '../core/schema';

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
  flush: () => Promise<void>;
}

/**
 * Opens a project for editing with autosave. Pending edits are flushed when the app is hidden
 * (switching apps, locking the phone) and when the screen closes, so closing the browser keeps work.
 */
export function useProjectSession(id: string): Loadable<ProjectSessionApi> {
  const [loadState, setLoadState] = useState<{ status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' }>({
    status: 'loading',
  });
  const [snapshot, setSnapshot] = useState<{ doc: ProjectDocument; saveState: SaveState; saveError: string | null } | null>(null);
  const sessionRef = useRef<AutosaveSession | null>(null);

  useEffect(() => {
    let alive = true;
    let session: AutosaveSession | null = null;
    getProject(id)
      .then((doc) => {
        if (!alive) return;
        if (!doc) {
          setLoadState({ status: 'error', message: 'This project isn’t on this device. It may have been deleted.' });
          return;
        }
        session = new AutosaveSession(doc, {
          onChange: (d, s, e) => alive && setSnapshot({ doc: d, saveState: s, saveError: e }),
        });
        sessionRef.current = session;
        setSnapshot({ doc, saveState: 'saved', saveError: null });
        setLoadState({ status: 'ready' });
      })
      .catch((err: unknown) => alive && setLoadState({ status: 'error', message: message(err) }));

    const flushNow = () => void sessionRef.current?.flush();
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
      void session?.dispose();
      sessionRef.current = null;
    };
  }, [id]);

  const update = useCallback((change: (doc: ProjectDocument) => ProjectDocument) => sessionRef.current?.update(change), []);
  const replace = useCallback((doc: ProjectDocument) => sessionRef.current?.replace(doc), []);
  const flush = useCallback(() => sessionRef.current?.flush() ?? Promise.resolve(), []);

  if (loadState.status !== 'ready' || !snapshot) return loadState.status === 'error' ? loadState : { status: 'loading' };
  return { status: 'ready', data: { ...snapshot, update, replace, flush } };
}
