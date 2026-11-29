import { useEffect, useState } from 'react';
import { listCollections, onCollectionsChanged } from '../core/product';
import type { CollectionRecord } from '../core/storage';

export type CollectionsState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: CollectionRecord[] };

/** All collections, refreshed after any change. */
export function useCollections(): CollectionsState {
  const [state, setState] = useState<CollectionsState>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    const load = () =>
      listCollections()
        .then((data) => alive && setState({ status: 'ready', data }))
        .catch((err: unknown) => alive && setState({ status: 'error', message: err instanceof Error ? err.message : 'Couldn’t load collections.' }));
    void load();
    const off = onCollectionsChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state;
}
