import type { MouseEvent } from 'react';
import { CLOTHING_TYPES } from '../core/clothing';
import type { SaveState } from '../core/autosave';
import type { ProjectDocument } from '../core/schema';
import { href } from './router';

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

/** Visual preview of the project canvas. Until the editor renders thumbnails, it shows the real canvas background. */
export function ProjectThumb({ doc, large }: { doc: ProjectDocument; large?: boolean }) {
  const bg = doc.canvas.background;
  return (
    <div
      className={`af-thumb${large ? ' af-thumb--large' : ''}${bg ? '' : ' af-thumb--transparent'}`}
      style={{ aspectRatio: `${doc.canvas.width} / ${doc.canvas.height}`, ...(bg ? { background: bg } : {}) }}
      aria-hidden="true"
    >
      <span className="af-thumb-label">{CLOTHING_TYPES[doc.clothingType].label.replace('Classic ', '')}</span>
    </div>
  );
}

export function ProjectCard({ doc, onMore }: { doc: ProjectDocument; onMore?: (doc: ProjectDocument) => void }) {
  const openMore = (e: MouseEvent) => {
    e.preventDefault();
    onMore?.(doc);
  };
  return (
    <div className="af-project-card">
      {/* Long-press on Android fires contextmenu, which opens the same options as the ⋯ button. */}
      <a className="af-project-link" href={href(`/projects/${doc.id}`)} onContextMenu={onMore ? openMore : undefined}>
        <ProjectThumb doc={doc} />
        <span className="af-project-name">
          {doc.metadata.favorite && <span aria-label="Favorite">★ </span>}
          {doc.name}
        </span>
        <span className="af-project-meta">Edited {relativeTime(doc.updatedAt)}</span>
      </a>
      {onMore && (
        <button type="button" className="af-project-more" aria-label={`Options for ${doc.name}`} onClick={openMore}>
          ⋯
        </button>
      )}
    </div>
  );
}

const SAVE_LABEL: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  unsaved: 'Unsaved changes',
  error: 'Not saved',
};

export function SaveIndicator({ state, error }: { state: SaveState; error: string | null }) {
  return (
    <span className={`af-save af-save--${state}`} role="status" title={error ?? undefined}>
      {SAVE_LABEL[state]}
    </span>
  );
}
