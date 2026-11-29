import { AI_CLOTHING, AI_COLOR_ROLES, CONTROL_CHARS, normalizeColor, OP_LIMITS, type AiClothing, type AiColorRole } from './opSchema.ts';

/**
 * The compact, text-only description of a design that is sent to the AI (no image pixels).
 * Built in the browser by src/modules/ai/context.ts and re-checked on the server by `parseContext`.
 */
export interface AiLayerSummary {
  id: string;
  type: string;
  name: string;
  visible: boolean;
  /** Colour properties of the layer, e.g. { color: '#112233' } or { from, to }. */
  colors: Record<string, string>;
  /** Which colour property follows which palette role, when the layer belongs to a colour group. */
  roles?: Record<string, AiColorRole>;
  /** Template part the layer sits on or is clipped to (e.g. torso-F), if known. */
  part?: string | null;
  /** Short extra detail: pattern kind, shape kind or (truncated) text. */
  detail?: string;
}

export interface AiDesignContext {
  clothingType: AiClothing;
  background: string | null;
  palette: Partial<Record<AiColorRole, string>>;
  /** Bottom-to-top. */
  layers: AiLayerSummary[];
}

export const CONTEXT_LIMITS = { maxLayers: 80, maxNameChars: 40, maxDetailChars: 40, maxIdChars: 64 } as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const short = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(CONTROL_CHARS, ' ').slice(0, max) : '');

/** Server-side: accepts only the expected shape, drops anything else, caps sizes. Returns null if unusable. */
export function parseContext(raw: unknown): AiDesignContext | null {
  if (!isObj(raw)) return null;
  if (!(AI_CLOTHING as readonly unknown[]).includes(raw.clothingType)) return null;
  const palette: Partial<Record<AiColorRole, string>> = {};
  if (isObj(raw.palette)) {
    for (const role of AI_COLOR_ROLES) {
      const c = normalizeColor(raw.palette[role]);
      if (c) palette[role] = c;
    }
  }
  const layersRaw = Array.isArray(raw.layers) ? raw.layers.slice(0, CONTEXT_LIMITS.maxLayers) : [];
  const layers: AiLayerSummary[] = [];
  for (const l of layersRaw) {
    if (!isObj(l) || typeof l.id !== 'string' || !l.id || l.id.length > CONTEXT_LIMITS.maxIdChars) continue;
    const colors: Record<string, string> = {};
    if (isObj(l.colors)) {
      for (const [k, v] of Object.entries(l.colors)) {
        const c = normalizeColor(v);
        if (c && k.length <= 12) colors[k] = c;
      }
    }
    const summary: AiLayerSummary = {
      id: l.id,
      type: short(l.type, 12),
      name: short(l.name, CONTEXT_LIMITS.maxNameChars),
      visible: l.visible !== false,
      colors,
    };
    if (isObj(l.roles)) {
      const roles: Record<string, AiColorRole> = {};
      for (const [k, v] of Object.entries(l.roles)) if ((AI_COLOR_ROLES as readonly unknown[]).includes(v) && k.length <= 12) roles[k] = v as AiColorRole;
      if (Object.keys(roles).length) summary.roles = roles;
    }
    if (typeof l.part === 'string') summary.part = short(l.part, 16);
    if (typeof l.detail === 'string' && l.detail) summary.detail = short(l.detail, CONTEXT_LIMITS.maxDetailChars);
    layers.push(summary);
  }
  return { clothingType: raw.clothingType as AiClothing, background: normalizeColor(raw.background), palette, layers };
}

/** Prompt text the user typed: trimmed, control characters removed, length-limited. Empty string = invalid. */
export function cleanPrompt(raw: unknown): string {
  return short(raw, OP_LIMITS.maxPromptChars).trim();
}
