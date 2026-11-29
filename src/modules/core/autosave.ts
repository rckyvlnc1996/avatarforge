import { saveProject, snapshotVersion } from './projects';
import { reconcileAfterEdit } from './publishing';
import type { ProjectDocument } from './schema';

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';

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

  /** Save now if there are pending edits. Resolves when everything up to this point is stored. */
  flush(): Promise<void> {
    this.cancelTimer();
    this.inFlight = this.inFlight.then(() => this.write());
    return this.inFlight;
  }

  /** Final save; no automatic retries afterwards. */
  async dispose(): Promise<void> {
    this.disposed = true;
    await this.flush();
  }

  private schedule() {
    this.cancelTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.opts.delayMs);
  }

  private cancelTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private async write(): Promise<void> {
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
      this.setState(this.hasUnsavedChanges ? 'unsaved' : 'saved', null);
      if (this.hasUnsavedChanges && !this.disposed) this.schedule();
    } catch (err) {
      this.setState('error', err instanceof Error ? err.message : 'Couldn’t save. Your changes are kept and will retry.');
      // Retry later; the in-memory edits are kept.
      if (this.disposed) return;
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, Math.max(this.opts.delayMs, 3000));
    }
  }

  private setState(state: SaveState, error: string | null) {
    this.state = state;
    this.error = error;
    this.opts.onChange?.(this.doc, this.state, this.error);
  }
}
