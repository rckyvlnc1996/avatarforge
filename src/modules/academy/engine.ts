import type { AppEvent, AppEventType } from '../core/events';

/**
 * Forge Academy tutorial engine (pure, so it's fully testable). A tutorial is a list of steps; each step points at a
 * real element (`data-tour` attribute) and finishes only when the user really does the action (an app event or
 * reaching a screen). Skip / back / exit are always available.
 */

export type StepTrigger =
  | { event: AppEventType; when?: (event: AppEvent) => boolean }
  /** Reaching a screen: exact path ('/create') or a prefix ending in '/' ('/export/'). */
  | { route: string };

export interface TutorialStep {
  id: string;
  title: string;
  body: string;
  /** `data-tour` value of the element to highlight. Several values = the first one visible on screen. */
  target?: string[];
  /** Shown when the target isn't on screen, e.g. "Open a design first". */
  hint?: string;
  trigger: StepTrigger;
}

export interface Tutorial {
  id: string;
  title: string;
  summary: string;
  icon: string;
  minutes: number;
  /** Set for tutorials that can't be taken yet; the text says why. */
  locked?: string;
  steps: TutorialStep[];
}

export interface TutorialProgress {
  /** Index of the step the user is on (== steps.length when completed). */
  step: number;
  completed: boolean;
  updatedAt: string;
}

export type ProgressMap = Record<string, TutorialProgress>;

export interface Session {
  tutorialId: string;
  step: number;
  /** True once the last step is done; the overlay shows a short "well done" card. */
  finished: boolean;
}

export function routeMatches(trigger: { route: string }, path: string): boolean {
  return trigger.route.endsWith('/') ? path.startsWith(trigger.route) && path.length > trigger.route.length : path === trigger.route;
}

export function stepDone(step: TutorialStep, event: AppEvent): boolean {
  const t = step.trigger;
  if ('route' in t) return event.type === 'route' && routeMatches(t, event.path);
  return event.type === t.event && (t.when ? t.when(event) : true);
}

/** Starts a tutorial, resuming where the user left off unless it was completed (then it starts over). */
export function start(tutorial: Tutorial, progress: ProgressMap): Session {
  const p = progress[tutorial.id];
  const step = p && !p.completed ? Math.min(p.step, tutorial.steps.length - 1) : 0;
  return { tutorialId: tutorial.id, step, finished: false };
}

function goTo(session: Session, tutorial: Tutorial, step: number): Session {
  if (step >= tutorial.steps.length) return { ...session, step: tutorial.steps.length, finished: true };
  return { ...session, step: Math.max(0, step), finished: false };
}

/** Feeds an app event to the session; advances only when the current step's action happened. */
export function handleEvent(session: Session, tutorial: Tutorial, event: AppEvent): Session {
  if (session.finished) return session;
  const step = tutorial.steps[session.step];
  if (!step || !stepDone(step, event)) return session;
  return goTo(session, tutorial, session.step + 1);
}

export const skip = (session: Session, tutorial: Tutorial): Session => (session.finished ? session : goTo(session, tutorial, session.step + 1));
export const back = (session: Session, tutorial: Tutorial): Session => goTo(session, tutorial, Math.min(session.step, tutorial.steps.length) - 1);

/** Progress to store after a session change. */
export function recordProgress(progress: ProgressMap, session: Session, tutorial: Tutorial, now = new Date()): ProgressMap {
  const prev = progress[tutorial.id];
  const completed = session.finished || Boolean(prev?.completed);
  return { ...progress, [tutorial.id]: { step: session.finished ? tutorial.steps.length : session.step, completed, updatedAt: now.toISOString() } };
}

export function parseProgress(raw: unknown): ProgressMap {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: ProgressMap = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== 'object' || v === null) continue;
    const r = v as Record<string, unknown>;
    if (typeof r.step !== 'number' || !Number.isInteger(r.step) || r.step < 0) continue;
    out[id] = { step: r.step, completed: r.completed === true, updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '' };
  }
  return out;
}
