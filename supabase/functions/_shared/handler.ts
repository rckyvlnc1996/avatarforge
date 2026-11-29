import { cleanPrompt, parseContext } from './context.ts';
import { validatePlan, type AiPlan } from './opSchema.ts';
import { ProviderError, type DesignRequest, type ProviderConfig } from './providers.ts';

/**
 * Request handling for the `ai-design` Edge Function, written against injected dependencies so it can be unit-tested
 * without Deno, Supabase or a real AI provider. supabase/functions/ai-design/index.ts wires the real ones in.
 *
 * Contract: see docs/API.md.
 */

export const CREDITS_PER_REQUEST = 1;
/** Base64 of a ≤512 px JPEG is well under this; anything bigger was not prepared by the app. */
export const MAX_IMAGE_BASE64_CHARS = 400_000;

export interface CreditStatus {
  plan: string;
  balance: number;
  monthlyCredits: number;
  requestsPerMinute: number;
}

export interface HandlerDeps {
  provider: ProviderConfig | null;
  /** Verifies the Supabase access token; returns the user id or null. */
  verifyUser(accessToken: string): Promise<string | null>;
  /** Plan + balance (creates the user's credit row on first use). */
  creditStatus(userId: string): Promise<CreditStatus>;
  recentRequests(userId: string, seconds: number): Promise<number>;
  /** Atomically takes credits; returns the new balance, or null if the user doesn't have enough. */
  consumeCredits(userId: string, amount: number): Promise<number | null>;
  refundCredits(userId: string, amount: number): Promise<void>;
  startGeneration(row: { userId: string; projectId: string | null; provider: string; model: string; prompt: string; credits: number }): Promise<string>;
  finishGeneration(id: string, patch: { status: 'succeeded' | 'failed' | 'rejected'; output?: AiPlan; error?: string }): Promise<void>;
  callProvider(cfg: ProviderConfig, req: DesignRequest): Promise<unknown>;
}

export type ErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'bad_request'
  | 'rate_limited'
  | 'no_credits'
  | 'invalid_output'
  | 'provider_error'
  | 'server_error';

export interface HandlerResponse {
  status: number;
  body: { ok: true; plan?: AiPlan; credits: CreditStatus | { balance: number } } | { ok: false; code: ErrorCode; message: string };
}

const err = (status: number, code: ErrorCode, message: string): HandlerResponse => ({ status, body: { ok: false, code, message } });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function bearer(headers: Record<string, string | undefined>): string | null {
  const h = headers['authorization'] ?? headers['Authorization'];
  const m = h ? /^Bearer\s+(.+)$/i.exec(h) : null;
  return m ? m[1]!.trim() : null;
}

function parseImage(raw: unknown): DesignRequest['image'] | 'invalid' {
  if (raw === undefined || raw === null) return null;
  if (!isObj(raw)) return 'invalid';
  const mediaType = raw.mediaType;
  const base64 = raw.base64;
  if (mediaType !== 'image/jpeg' && mediaType !== 'image/png' && mediaType !== 'image/webp') return 'invalid';
  if (typeof base64 !== 'string' || !base64 || base64.length > MAX_IMAGE_BASE64_CHARS || !/^[A-Za-z0-9+/=]+$/.test(base64)) return 'invalid';
  return { mediaType, base64 };
}

export async function handleAiRequest(
  req: { method: string; headers: Record<string, string | undefined>; body: unknown },
  deps: HandlerDeps,
): Promise<HandlerResponse> {
  if (req.method !== 'POST') return err(405, 'bad_request', 'Use POST.');
  const token = bearer(req.headers);
  if (!token) return err(401, 'unauthorized', 'Please sign in to use Forge AI.');
  let userId: string | null;
  try {
    userId = await deps.verifyUser(token);
  } catch {
    userId = null;
  }
  if (!userId) return err(401, 'unauthorized', 'Your sign-in has expired. Please sign in again.');
  if (!isObj(req.body)) return err(400, 'bad_request', 'The request was not understood.');
  const action = req.body.action ?? 'generate';

  let charged = false;
  try {
    if (action === 'status') {
      const credits = await deps.creditStatus(userId);
      return { status: 200, body: { ok: true, credits } };
    }
    if (action !== 'generate') return err(400, 'bad_request', 'Unknown action.');

    if (!deps.provider) return err(503, 'not_configured', 'Forge AI isn’t set up on the server yet.');
    const prompt = cleanPrompt(req.body.prompt);
    if (!prompt) return err(400, 'bad_request', 'Describe the change you want.');
    const context = parseContext(req.body.context);
    if (!context) return err(400, 'bad_request', 'The design description was missing or invalid.');
    const image = parseImage(req.body.image);
    if (image === 'invalid') return err(400, 'bad_request', 'The reference picture is too large or not a supported image.');
    const projectId = typeof req.body.projectId === 'string' ? req.body.projectId.slice(0, 64) : null;

    const status = await deps.creditStatus(userId);
    const recent = await deps.recentRequests(userId, 60);
    if (recent >= status.requestsPerMinute) return err(429, 'rate_limited', 'You’re going a bit fast. Wait a minute and try again.');

    const balance = await deps.consumeCredits(userId, CREDITS_PER_REQUEST);
    if (balance === null) return err(402, 'no_credits', 'You’ve used all your AI credits for now. They refill at the start of next month.');
    charged = true;

    const genId = await deps.startGeneration({
      userId,
      projectId,
      provider: deps.provider.kind,
      model: deps.provider.model,
      prompt,
      credits: CREDITS_PER_REQUEST,
    });
    let raw: unknown;
    try {
      raw = await deps.callProvider(deps.provider, { prompt, context, image });
    } catch (e) {
      charged = false;
      await deps.refundCredits(userId, CREDITS_PER_REQUEST);
      const msg = e instanceof ProviderError ? e.message : 'The AI service failed.';
      await deps.finishGeneration(genId, { status: 'failed', error: msg });
      return err(e instanceof ProviderError && e.status === 503 ? 503 : 502, 'provider_error', `${msg} Your credit was refunded.`);
    }
    const result = validatePlan(raw, { clothingType: context.clothingType, layerIds: context.layers.map((l) => l.id) });
    if (!result.ok) {
      charged = false;
      await deps.refundCredits(userId, CREDITS_PER_REQUEST);
      await deps.finishGeneration(genId, { status: 'rejected', error: result.error });
      return err(422, 'invalid_output', `The AI suggested something AvatarForge can’t apply safely (${result.error}) Your credit was refunded.`);
    }
    await deps.finishGeneration(genId, { status: 'succeeded', output: result.plan });
    return { status: 200, body: { ok: true, plan: result.plan, credits: { balance } } };
  } catch {
    if (charged) await deps.refundCredits(userId, CREDITS_PER_REQUEST).catch(() => undefined);
    // Database or unexpected failure: generic message (details stay in server logs).
    return err(500, 'server_error', 'Something went wrong on the server. Please try again.');
  }
}
