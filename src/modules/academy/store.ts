import { useSyncExternalStore } from 'react';
import { onAppEvent } from '../core/events';
import { back, handleEvent, parseProgress, recordProgress, skip, start, type ProgressMap, type Session } from './engine';
import { getTutorial } from './tutorials';

/**
 * Forge Academy state: the running tutorial (if any) and per-tutorial progress. Progress is a few bytes of UI state,
 * so it lives in localStorage (project data never does). When signed in, cloud sync merges it with the account's
 * progress from other devices (see the sync hooks at the end of this file and src/modules/sync/library.ts).
 */
const KEY = 'af.academy';

interface AcademyState {
  session: Session | null;
  progress: ProgressMap;
  /** Set by "reset progress" until cloud sync has cleared the cloud's copy of progress made up to that time. */
  resetAt?: string | null;
}

function load(): AcademyState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { session?: unknown; progress?: unknown; resetAt?: unknown } | null;
    const progress = parseProgress(raw?.progress);
    const s = raw?.session as Partial<Session> | undefined;
    const tutorial = s && typeof s.tutorialId === 'string' ? getTutorial(s.tutorialId) : undefined;
    const session =
      tutorial && !tutorial.locked && typeof s?.step === 'number' && s.step >= 0 && s.step < tutorial.steps.length
        ? { tutorialId: tutorial.id, step: s.step, finished: false }
        : null;
    return { session, progress, resetAt: typeof raw?.resetAt === 'string' ? raw.resetAt : null };
  } catch {
    return { session: null, progress: {} };
  }
}

let state: AcademyState = load();
const listeners = new Set<() => void>();
const progressListeners = new Set<() => void>();

function set(next: AcademyState, fromSync = false) {
  const progressChanged = next.progress !== state.progress;
  state = { ...next, resetAt: next.resetAt === undefined ? (state.resetAt ?? null) : next.resetAt };
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ session: state.session && !state.session.finished ? state.session : null, progress: state.progress, resetAt: state.resetAt ?? null }),
    );
  } catch {
    // Storage full or blocked: the tutorial still works for this visit.
  }
  listeners.forEach((l) => l());
  if (progressChanged && !fromSync) progressListeners.forEach((l) => l());
}

function update(change: (s: Session) => Session) {
  const s = state.session;
  if (!s) return;
  const tutorial = getTutorial(s.tutorialId);
  if (!tutorial) return set({ ...state, session: null });
  const next = change(s);
  if (next === s) return;
  set({ session: next, progress: recordProgress(state.progress, next, tutorial) });
}

// Steps advance only when the user really does the action.
onAppEvent((event) => {
  const s = state.session;
  if (!s) return;
  const tutorial = getTutorial(s.tutorialId);
  if (tutorial) update((cur) => handleEvent(cur, tutorial, event));
});

export function startTutorial(id: string): void {
  const tutorial = getTutorial(id);
  if (!tutorial || tutorial.locked || tutorial.steps.length === 0) return;
  const session = start(tutorial, state.progress);
  set({ session, progress: recordProgress(state.progress, session, tutorial) });
}

export function skipStep(): void {
  update((s) => {
    const t = getTutorial(s.tutorialId);
    return t ? skip(s, t) : s;
  });
}

export function previousStep(): void {
  update((s) => {
    const t = getTutorial(s.tutorialId);
    return t ? back(s, t) : s;
  });
}

/** Stops the tutorial; progress is kept so it can be resumed later. */
export function exitTutorial(): void {
  set({ ...state, session: null });
}

export function resetProgress(now = new Date()): void {
  set({ session: null, progress: {}, resetAt: now.toISOString() });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAcademy(): AcademyState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** For tests: reload from storage (e.g. after clearing it). */
export function reloadAcademyForTests(): void {
  state = load();
  listeners.forEach((l) => l());
}

// ---------- cloud sync hooks (used by src/modules/sync) ----------

/** Progress on this device, for merging with the cloud. */
export function getProgressForSync(): ProgressMap {
  return state.progress;
}

/** Time of a "reset progress" the cloud hasn't applied yet. */
export function pendingProgressReset(): string | null {
  return state.resetAt ?? null;
}

/** The cloud has cleared progress up to `at`. */
export function clearProgressReset(at: string): void {
  if (state.resetAt === at) set({ ...state, resetAt: null }, true);
}

/** Stores progress merged with the cloud (never lowers progress made meanwhile: it's merged again here). */
export function applySyncedProgress(merged: ProgressMap): void {
  const next: ProgressMap = { ...state.progress };
  let changed = false;
  for (const [id, m] of Object.entries(merged)) {
    const cur = next[id];
    const step = Math.max(m.step, cur?.step ?? 0);
    const completed = m.completed || Boolean(cur?.completed);
    if (cur && cur.step === step && cur.completed === completed) continue;
    next[id] = { step, completed, updatedAt: cur && cur.updatedAt > m.updatedAt ? cur.updatedAt : m.updatedAt };
    changed = true;
  }
  if (changed) set({ ...state, progress: next }, true);
}

/** Called when progress changes on this device (not for changes that came from the cloud). */
export function onProgressChanged(listener: () => void): () => void {
  progressListeners.add(listener);
  return () => progressListeners.delete(listener);
}
