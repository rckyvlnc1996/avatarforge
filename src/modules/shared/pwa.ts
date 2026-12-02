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

/**
 * Retry for a screen whose code failed to download. After a deploy, an old app shell (kept by the waiting-update
 * prompt) asks for chunk names the server no longer has, so a plain reload fails again. This checks for a new
 * version, activates it if one is waiting, then reloads.
 */
export async function retryScreenLoad(
  sw: ServiceWorkerContainer | undefined = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  reload: () => void = () => window.location.reload(),
) {
  try {
    const reg = await sw?.getRegistration();
    if (reg) {
      await reg.update().catch(() => {});
      const waiting = reg.waiting ?? (reg.installing ? await waitForInstalled(reg.installing) : null);
      if (waiting && sw) {
        const switched = new Promise<void>((resolve) => {
          sw.addEventListener('controllerchange', () => resolve(), { once: true });
          setTimeout(resolve, 5_000);
        });
        waiting.postMessage({ type: 'SKIP_WAITING' });
        await switched;
      }
    }
  } catch {
    // Fall through to a plain reload.
  }
  reload();
}

function waitForInstalled(worker: ServiceWorker): Promise<ServiceWorker | null> {
  return new Promise((resolve) => {
    const done = () => {
      if (worker.state === 'installed') resolve(worker);
      else if (worker.state === 'redundant' || worker.state === 'activated') resolve(null);
    };
    worker.addEventListener('statechange', done);
    setTimeout(() => resolve(null), 10_000);
  });
}
