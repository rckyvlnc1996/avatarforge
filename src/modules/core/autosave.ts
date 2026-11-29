import { saveProject, snapshotVersion } from './projects';
import { reconcileAfterEdit } from './publishing';
import type { ProjectDocument } from './schema';

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';

/** Shown when a save fails. Quota errors are by far the most common cause on phones. */
export const SAVE_FAILED_MESSAGE = 'Couldn’t save — your phone may be out of space.';

/** Rejection of flush()/dispose() when the latest edits could not be stored. */
export class SaveError extends Error {
  constructor(
    message: string,
    /** The underlying storage error. */
    readonly reason?: unknown,
  ) {
    super(message);
    this.name = 'SaveError';
  }
}

function friendlySaveError(err: unknown): string {
  const name = typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
  const msg = typeof err === 'object' && err !== null && 'message' in err ? String(err.message) : '';
  if (name === 'QuotaExceededError' || /quota|space/i.test(msg) || !msg) return SAVE_FAILED_MESSAGE;
  return `Couldn’t save: ${msg}`;
}

export interface AutosaveOptions {
  /** Wait this long after the last change before writing (debounce). */
  delayMs?: number;
  /** Take a version-history snapshot at most this often while editing. */
  snapshotIntervalMs?: number;
  save?: (doc: ProjectDocument) => Promise<ProjectDocument>;
  snapshot?: (doc: ProjectDocument, reason: 'autosave') => Promise<unknown>;
  onChange?: (doc: ProjectDocument, state: SaveState, error: string | null) => void;
  now?: () => number;
}

/**
 * Holds the open project and saves it automatically (spec: "Save automatically", "never lose work").
 * Edits are applied in memory immediately; writes are debounced and serialised so a slow save can
 * never overwrite newer edits. Call flush() when the page is hidden and dispose() when closing.
 */
export class AutosaveSession {
  private doc: ProjectDocument;
  private state: SaveState = 'saved';
  private error: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private editCount = 0;
  private savedEditCount = 0;
  private inFlight: Promise<void> = Promise.resolve();
  private lastSnapshot: number;
  private disposed = false;
  /** Pending work the document depends on (e.g. drawing pixels being stored); writes wait for it. */
  private holds = new Set<Promise<void>>();
  private lastError: unknown = null;
  private readonly opts: Required<Omit<AutosaveOptions, 'onChange'>> & Pick<AutosaveOptions, 'onChange'>;

  constructor(doc: ProjectDocument, options: AutosaveOptions = {}) {
    this.doc = doc;
    this.opts = {
      delayMs: options.delayMs ?? 800,
      snapshotIntervalMs: options.snapshotIntervalMs ?? 5 * 60_000,
      save: options.save ?? saveProject,
      snapshot: options.snapshot ?? snapshotVersion,
      onChange: options.onChange,
      now: options.now ?? Date.now,
    };
    // Opening a project counts as a fresh starting point; the first snapshot comes after real edits.
    this.lastSnapshot = this.opts.now();
  }

  get current(): ProjectDocument {
    return this.doc;
  }
  get saveState(): SaveState {
    return this.state;
  }
  get hasUnsavedChanges(): boolean {
    return this.editCount !== this.savedEditCount;
  }

  /** Apply an edit. The change is visible immediately and saved shortly after. */
  update(change: (doc: ProjectDocument) => ProjectDocument): void {
    // An edit after export makes the exported file out of date (publishing status goes back to Editing).
    this.doc = reconcileAfterEdit({ ...change(this.doc), sync: { ...this.doc.sync, local: 'unsaved' } });
    this.editCount += 1;
    this.setState('unsaved', null);
    this.schedule();
  }

  /** Replace the whole document (e.g. after restoring a version elsewhere) without marking it dirty. */
  replace(doc: ProjectDocument): void {
    this.cancelTimer();
    this.doc = doc;
    this.savedEditCount = this.editCount;
    this.setState('saved', null);
  }

  get errorMessage(): string | null {
    return this.error;
  }

  /**
   * Makes saves wait for `work` (e.g. the pixels of a drawing the document already points to), so a stored
   * document never references data that isn't stored yet. dispose() waits for it as well.
   */
  hold(work: Promise<unknown>): void {
    const settled: Promise<void> = work.then(
      () => undefined,
      () => undefined,
    );
    this.holds.add(settled);
    void settled.then(() => this.holds.delete(settled));
  }

  /**
   * Save now if there are pending edits. Resolves when everything up to this point is stored; rejects with a
   * SaveError when it couldn't be (the edits stay in memory and are retried).
   */
  flush(): Promise<void> {
    this.cancelTimer();
    const run = this.inFlight.then(() => this.write());
    this.inFlight = run;
    return run.then(() => {
      if (this.state === 'error') throw new SaveError(this.error ?? SAVE_FAILED_MESSAGE, this.lastError);
    });
  }

  /**
   * Final save when closing. Retries once if it fails (no timed retries afterwards) and rejects with a SaveError
   * if the edits still couldn't be stored; `current` then still holds them.
   */
  async dispose(): Promise<void> {
    this.disposed = true;
    try {
      await this.flush();
    } catch {
      await new Promise((r) => setTimeout(r, Math.min(this.opts.delayMs, 500)));
      await this.flush();
    }
  }

  /** Background save started by a timer: failures are reported through the state, not thrown. */
  private flushQuietly() {
    void this.flush().catch(() => undefined);
  }

  private schedule() {
    this.cancelTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flushQuietly();
    }, this.opts.delayMs);
  }

  private cancelTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private async write(): Promise<void> {
    while (this.holds.size) await Promise.all([...this.holds]);
    if (!this.hasUnsavedChanges) return;
    const editsIncluded = this.editCount;
    const toSave = this.doc;
    this.setState('saving', null);
    try {
      const saved = await this.opts.save(toSave);
      this.savedEditCount = editsIncluded;
      // Keep edits made while saving; only adopt the stored version number and timestamp.
      this.doc =
        this.editCount === editsIncluded
          ? saved
          : { ...this.doc, version: saved.version, updatedAt: saved.updatedAt };
      if (this.opts.now() - this.lastSnapshot >= this.opts.snapshotIntervalMs) {
        this.lastSnapshot = this.opts.now();
        await this.opts.snapshot(saved, 'autosave').catch((err: unknown) => console.warn('Version snapshot failed', err));
      }
      this.lastError = null;
      this.setState(this.hasUnsavedChanges ? 'unsaved' : 'saved', null);
      if (this.hasUnsavedChanges && !this.disposed) this.schedule();
    } catch (err) {
      this.lastError = err;
      this.setState('error', friendlySaveError(err));
      // Retry later; the in-memory edits are kept.
      if (this.disposed) return;
      this.timer = setTimeout(() => {
        this.timer = null;
        this.flushQuietly();
      }, Math.max(this.opts.delayMs, 3000));
    }
  }

  private setState(state: SaveState, error: string | null) {
    this.state = state;
    this.error = error;
    this.opts.onChange?.(this.doc, this.state, this.error);
  }
}
