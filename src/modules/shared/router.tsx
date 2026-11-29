import { useSyncExternalStore, type AnchorHTMLAttributes } from 'react';

/**
 * Minimal hash router. Hash URLs (`#/projects`) work on static hosts like GitHub Pages
 * without server rewrites and survive PWA reloads.
 */

export interface Route {
  /** Path without the leading '#', always starting with '/'. */
  path: string;
  /** Path split into non-empty segments. */
  segments: string[];
  query: URLSearchParams;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart = '/', queryPart = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  return {
    path,
    segments: path.split('/').filter(Boolean).map(decodeURIComponent),
    query: new URLSearchParams(queryPart),
  };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function getHash() {
  return window.location.hash;
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => '');
  return parseHash(hash);
}

export function href(path: string): string {
  return `#${path}`;
}

export function navigate(path: string, { replace = false } = {}) {
  const target = href(path);
  if (replace) {
    window.history.replaceState(null, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}

export function Link({ to, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return <a href={href(to)} {...rest} />;
}
