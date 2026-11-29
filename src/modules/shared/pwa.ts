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
