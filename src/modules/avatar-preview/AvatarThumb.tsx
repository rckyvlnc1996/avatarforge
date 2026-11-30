import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ProjectDocument } from '../core/schema';
import { getAvatarThumbBlob, getSetBlob, getShowcaseBlob } from './avatarThumbs';

type Source = { kind: 'design'; doc: ProjectDocument } | { kind: 'showcase' } | { kind: 'set'; setId: string };

function sourceId(s: Source) {
  return s.kind === 'design' ? `${s.doc.id}:${s.doc.updatedAt}` : s.kind === 'set' ? `set:${s.setId}` : 'showcase';
}

/** Object URL for the avatar picture once the element scrolls into view; 'none' when it can't be made. */
function useAvatarPicture(source: Source, ref: React.RefObject<HTMLElement | null>) {
  const [state, setState] = useState<{ id: string; url: string | null; done: boolean } | null>(null);
  const id = sourceId(source);
  const sourceRef = useRef(source);
  // Keep the latest document for the loader without restarting it on every re-render (runs before the effect below).
  useEffect(() => {
    sourceRef.current = source;
  });

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    const start = () => {
      const s = sourceRef.current;
      const p = s.kind === 'design' ? getAvatarThumbBlob(s.doc) : s.kind === 'set' ? getSetBlob(s.setId) : getShowcaseBlob();
      p.then((blob) => {
        if (!alive) return;
        url = blob ? URL.createObjectURL(blob) : null;
        setState({ id, url, done: true });
      }).catch(() => alive && setState({ id, url: null, done: true }));
    };
    const el = ref.current;
    let observer: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer?.disconnect();
            start();
          }
        },
        { rootMargin: '120px' },
      );
      observer.observe(el);
    } else {
      start();
    }
    return () => {
      alive = false;
      observer?.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, ref]);

  return state && state.id === id ? state : null;
}

/**
 * The design worn by the 3D avatar (cached), with `fallback` (the flat template thumbnail) while it renders or when
 * the phone can't draw 3D.
 */
export function AvatarThumb({ doc, fallback, className }: { doc: ProjectDocument; fallback: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const pic = useAvatarPicture({ kind: 'design', doc }, ref);
  return (
    <div ref={ref} className={['af-avatar-thumb', className].filter(Boolean).join(' ')} aria-hidden="true">
      {pic?.url ? <img src={pic.url} alt="" draggable={false} /> : <div className="af-avatar-thumb-fallback">{fallback}</div>}
    </div>
  );
}

/** Home hero art when there are no designs yet; renders nothing if 3D isn't available. */
export function ShowcaseAvatar({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const pic = useAvatarPicture({ kind: 'showcase' }, ref);
  return (
    <div ref={ref} className={className} aria-hidden="true">
      {pic?.url && <img src={pic.url} alt="" draggable={false} />}
    </div>
  );
}

/** A template set (shirt + pants) worn by the 3D avatar, with `fallback` (the two flat previews) until ready or without 3D. */
export function SetAvatarThumb({ setId, fallback, className }: { setId: string; fallback: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const pic = useAvatarPicture({ kind: 'set', setId }, ref);
  return (
    <div ref={ref} className={['af-avatar-thumb', className].filter(Boolean).join(' ')} aria-hidden="true">
      {pic?.url ? <img src={pic.url} alt="" draggable={false} /> : <div className="af-avatar-thumb-fallback">{fallback}</div>}
    </div>
  );
}
