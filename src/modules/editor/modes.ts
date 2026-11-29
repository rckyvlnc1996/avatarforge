import { TOOLS, type ToolInfo, type ToolLevel } from './tools';

/**
 * Editor modes (spec §5). Modes only change which controls are shown; every mode edits the same project data.
 * - guided: the beginner default — a few tools, colour sets, tips.
 * - quick: adds shapes, eraser and the layers list for fast changes.
 * - advanced: every tool and exact numbers.
 */
export type EditorMode = 'guided' | 'quick' | 'advanced';

export const EDITOR_MODES: { id: EditorMode; label: string; description: string }[] = [
  { id: 'guided', label: 'Guided', description: 'A few simple tools and tips. Best for your first designs.' },
  { id: 'quick', label: 'Quick Edit', description: 'Change colours, swap patterns, move things and add text fast.' },
  { id: 'advanced', label: 'Advanced', description: 'Every tool, layers and exact sizes.' },
];

const MODE_KEY = 'af-editor-mode';
/** Older builds stored a yes/no "more tools" preference. */
const LEGACY_ADVANCED_KEY = 'af-editor-advanced';

export function isEditorMode(v: unknown): v is EditorMode {
  return v === 'guided' || v === 'quick' || v === 'advanced';
}

/** The saved mode for this device/user. New users start in Guided. */
export function readEditorMode(): EditorMode {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (isEditorMode(saved)) return saved;
    if (localStorage.getItem(LEGACY_ADVANCED_KEY) === '1') return 'advanced';
  } catch {
    /* storage unavailable: fall through */
  }
  return 'guided';
}

export function writeEditorMode(mode: EditorMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* preference only */
  }
}

const RANK: Record<ToolLevel, number> = { guided: 0, basic: 1, advanced: 2 };
const MODE_RANK: Record<EditorMode, number> = { guided: 0, quick: 1, advanced: 2 };

export function toolsForMode(mode: EditorMode): ToolInfo[] {
  return TOOLS.filter((t) => RANK[t.level] <= MODE_RANK[mode]);
}

export function modeShowsTool(mode: EditorMode, level: ToolLevel): boolean {
  return RANK[level] <= MODE_RANK[mode];
}

/** What extra panels each mode offers. */
export function modeFeatures(mode: EditorMode) {
  return {
    layers: mode !== 'guided',
    exactNumbers: mode === 'advanced',
    tips: mode !== 'advanced',
  };
}
