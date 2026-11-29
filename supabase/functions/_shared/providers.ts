import type { AiDesignContext } from './context.ts';
import { AI_FACE_IDS, AI_PART_IDS, OP_LIMITS, PLAN_JSON_SCHEMA } from './opSchema.ts';

/**
 * AI provider abstraction (server side only — API keys never reach the browser).
 * Adapters turn a design request into the provider's HTTP call and pull the raw plan object out of the reply.
 * The caller then validates that object with `validatePlan` before anything is returned to the app.
 */

export type ProviderConfig =
  | { kind: 'anthropic'; apiKey: string; model: string }
  | { kind: 'openai-compatible'; baseUrl: string; apiKey: string; model: string };

export const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-5-5';

/** Reads provider settings from Edge Function secrets. Returns null when AI isn't configured. */
export function readProviderConfig(env: (name: string) => string | undefined): ProviderConfig | null {
  const kind = (env('AI_PROVIDER') ?? 'anthropic').trim().toLowerCase();
  if (kind === 'openai-compatible') {
    const baseUrl = env('OPENAI_COMPAT_BASE_URL')?.trim().replace(/\/+$/, '');
    const apiKey = env('OPENAI_COMPAT_API_KEY')?.trim();
    const model = env('OPENAI_COMPAT_MODEL')?.trim();
    if (!baseUrl || !apiKey || !model || !/^https:\/\//.test(baseUrl)) return null;
    return { kind, baseUrl, apiKey, model };
  }
  if (kind !== 'anthropic') return null;
  const apiKey = env('ANTHROPIC_API_KEY')?.trim();
  if (!apiKey) return null;
  return { kind: 'anthropic', apiKey, model: env('AI_MODEL')?.trim() || DEFAULT_ANTHROPIC_MODEL };
}

export interface DesignRequest {
  prompt: string;
  context: AiDesignContext;
  /** Optional reference picture, already downscaled to ≤512 px by the app. */
  image: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string } | null;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export const SYSTEM_PROMPT = `You are Forge AI, the design assistant inside AvatarForge, a phone app for making Roblox classic clothing.
You edit the user's CURRENT design by returning a small list of structured operations. You never return images.

Rules:
- Change only what the user asked for. Keep everything else. Prefer editing existing layers (setRoleColor, setLayerColor) over adding new ones.
- "Change the main/second/details colour" → setRoleColor when the design has colour groups (palette roles primary/secondary/accent).
- Refer to layers only by the ids given in the design description. Never invent ids.
- Parts ("target"): "canvas" (whole design), ${AI_PART_IDS.join(', ')} (all faces of the torso / right limb / left limb),
  or one face: ${AI_FACE_IDS.join(', ')}. Faces: U top, D bottom, F front, B back, L left side, R right side.
  For a Shirt the limbs are arms (sleeves); for Pants they are legs. A T-shirt only has "canvas".
- Colours are hex like #1a2b3c. Text is at most ${OP_LIMITS.maxTextChars} characters. At most ${OP_LIMITS.maxOps} operations.
- "Make matching pants/shirt" → createMatchingProject with the other clothing type (the app reuses this design's colours).
- Keep designs original and age-appropriate: no brand logos, trademarks, real people, or copyrighted characters; no adult,
  violent or hateful content. If asked for something you can't do, return a single harmless op and explain in the summary.
- Return the plan through the provided tool/JSON format only: { "summary": one short friendly sentence, "ops": [...] }.`;

export function describeDesign(ctx: AiDesignContext): string {
  return JSON.stringify(ctx);
}

function userText(req: DesignRequest): string {
  return `Current design (JSON, layers bottom-to-top):\n${describeDesign(req.context)}\n\nRequest: ${req.prompt}`;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

export function buildAnthropicRequest(cfg: Extract<ProviderConfig, { kind: 'anthropic' }>, req: DesignRequest) {
  const content: unknown[] = [];
  if (req.image) content.push({ type: 'image', source: { type: 'base64', media_type: req.image.mediaType, data: req.image.base64 } });
  content.push({ type: 'text', text: userText(req) });
  return {
    url: 'https://api.anthropic.com/v1/messages',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
    body: {
      model: cfg.model,
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content }],
      tools: [{ name: 'apply_design_plan', description: 'Apply structured edits to the current design.', input_schema: PLAN_JSON_SCHEMA }],
      tool_choice: { type: 'tool', name: 'apply_design_plan' },
    },
  };
}

export function parseAnthropicResponse(json: unknown): unknown {
  const content = (json as { content?: unknown })?.content;
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block && typeof block === 'object' && (block as { type?: unknown }).type === 'tool_use') return (block as { input?: unknown }).input;
    }
  }
  throw new ProviderError('The AI reply did not contain a design plan.', 502);
}

export function buildOpenAiRequest(cfg: Extract<ProviderConfig, { kind: 'openai-compatible' }>, req: DesignRequest) {
  const text = `${userText(req)}\n\nReply with ONLY a JSON object matching this JSON Schema:\n${JSON.stringify(PLAN_JSON_SCHEMA)}`;
  const userContent = req.image
    ? [
        { type: 'text', text },
        { type: 'image_url', image_url: { url: `data:${req.image.mediaType};base64,${req.image.base64}` } },
      ]
    : text;
  return {
    url: `${cfg.baseUrl}/chat/completions`,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
    body: {
      model: cfg.model,
      max_tokens: 2000,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
    },
  };
}

export function parseOpenAiResponse(json: unknown): unknown {
  const choices = (json as { choices?: unknown })?.choices;
  const first = Array.isArray(choices) ? (choices[0] as { message?: { content?: unknown } } | undefined) : undefined;
  const text = first?.message?.content;
  if (typeof text !== 'string') throw new ProviderError('The AI reply did not contain a design plan.', 502);
  // Some models wrap JSON in a code fence.
  const body = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try {
    return JSON.parse(body);
  } catch {
    throw new ProviderError('The AI reply was not valid JSON.', 502);
  }
}

/** Calls the configured provider and returns the raw (unvalidated) plan object. */
export async function callProvider(cfg: ProviderConfig, req: DesignRequest, fetchImpl: FetchLike): Promise<unknown> {
  const built = cfg.kind === 'anthropic' ? buildAnthropicRequest(cfg, req) : buildOpenAiRequest(cfg, req);
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await fetchImpl(built.url, { method: 'POST', headers: built.headers, body: JSON.stringify(built.body) });
  } catch {
    throw new ProviderError('Could not reach the AI service.', 502);
  }
  if (!res.ok) {
    // Never echo provider error bodies to users (they can contain account details); log status only.
    if (res.status === 429) throw new ProviderError('The AI service is busy. Try again in a minute.', 503);
    throw new ProviderError(`The AI service returned an error (${res.status}).`, 502);
  }
  const json = await res.json();
  return cfg.kind === 'anthropic' ? parseAnthropicResponse(json) : parseOpenAiResponse(json);
}
