/**
 * Tool registry. `level` lets Guided / Quick Edit modes (Milestone 4) show only beginner tools without a
 * separate project format: every mode edits the same layers.
 */
export type ToolId = 'select' | 'brush' | 'pencil' | 'eraser' | 'fill' | 'eyedropper' | 'line' | 'rect' | 'ellipse' | 'text';
/** The simplest editor mode a tool appears in: 'guided' tools show everywhere, 'basic' from Quick Edit up. */
export type ToolLevel = 'guided' | 'basic' | 'advanced';

export interface ToolInfo {
  id: ToolId;
  label: string;
  icon: string;
  level: ToolLevel;
  hint: string;
}

export const TOOLS: ToolInfo[] = [
  { id: 'select', label: 'Move', icon: '✋', level: 'guided', hint: 'Tap something to select it. Drag to move, use the corner dot to resize and the top dot to rotate. One finger on empty space pans; two fingers zoom.' },
  { id: 'brush', label: 'Brush', icon: '🖌️', level: 'guided', hint: 'Draw smooth strokes. Each drawing goes on its own layer.' },
  { id: 'fill', label: 'Fill', icon: '🪣', level: 'guided', hint: 'Colour a whole part, a connected area, or the whole design.' },
  { id: 'text', label: 'Text', icon: '🔤', level: 'guided', hint: 'Tap where the text should go.' },
  { id: 'rect', label: 'Box', icon: '⬛', level: 'basic', hint: 'Drag to draw a rectangle.' },
  { id: 'ellipse', label: 'Circle', icon: '⚫', level: 'basic', hint: 'Drag to draw a circle or oval.' },
  { id: 'eraser', label: 'Eraser', icon: '🧽', level: 'basic', hint: 'Erases on the selected drawing layer only. Shapes, text and images are removed by deleting their layer.' },
  { id: 'line', label: 'Line', icon: '📏', level: 'advanced', hint: 'Drag to draw a straight line.' },
  { id: 'pencil', label: 'Pencil', icon: '✏️', level: 'advanced', hint: 'Crisp, pixel-sharp strokes for small details.' },
  { id: 'eyedropper', label: 'Pick colour', icon: '💧', level: 'advanced', hint: 'Tap the design to pick up a colour.' },
];

export function toolInfo(id: ToolId): ToolInfo {
  return TOOLS.find((t) => t.id === id) ?? TOOLS[0]!;
}

export const PALETTE = [
  '#000000', '#ffffff', '#9ca3af', '#4b5563',
  '#ef4444', '#f97316', '#facc15', '#84cc16',
  '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6',
  '#6366f1', '#8b5cf6', '#d946ef', '#ec4899',
  '#7f1d1d', '#78350f', '#14532d', '#1e3a8a',
  '#fde68a', '#fbcfe8', '#bae6fd', '#d9f99d',
];

export function isHexColor(v: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
}

/** Normalises #abc → #aabbcc (lowercase). Returns null for invalid input. */
export function normalizeHex(v: string): string | null {
  const t = v.trim().toLowerCase();
  const withHash = t.startsWith('#') ? t : `#${t}`;
  if (!isHexColor(withHash)) return null;
  if (withHash.length === 4) return `#${withHash.slice(1).split('').map((c) => c + c).join('')}`;
  return withHash;
}
