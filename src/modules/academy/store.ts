import { useSyncExternalStore } from 'react';
import { onAppEvent } from '../core/events';
import { back, handleEvent, parseProgress, recordProgress, skip, start, type ProgressMap, type Session } from './engine';
import { getTutorial } from './tutorials';

/**
 * Forge Academy state: the running tutorial (if any) and per-tutorial progress. Progress is a few bytes of UI state,
 * so it lives in localStorage (project data never does).
 */
const KEY = 'af.academy';

interface AcademyState {
  session: Session | null;
  progress: ProgressMap;
}

function load(): AcademyState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { session?: unknown; progress?: unknown } | null;
    const progress = parseProgress(raw?.progress);
    const s = raw?.session as Partial<Session> | undefined;
    const tutorial = s && typeof s.tutorialId === 'string' ? getTutorial(s.tutorialId) : undefined;
    const session =
      tutorial && !tutorial.locked && typeof s?.step === 'number' && s.step >= 0 && s.step < tutorial.steps.length
        ? { tutorialId: tutorial.id, step: s.step, finished: false }
        : null;
    return { session, progress };
  } catch {
    return { session: null, progress: {} };
  }
}

let state: AcademyState = load();
const listeners = new Set<() => void>();

function set(next: AcademyState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify({ session: next.session && !next.session.finished ? next.session : null, progress: next.progress }));
  } catch {
    // Storage full or blocked: the tutorial still works for this visit.
  }
  listeners.forEach((l) => l());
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

export function resetProgress(): void {
  set({ session: null, progress: {} });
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
