import { useSyncExternalStore } from 'react';

/**
 * Service-worker update state. With registerType 'prompt', a new version waits until the user
 * chooses to reload, so an update never interrupts editing.
 */
let needRefresh = false;
let offlineReady = false;
let updater: ((reload?: boolean) => Promise<void>) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setPwaUpdater(fn: (reload?: boolean) => Promise<void>) {
  updater = fn;
}
export function markNeedRefresh() {
  needRefresh = true;
  emit();
}
export function markOfflineReady() {
  offlineReady = true;
  emit();
}
export function dismissPwaNotice() {
  needRefresh = false;
  offlineReady = false;
  emit();
}
export async function applyPwaUpdate() {
  await updater?.(true);
}

let snapshot = { needRefresh, offlineReady };
function getSnapshot() {
  if (snapshot.needRefresh !== needRefresh || snapshot.offlineReady !== offlineReady) snapshot = { needRefresh, offlineReady };
  return snapshot;
}

export function usePwaStatus() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSnapshot,
    getSnapshot,
  );
}

/**
 * Asks the active service worker, in an idle moment after start-up, to download every screen's code for offline
 * use (see `warmScript` in vite.config.ts). The worker skips network downloads on Save-Data/2g connections and
 * already cached files, so repeating this on each start is cheap.
 */
export function requestOfflineWarmup(sw: Pick<ServiceWorkerContainer, 'ready'> = navigator.serviceWorker) {
  const idle = (fn: () => void) =>
    typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 10_000 }) : setTimeout(fn, 3_000);
  return sw.ready.then((reg) => {
    idle(() => reg.active?.postMessage({ type: 'AF_WARM' }));
  });
}
