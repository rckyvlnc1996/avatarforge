/**
 * Forge AI design operations — the ONLY thing the AI is allowed to return.
 *
 * The model never sends pixels or a whole new project. It sends a short list of structured edits that the app
 * applies to the editable layers (spec Module 6: "AI must operate through structured project operations").
 *
 * This file is shared by the browser app (src/modules/ai) and the Supabase Edge Function
 * (supabase/functions/ai-design). Keep it dependency-free and free of Deno/DOM globals so both can import it.
 * Region ids are duplicated from src/modules/templates/geometry.ts; a unit test asserts they match.
 */

export const OP_LIMITS = {
  maxOps: 20,
  maxPromptChars: 500,
  maxTextChars: 40,
  maxSummaryChars: 200,
  maxRemoveIds: 50,
} as const;

export const AI_COLOR_ROLES = ['primary', 'secondary', 'accent'] as const;
export type AiColorRole = (typeof AI_COLOR_ROLES)[number];
export const AI_COLOR_PROPS = ['color', 'background', 'from', 'to', 'fill', 'stroke'] as const;
export type AiColorProp = (typeof AI_COLOR_PROPS)[number];
export const AI_PATTERNS = ['stripes', 'checks', 'dots', 'stars', 'zigzag', 'hearts', 'grid'] as const;
export type AiPattern = (typeof AI_PATTERNS)[number];
export const AI_SHAPES = ['rect', 'ellipse', 'star', 'heart', 'triangle', 'diamond'] as const;
export type AiShape = (typeof AI_SHAPES)[number];
export const AI_CLOTHING = ['tshirt', 'shirt', 'pants'] as const;
export type AiClothing = (typeof AI_CLOTHING)[number];
export const AI_STYLES = [
  'streetwear',
  'y2k',
  'cute',
  'minimalist',
  'fantasy',
  'futuristic',
  'sportswear',
  'casual',
  'luxury',
  'anime',
  'illusion',
] as const;
export type AiStyle = (typeof AI_STYLES)[number];

/** Single template faces of the official Shirt/Pants layout (same ids as templates/geometry.ts). */
export const AI_FACE_IDS = [
  'torso-U', 'torso-R', 'torso-F', 'torso-L', 'torso-B', 'torso-D',
  'right-L', 'right-B', 'right-R', 'right-F', 'right-U', 'right-D',
  'left-F', 'left-L', 'left-B', 'left-R', 'left-U', 'left-D',
] as const;
/** Whole parts (every face of the torso / an arm or leg). */
export const AI_PART_IDS = ['part-torso', 'part-right', 'part-left'] as const;
/** Where a new element can go: whole design, a whole part, or one face. A T-shirt only has `canvas`. */
export type AiTarget = 'canvas' | (typeof AI_PART_IDS)[number] | (typeof AI_FACE_IDS)[number];

export function targetsFor(clothing: AiClothing): readonly string[] {
  return clothing === 'tshirt' ? ['canvas'] : ['canvas', ...AI_PART_IDS, ...AI_FACE_IDS];
}

export type DesignOp =
  | { op: 'setRoleColor'; role: AiColorRole; color: string }
  | { op: 'setLayerColor'; layerId: string; prop: AiColorProp | null; color: string }
  | { op: 'setBackground'; color: string | null }
  | { op: 'fillPart'; target: AiTarget; color: string }
  | { op: 'addPattern'; target: AiTarget; pattern: AiPattern; color: string; background: string | null; size: number; angle: number }
  | { op: 'addGradient'; target: AiTarget; from: string; to: string; kind: 'linear' | 'radial'; angle: number }
  | { op: 'addText'; target: AiTarget; text: string; color: string; size: number }
  | { op: 'addShape'; target: AiTarget; shape: AiShape; color: string; scale: number }
  | { op: 'removeLayer'; layerId: string }
  | { op: 'setLayerVisibility'; layerId: string; visible: boolean }
  | { op: 'moveLayer'; layerId: string; to: 'top' | 'bottom' | 'up' | 'down' }
  | { op: 'simplify'; removeLayerIds: string[] }
  | { op: 'createMatchingProject'; clothingType: AiClothing; style: AiStyle | null };

export type OpName = DesignOp['op'];
export const OP_NAMES: readonly OpName[] = [
  'setRoleColor',
  'setLayerColor',
  'setBackground',
  'fillPart',
  'addPattern',
  'addGradient',
  'addText',
  'addShape',
  'removeLayer',
  'setLayerVisibility',
  'moveLayer',
  'simplify',
  'createMatchingProject',
];

export interface AiPlan {
  /** One short sentence describing the change, shown to the user before they apply it. */
  summary: string;
  ops: DesignOp[];
}

/** What the validator needs to know about the project the ops will be applied to. */
export interface ValidationContext {
  clothingType: AiClothing;
  layerIds: readonly string[];
}

export type ValidationResult = { ok: true; plan: AiPlan } | { ok: false; error: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

class OpError extends Error {}
const fail = (msg: string): never => {
  throw new OpError(msg);
};

/** Accepts #rgb or #rrggbb (any case) and returns lowercase #rrggbb. */
export function normalizeColor(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return null;
}

function color(o: Obj, key: string, i: number): string {
  return normalizeColor(o[key]) ?? fail(`Step ${i + 1}: "${key}" must be a colour like #ff8800.`);
}
function optColor(o: Obj, key: string, i: number): string | null {
  if (o[key] === null || o[key] === undefined) return null;
  return color(o, key, i);
}
function oneOf<T extends string>(o: Obj, key: string, options: readonly T[], i: number, fallback?: T): T {
  const v = o[key];
  if ((v === undefined || v === null) && fallback !== undefined) return fallback;
  if (typeof v === 'string' && (options as readonly string[]).includes(v)) return v as T;
  return fail(`Step ${i + 1}: "${key}" must be one of ${options.join(', ')}.`);
}
function num(o: Obj, key: string, lo: number, hi: number, fallback: number): number {
  const v = o[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return clamp(v, lo, hi);
}
function layerId(o: Obj, key: string, ctx: ValidationContext, i: number): string {
  const v = o[key];
  if (typeof v !== 'string' || !ctx.layerIds.includes(v)) fail(`Step ${i + 1}: refers to a layer that isn't in this design.`);
  return v as string;
}
function target(o: Obj, ctx: ValidationContext, i: number): AiTarget {
  const v = o.target ?? 'canvas';
  if (typeof v !== 'string' || !targetsFor(ctx.clothingType).includes(v)) fail(`Step ${i + 1}: "${String(v)}" isn't a part of this clothing type.`);
  return v as AiTarget;
}
function cleanText(v: unknown, max: number): string {
  // Strip control characters; keep it to one short line.
  return typeof v === 'string' ? v.replace(CONTROL_CHARS, ' ').trim().slice(0, max) : '';
}

function validateOp(raw: unknown, ctx: ValidationContext, i: number): DesignOp {
  if (!isObj(raw)) return fail(`Step ${i + 1} is not an object.`);
  const name = raw.op;
  switch (name) {
    case 'setRoleColor':
      return { op: name, role: oneOf(raw, 'role', AI_COLOR_ROLES, i), color: color(raw, 'color', i) };
    case 'setLayerColor': {
      const prop = raw.prop === undefined || raw.prop === null ? null : oneOf(raw, 'prop', AI_COLOR_PROPS, i);
      return { op: name, layerId: layerId(raw, 'layerId', ctx, i), prop, color: color(raw, 'color', i) };
    }
    case 'setBackground':
      return { op: name, color: optColor(raw, 'color', i) };
    case 'fillPart':
      return { op: name, target: target(raw, ctx, i), color: color(raw, 'color', i) };
    case 'addPattern':
      return {
        op: name,
        target: target(raw, ctx, i),
        pattern: oneOf(raw, 'pattern', AI_PATTERNS, i),
        color: color(raw, 'color', i),
        background: optColor(raw, 'background', i),
        size: Math.round(num(raw, 'size', 8, 128, 32)),
        angle: Math.round(num(raw, 'angle', -180, 180, 0)),
      };
    case 'addGradient':
      return {
        op: name,
        target: target(raw, ctx, i),
        from: color(raw, 'from', i),
        to: color(raw, 'to', i),
        kind: oneOf(raw, 'kind', ['linear', 'radial'] as const, i, 'linear'),
        angle: Math.round(num(raw, 'angle', -180, 180, 90)),
      };
    case 'addText': {
      const text = cleanText(raw.text, OP_LIMITS.maxTextChars);
      if (!text) fail(`Step ${i + 1}: text is empty.`);
      return { op: name, target: target(raw, ctx, i), text, color: color(raw, 'color', i), size: Math.round(num(raw, 'size', 8, 120, 32)) };
    }
    case 'addShape':
      return {
        op: name,
        target: target(raw, ctx, i),
        shape: oneOf(raw, 'shape', AI_SHAPES, i),
        color: color(raw, 'color', i),
        scale: Math.round(num(raw, 'scale', 0.1, 1, 0.5) * 100) / 100,
      };
    case 'removeLayer':
      return { op: name, layerId: layerId(raw, 'layerId', ctx, i) };
    case 'setLayerVisibility':
      if (typeof raw.visible !== 'boolean') fail(`Step ${i + 1}: "visible" must be true or false.`);
      return { op: name, layerId: layerId(raw, 'layerId', ctx, i), visible: raw.visible as boolean };
    case 'moveLayer':
      return { op: name, layerId: layerId(raw, 'layerId', ctx, i), to: oneOf(raw, 'to', ['top', 'bottom', 'up', 'down'] as const, i) };
    case 'simplify': {
      const ids = raw.removeLayerIds;
      if (!Array.isArray(ids) || ids.length === 0) fail(`Step ${i + 1}: "removeLayerIds" must list at least one layer.`);
      const list = ids as unknown[];
      if (list.length > OP_LIMITS.maxRemoveIds) fail(`Step ${i + 1}: too many layers to remove at once.`);
      const out = list.map((id) => layerId({ id }, 'id', ctx, i));
      return { op: name, removeLayerIds: [...new Set(out)] };
    }
    case 'createMatchingProject': {
      const clothingType = oneOf(raw, 'clothingType', AI_CLOTHING, i);
      if (clothingType === ctx.clothingType) fail(`Step ${i + 1}: a matching item must be a different clothing type.`);
      const style = raw.style === undefined || raw.style === null ? null : oneOf(raw, 'style', AI_STYLES, i);
      return { op: name, clothingType, style };
    }
    default:
      return fail(`Step ${i + 1}: "${String(name)}" is not a supported change.`);
  }
}

/**
 * Strictly validates a model response. Any unknown operation, unknown layer id or wrong part rejects the WHOLE plan,
 * so a confused model can never half-apply a change. Numbers are clamped to safe ranges.
 */
export function validatePlan(raw: unknown, ctx: ValidationContext): ValidationResult {
  try {
    if (!isObj(raw)) fail('The AI response was not in the expected format.');
    const obj = raw as Obj;
    if (!Array.isArray(obj.ops)) fail('The AI response has no list of changes.');
    const opsRaw = obj.ops as unknown[];
    if (opsRaw.length === 0) fail('The AI didn’t suggest any changes. Try describing what you want differently.');
    if (opsRaw.length > OP_LIMITS.maxOps) fail(`The AI suggested too many changes at once (max ${OP_LIMITS.maxOps}).`);
    const ops = opsRaw.map((op, i) => validateOp(op, ctx, i));
    if (ops.filter((o) => o.op === 'createMatchingProject').length > 1) fail('Only one matching item can be made at a time.');
    const summary = cleanText(obj.summary, OP_LIMITS.maxSummaryChars) || 'Suggested changes';
    return { ok: true, plan: { summary, ops } };
  } catch (e) {
    if (e instanceof OpError) return { ok: false, error: e.message };
    throw e;
  }
}

const colorSchema = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
const targetSchema = { type: 'string', description: 'canvas, part-torso|part-right|part-left, or a face id like torso-F' };

/** JSON Schema given to the model (tool input / response format). The validator above is the real gate. */
export const PLAN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'ops'],
  properties: {
    summary: { type: 'string', maxLength: OP_LIMITS.maxSummaryChars },
    ops: {
      type: 'array',
      maxItems: OP_LIMITS.maxOps,
      items: {
        anyOf: [
          { type: 'object', required: ['op', 'role', 'color'], properties: { op: { const: 'setRoleColor' }, role: { enum: AI_COLOR_ROLES }, color: colorSchema } },
          {
            type: 'object',
            required: ['op', 'layerId', 'color'],
            properties: { op: { const: 'setLayerColor' }, layerId: { type: 'string' }, prop: { enum: [...AI_COLOR_PROPS, null] }, color: colorSchema },
          },
          { type: 'object', required: ['op', 'color'], properties: { op: { const: 'setBackground' }, color: { anyOf: [colorSchema, { type: 'null' }] } } },
          { type: 'object', required: ['op', 'target', 'color'], properties: { op: { const: 'fillPart' }, target: targetSchema, color: colorSchema } },
          {
            type: 'object',
            required: ['op', 'target', 'pattern', 'color'],
            properties: {
              op: { const: 'addPattern' },
              target: targetSchema,
              pattern: { enum: AI_PATTERNS },
              color: colorSchema,
              background: { anyOf: [colorSchema, { type: 'null' }] },
              size: { type: 'number', minimum: 8, maximum: 128 },
              angle: { type: 'number', minimum: -180, maximum: 180 },
            },
          },
          {
            type: 'object',
            required: ['op', 'target', 'from', 'to'],
            properties: {
              op: { const: 'addGradient' },
              target: targetSchema,
              from: colorSchema,
              to: colorSchema,
              kind: { enum: ['linear', 'radial'] },
              angle: { type: 'number' },
            },
          },
          {
            type: 'object',
            required: ['op', 'target', 'text', 'color'],
            properties: { op: { const: 'addText' }, target: targetSchema, text: { type: 'string', maxLength: OP_LIMITS.maxTextChars }, color: colorSchema, size: { type: 'number' } },
          },
          {
            type: 'object',
            required: ['op', 'target', 'shape', 'color'],
            properties: { op: { const: 'addShape' }, target: targetSchema, shape: { enum: AI_SHAPES }, color: colorSchema, scale: { type: 'number', minimum: 0.1, maximum: 1 } },
          },
          { type: 'object', required: ['op', 'layerId'], properties: { op: { const: 'removeLayer' }, layerId: { type: 'string' } } },
          { type: 'object', required: ['op', 'layerId', 'visible'], properties: { op: { const: 'setLayerVisibility' }, layerId: { type: 'string' }, visible: { type: 'boolean' } } },
          { type: 'object', required: ['op', 'layerId', 'to'], properties: { op: { const: 'moveLayer' }, layerId: { type: 'string' }, to: { enum: ['top', 'bottom', 'up', 'down'] } } },
          { type: 'object', required: ['op', 'removeLayerIds'], properties: { op: { const: 'simplify' }, removeLayerIds: { type: 'array', items: { type: 'string' } } } },
          {
            type: 'object',
            required: ['op', 'clothingType'],
            properties: { op: { const: 'createMatchingProject' }, clothingType: { enum: AI_CLOTHING }, style: { enum: [...AI_STYLES, null] } },
          },
        ],
      },
    },
  },
} as const;

/** ASCII control characters (stripped from any text the model or user sends). */
// eslint-disable-next-line no-control-regex
export const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
