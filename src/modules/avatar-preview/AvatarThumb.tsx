import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ProjectDocument } from '../core/schema';
import { getAvatarThumb } from '../core/storage';
import { getAvatarThumbBlob, getSetBlob, getShowcaseBlob, SHOWCASE_ID } from './avatarThumbs';

type Source = { kind: 'design'; doc: ProjectDocument } | { kind: 'showcase' } | { kind: 'set'; setId: string };

function sourceId(s: Source) {
  return s.kind === 'design' ? `${s.doc.id}:${s.doc.updatedAt}` : s.kind === 'set' ? `set:${s.setId}` : 'showcase';
}

type Deferral = (start: () => void) => () => void;

/**
 * Waits until the page has settled before `start`: the first tap/scroll/key, or 4 s, whichever comes first, and then
 * an idle moment (max 2 s). Returns a cancel function.
 */
export const afterFirstInteractionAndIdle: Deferral = (start) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
  let idleId: number | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let done = false;
  const cleanupTrigger = () => {
    clearTimeout(timer);
    for (const e of events) window.removeEventListener(e, trigger, true);
  };
  const trigger = () => {
    if (done) return;
    done = true;
    cleanupTrigger();
    if (w.requestIdleCallback) idleId = w.requestIdleCallback(start, { timeout: 2000 });
    else idleTimer = setTimeout(start, 200);
  };
  const timer = setTimeout(trigger, 4000);
  for (const e of events) window.addEventListener(e, trigger, { capture: true, passive: true, once: true });
  return () => {
    done = true;
    cleanupTrigger();
    if (idleId !== null) w.cancelIdleCallback?.(idleId);
    if (idleTimer) clearTimeout(idleTimer);
  };
};

/** Object URL for the avatar picture once the element scrolls into view (and `defer` allows); 'none' when it can't be made. */
function useAvatarPicture(source: Source, ref: React.RefObject<HTMLElement | null>, defer?: (start: () => void) => () => void) {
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
    let cancelDefer: (() => void) | null = null;
    const load = () => {
      const s = sourceRef.current;
      const p = s.kind === 'design' ? getAvatarThumbBlob(s.doc) : s.kind === 'set' ? getSetBlob(s.setId) : getShowcaseBlob();
      p.then((blob) => {
        if (!alive) return;
        url = blob ? URL.createObjectURL(blob) : null;
        setState({ id, url, done: true });
      }).catch(() => alive && setState({ id, url: null, done: true }));
    };
    const start = () => {
      if (!defer) return load();
      cancelDefer = defer(() => alive && load());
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
      cancelDefer?.();
      observer?.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, ref, defer]);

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

/**
 * Lightweight stand-in for the Home showcase while the real 3D picture isn't ready (or can't be drawn): a flat,
 * hand-drawn blocky avatar. Costs ~1 KB and no JavaScript chunks.
 */
export const SHOWCASE_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">' +
    '<g fill="#ffffff" fill-opacity=".16" stroke="#ffffff" stroke-opacity=".28" stroke-width="1.5">' +
    '<rect x="44" y="6" width="32" height="30" rx="5"/>' +
    '<rect x="34" y="40" width="52" height="52" rx="4"/>' +
    '<rect x="12" y="40" width="20" height="52" rx="4"/>' +
    '<rect x="88" y="40" width="20" height="52" rx="4"/>' +
    '<rect x="34" y="96" width="25" height="58" rx="4"/>' +
    '<rect x="61" y="96" width="25" height="58" rx="4"/>' +
    '</g></svg>',
)}`;

/**
 * Home hero art when there are no designs yet. A cached picture shows at once; otherwise the 3D render (Three.js +
 * the template library, ~185 KB gzipped) waits for the first interaction or a few seconds plus an idle moment, so
 * a first visit paints quickly. The static placeholder shows meanwhile and when 3D isn't available.
 */
export function ShowcaseAvatar({ className, defer = afterFirstInteractionAndIdle }: { className?: string; defer?: Deferral }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cached, setCached] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    getAvatarThumb(SHOWCASE_ID)
      .then((r) => alive && setCached(Boolean(r)))
      .catch(() => alive && setCached(false));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div ref={ref} className={className} aria-hidden="true">
      {cached === null ? null : <ShowcasePicture holder={ref} defer={cached ? undefined : defer} />}
    </div>
  );
}

function ShowcasePicture({ holder, defer }: { holder: React.RefObject<HTMLDivElement | null>; defer?: Deferral }) {
  const pic = useAvatarPicture({ kind: 'showcase' }, holder, defer);
  return <img src={pic?.url ?? SHOWCASE_PLACEHOLDER} alt="" draggable={false} />;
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
