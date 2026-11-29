/**
 * Undo/redo of accessory designs (snapshots; designs are small JSON). Rapid changes with the same key (one slider
 * drag, one finger gesture) are merged into a single step.
 */
export const MAX_UNDO = 60;
const COALESCE_MS = 1000;

export class UndoStack<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastKey: string | null = null;
  private lastAt = -Infinity;

  constructor(private readonly now: () => number = Date.now) {}

  /** Call before applying a change, with the state as it was. */
  record(previous: T, key: string | null = null) {
    const t = this.now();
    const merge = key !== null && key === this.lastKey && t - this.lastAt < COALESCE_MS;
    this.lastKey = key;
    this.lastAt = t;
    this.future = [];
    if (merge) return;
    this.past.push(previous);
    if (this.past.length > MAX_UNDO) this.past.shift();
  }

  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    this.lastKey = null;
    return prev;
  }

  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    this.lastKey = null;
    return next;
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
}
