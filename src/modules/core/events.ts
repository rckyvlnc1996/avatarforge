import type { ClothingType } from './clothing';

/**
 * App-wide activity events. Screens report what the user actually did; Forge Academy listens so tutorial
 * steps advance only when the real action happened (never on a timer). Nothing here leaves the device.
 */
export type AppEvent =
  | { type: 'project-created'; clothingType: ClothingType }
  | { type: 'editor-opened'; clothingType: ClothingType }
  | { type: 'layer-added' }
  | { type: 'layer-hidden' }
  | { type: 'layer-moved' }
  | { type: 'layers-opened' }
  | { type: 'undo' }
  | { type: 'preview-opened'; paired: boolean }
  | { type: 'export-created' }
  | { type: 'export-saved' }
  | { type: 'product-opened' }
  | { type: 'matching-created' }
  | { type: 'variant-created' }
  | { type: 'publish-opened' }
  | { type: 'listing-edited' }
  | { type: 'checklist-ticked' }
  | { type: 'dashboard-opened' }
  | { type: 'route'; path: string };

export type AppEventType = AppEvent['type'];

type Listener = (event: AppEvent) => void;
const listeners = new Set<Listener>();

export function onAppEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitAppEvent(event: AppEvent): void {
  for (const l of [...listeners]) {
    try {
      l(event);
    } catch (err) {
      // A broken listener must never break the action that reported the event.
      console.warn('App event listener failed', err);
    }
  }
}
