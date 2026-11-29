import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { StatusBadge } from './StatusBadge';
import { CLOTHING_TYPES } from '../core/clothing';
import type { SaveState } from '../core/autosave';
import type { ProjectDocument } from '../core/schema';
import { getAsset } from '../core/storage';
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

/** Object URL for a stored image asset (e.g. a project thumbnail); null while loading or if missing. */
export function useAssetUrl(assetId: string | null): string | null {
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!assetId) return;
    let url: string | null = null;
    let alive = true;
    getAsset(assetId)
      .then((rec) => {
        if (!alive || !rec) return;
        url = URL.createObjectURL(rec.blob);
        setLoaded({ id: assetId, url });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [assetId]);
  return loaded && loaded.id === assetId ? loaded.url : null;
}

/** Preview of the project: the editor's saved thumbnail, or the canvas background until one exists. */
export function ProjectThumb({ doc, large }: { doc: ProjectDocument; large?: boolean }) {
  const bg = doc.canvas.background;
  const thumb = useAssetUrl(doc.thumbnailAssetId);
  return (
    <div
      className={`af-thumb${large ? ' af-thumb--large' : ''}${bg ? '' : ' af-thumb--transparent'}`}
      style={{ aspectRatio: `${doc.canvas.width} / ${doc.canvas.height}`, ...(bg ? { background: bg } : {}) }}
      aria-hidden="true"
    >
      {thumb ? (
        <img className="af-thumb-img" src={thumb} alt="" />
      ) : (
        <span className="af-thumb-label">{CLOTHING_TYPES[doc.clothingType].label.replace('Classic ', '')}</span>
      )}
    </div>
  );
}

/** `thumb` replaces the flat thumbnail (e.g. the avatar picture from the avatar-preview module). */
export function ProjectCard({ doc, onMore, thumb }: { doc: ProjectDocument; onMore?: (doc: ProjectDocument) => void; thumb?: ReactNode }) {
  const openMore = (e: MouseEvent) => {
    e.preventDefault();
    onMore?.(doc);
  };
  return (
    <div className="af-project-card">
      {/* Long-press on Android fires contextmenu, which opens the same options as the ⋯ button. */}
      <a className="af-project-link" href={href(`/edit/${doc.id}`)} onContextMenu={onMore ? openMore : undefined}>
        {thumb ?? <ProjectThumb doc={doc} />}
        <span className="af-project-name">
          {doc.metadata.favorite && <span aria-label="Favorite">★ </span>}
          {doc.name}
        </span>
        <span className="af-project-meta">Edited {relativeTime(doc.updatedAt)}</span>
        {doc.metadata.publishStatus !== 'draft' && doc.metadata.publishStatus !== 'editing' && (
          <span className="af-project-status">
            <StatusBadge status={doc.metadata.publishStatus} />
          </span>
        )}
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
