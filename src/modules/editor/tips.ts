import type { EditorMode } from './modes';
import type { ToolId } from './tools';

/** Short beginner hints, shown one at a time and dismissed for good with ✕. No jargon. */
export interface Tip {
  id: string;
  text: string;
}

export interface TipContext {
  mode: EditorMode;
  tool: ToolId;
  classic: boolean;
  hasColorSets: boolean;
  layerCount: number;
  hasSelection: boolean;
}

const TIPS: { tip: Tip; when: (c: TipContext) => boolean }[] = [
  { tip: { id: 'colours', text: 'Tap 🎨 Colours to try a new colour set on the whole design.' }, when: (c) => c.hasColorSets },
  { tip: { id: 'fill-part', text: 'Tap a part (front, back, sleeve…) to fill it with your colour.' }, when: (c) => c.tool === 'fill' && c.classic },
  { tip: { id: 'zoom', text: 'Use two fingers to zoom in and move around.' }, when: () => true },
  { tip: { id: 'move', text: 'Tap something to pick it, then drag it. The corner dot changes its size.' }, when: (c) => c.tool === 'select' },
  { tip: { id: 'hold', text: 'Press and hold a picture, shape or text for more options.' }, when: (c) => c.layerCount > 0 && c.tool === 'select' },
  { tip: { id: 'undo', text: 'Made a mistake? ↶ undoes it. Your work saves by itself.' }, when: (c) => c.layerCount > 0 },
];

const KEY = 'af-tips-dismissed';

export function readDismissedTips(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function dismissTip(id: string, dismissed: Set<string>): Set<string> {
  const next = new Set(dismissed).add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]));
  } catch {
    /* preference only */
  }
  return next;
}

/** The first relevant tip the user hasn't dismissed (none in Advanced mode). */
export function currentTip(ctx: TipContext, dismissed: Set<string>): Tip | null {
  if (ctx.mode === 'advanced' || ctx.hasSelection) return null;
  return TIPS.find((t) => !dismissed.has(t.tip.id) && t.when(ctx))?.tip ?? null;
}
