import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { onProgressChanged } from '../academy/store';
import { onCollectionsChanged } from '../core/product';
import { onProjectsChanged } from '../core/projects';
import { onExportRecorded } from '../export/history';
import { getProject, listSyncStates, type SyncStateRecord } from '../core/storage';
import { SyncContext, type ConflictChoice, type ConflictInfo, type ProjectSyncInfo, type SyncApi } from '../shared/syncContext';
import { useOnline } from '../shared/useOnline';
import { friendlySyncError, resolveConflict, runSync, type SyncRemote } from './engine';

/** Quiet time after an edit before backing it up (autosave already batches edits). */
const EDIT_DEBOUNCE_MS = 5_000;
/** Regular check for changes from other devices while the app is open. */
const POLL_MS = 3 * 60_000;
const LAST_SYNC_KEY = 'af.lastCloudSync';

/**
 * Runs cloud sync in the background while signed in and online: at start, when the connection returns, when the
 * app comes back to the foreground, a few seconds after edits, every few minutes, and after a failure's back-off.
 * When the app goes to the background the current run stops between projects (the engine saves progress per
 * project and per picture, so the next run resumes).
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const online = useOnline();
  const userId = auth.status === 'signed-in' ? (auth.user?.id ?? null) : null;
  const available = userId !== null;

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_SYNC_KEY);
    } catch {
      return null;
    }
  });
  const [lastError, setLastError] = useState<string | null>(null);
  const [states, setStates] = useState<Map<string, SyncStateRecord>>(new Map());
  const [conflicts, setConflicts] = useState<ConflictInfo[]>([]);

  const remoteRef = useRef<{ userId: string; remote: Promise<SyncRemote> } | null>(null);
  const runRef = useRef<(force: boolean) => Promise<void>>(async () => undefined);
  const runningRef = useRef(false);
  const againRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getRemote = useCallback((): Promise<SyncRemote> | null => {
    if (!userId) return null;
    const client = auth.getClient();
    if (!client) return null;
    if (remoteRef.current?.userId !== userId) {
      remoteRef.current = { userId, remote: Promise.all([client, import('./supabaseRemote')]).then(([c, m]) => m.createSupabaseRemote(c)) };
    }
    return remoteRef.current.remote;
  }, [auth, userId]);

  const refreshStates = useCallback(async () => {
    if (!userId) return;
    const all = (await listSyncStates().catch(() => [])).filter((s) => s.ownerId === userId);
    setStates(new Map(all.map((s) => [s.projectId, s])));
    const list: ConflictInfo[] = [];
    for (const s of all) {
      if (!s.conflict) continue;
      const doc = await getProject(s.projectId).catch(() => null);
      if (doc) list.push({ projectId: s.projectId, name: doc.name, remoteDeleted: s.conflict.remoteDeleted, remoteUpdatedAt: s.conflict.remoteUpdatedAt });
    }
    setConflicts(list);
  }, [userId]);

  const run = useCallback(
    async (force: boolean) => {
      if (!userId || !navigator.onLine) return;
      if (runningRef.current) {
        againRef.current = true; // Something changed mid-run: go again afterwards.
        return;
      }
      const remotePromise = getRemote();
      if (!remotePromise) return;
      runningRef.current = true;
      setRunning(true);
      setLastError(null);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const remote = await remotePromise;
        const summary = await runSync({
          remote,
          userId,
          force,
          signal: controller.signal,
          onProgress: (p) => setProgress(p.phase === 'done' ? null : { done: p.done, total: p.total }),
          onProject: setActiveId,
        });
        const at = new Date().toISOString();
        setLastSyncedAt(at);
        try {
          localStorage.setItem(LAST_SYNC_KEY, at);
        } catch {
          // Private mode: the time just isn't remembered.
        }
        if (retryTimer.current) clearTimeout(retryTimer.current);
        if (summary.nextRetryAt) {
          const wait = Math.max(1_000, new Date(summary.nextRetryAt).getTime() - Date.now());
          retryTimer.current = setTimeout(() => void runRef.current(false), wait);
        }
      } catch (err) {
        setLastError(friendlySyncError(err));
      } finally {
        runningRef.current = false;
        abortRef.current = null;
        setRunning(false);
        setProgress(null);
        setActiveId(null);
        await refreshStates();
        if (againRef.current) {
          againRef.current = false;
          setTimeout(() => void runRef.current(false), EDIT_DEBOUNCE_MS);
        }
      }
    },
    [userId, getRemote, refreshStates],
  );

  useEffect(() => {
    runRef.current = run;
  }, [run]);

  // Start (also after signing in or reconnecting), foreground, poll.
  useEffect(() => {
    if (!userId || !online) return;
    const start = setTimeout(() => {
      void refreshStates();
      void runRef.current(false);
    }, 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void runRef.current(false);
      else abortRef.current?.abort(); // Phone locked / app switched: stop cleanly between projects.
    };
    document.addEventListener('visibilitychange', onVisible);
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void runRef.current(false);
    }, POLL_MS);
    return () => {
      clearTimeout(start);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(poll);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [userId, online, refreshStates]);

  // Back up a few seconds after changes (changes made by sync itself arrive while running and are ignored).
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      if (runningRef.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void runRef.current(false), EDIT_DEBOUNCE_MS);
    };
    // Projects, collections, export history and Academy progress all sync in the same run.
    const offs = [onProjectsChanged(later), onCollectionsChanged(later), onExportRecorded(later), onProgressChanged(later)];
    return () => {
      offs.forEach((off) => off());
      if (timer) clearTimeout(timer);
    };
  }, [userId]);

  const projectInfo = useCallback(
    (projectId: string, ownerId: string | null, cloud: string): ProjectSyncInfo | null => {
      if (!userId || (ownerId !== null && ownerId !== userId)) return null;
      const s = states.get(projectId);
      if (s?.conflict || cloud === 'conflict') return { badge: 'conflict', error: null };
      if (activeId === projectId) return { badge: 'syncing', error: null };
      if (s?.error) return { badge: 'error', error: s.error };
      if (cloud === 'synced') return { badge: 'backed-up', error: null };
      return { badge: 'waiting', error: null };
    },
    [userId, states, activeId],
  );

  const resolve = useCallback(
    async (projectId: string, choice: ConflictChoice) => {
      const remotePromise = getRemote();
      if (!userId || !remotePromise) throw new Error('Sign in to resolve this.');
      await resolveConflict(await remotePromise, userId, projectId, choice);
      await refreshStates();
    },
    [userId, getRemote, refreshStates],
  );

  const api = useMemo<SyncApi>(
    () => ({
      available,
      running,
      progress,
      lastSyncedAt,
      lastError: available ? lastError : null,
      conflicts: available ? conflicts.filter((c) => states.get(c.projectId)?.ownerId === userId) : [],
      errorCount: available ? [...states.values()].filter((s) => s.ownerId === userId && s.error && !s.deleted).length : 0,
      projectInfo,
      syncNow: () => run(true),
      resolve,
    }),
    [available, userId, running, progress, lastSyncedAt, lastError, conflicts, states, projectInfo, run, resolve],
  );

  return <SyncContext.Provider value={api}>{children}</SyncContext.Provider>;
}
