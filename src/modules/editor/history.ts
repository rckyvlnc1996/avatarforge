import type { Layer, ProjectDocument } from '../core/schema';

/** The part of a project that undo/redo covers: the artwork, not the name/description/metadata. */
export interface ArtState {
  layers: Layer[];
  background: string | null;
}

export function artOf(doc: ProjectDocument): ArtState {
  return { layers: doc.layers, background: doc.canvas.background };
}

export function applyArt(doc: ProjectDocument, art: ArtState): ProjectDocument {
  return { ...doc, layers: art.layers, canvas: { ...doc.canvas, background: art.background } };
}

export const MAX_HISTORY = 60;

/**
 * Snapshot-based undo/redo. Documents are immutable and images/drawings are stored as immutable assets
 * referenced by id, so a snapshot is just a list of small layer objects — memory stays bounded by MAX_HISTORY.
 */
export class History {
  private past: ArtState[] = [];
  private future: ArtState[] = [];

  constructor(private readonly limit = MAX_HISTORY) {}

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  /** Call with the state *before* a change. Clears redo. Identical consecutive states are ignored. */
  push(before: ArtState) {
    const last = this.past[this.past.length - 1];
    if (last && last.layers === before.layers && last.background === before.background) return;
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  /** Returns the state to show, given the current one; null when there's nothing to undo. */
  undo(current: ArtState): ArtState | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(current);
    return prev;
  }

  redo(current: ArtState): ArtState | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(current);
    return next;
  }

  clear() {
    this.past = [];
    this.future = [];
  }
}

/** Asset ids referenced by a set of art states (used to keep undo-able drawings out of garbage collection). */
export function referencedAssets(states: Iterable<ArtState>): Set<string> {
  const ids = new Set<string>();
  for (const s of states) for (const l of s.layers) if (l.type === 'image' || l.type === 'paint') ids.add(l.assetId);
  return ids;
}
