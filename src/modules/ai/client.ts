import type { CreditStatus, ErrorCode } from '../../../supabase/functions/_shared/handler.ts';
import { validatePlan, type AiPlan } from '../../../supabase/functions/_shared/opSchema.ts';
import { readSupabaseConfig, type SupabaseConfig } from '../auth/config';
import type { ProjectDocument } from '../core/schema';
import { buildContext } from './context';

/**
 * Browser side of Forge AI. The app only ever talks to OUR Edge Function (`ai-design`); provider keys live there.
 * Endpoint contract: docs/API.md.
 */

export type AiFailureCode = ErrorCode | 'offline' | 'network';
export type AiResult<T> = { ok: true; value: T } | { ok: false; code: AiFailureCode; message: string };

export function aiEndpoint(config: SupabaseConfig | null = readSupabaseConfig()): string | null {
  return config ? `${config.url.replace(/\/+$/, '')}/functions/v1/ai-design` : null;
}

type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

interface CallOptions {
  endpoint: string;
  token: string;
  anonKey: string;
  fetchImpl?: FetchFn;
  signal?: AbortSignal;
}

const FALLBACK: Record<AiFailureCode, string> = {
  not_configured: 'Forge AI isn’t set up on the server yet.',
  unauthorized: 'Please sign in to use Forge AI.',
  bad_request: 'The request was not understood.',
  rate_limited: 'You’re going a bit fast. Wait a minute and try again.',
  no_credits: 'You’ve used all your AI credits for now.',
  invalid_output: 'The AI suggested something AvatarForge can’t apply safely. Try rephrasing.',
  provider_error: 'The AI service had a problem. Please try again.',
  server_error: 'Something went wrong on the server. Please try again.',
  offline: 'You’re offline. Forge AI needs internet — your design is safe on this device.',
  network: 'Couldn’t reach Forge AI. Check your connection and try again.',
};

async function post(body: unknown, o: CallOptions): Promise<AiResult<Record<string, unknown>>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, code: 'offline', message: FALLBACK.offline };
  let res: Response;
  try {
    res = await (o.fetchImpl ?? fetch)(o.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${o.token}`, apikey: o.anonKey },
      body: JSON.stringify(body),
      signal: o.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    return { ok: false, code: 'network', message: FALLBACK.network };
  }
  let json: Record<string, unknown> | null;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = null;
  }
  if (res.ok && json?.ok === true) return { ok: true, value: json };
  const code = (typeof json?.code === 'string' && json.code in FALLBACK ? json.code : res.status === 404 ? 'not_configured' : 'server_error') as AiFailureCode;
  const message = typeof json?.message === 'string' && json.message ? json.message : FALLBACK[code];
  return { ok: false, code, message };
}

export async function fetchCredits(o: CallOptions): Promise<AiResult<CreditStatus>> {
  const r = await post({ action: 'status' }, o);
  if (!r.ok) return r;
  const c = r.value.credits as Partial<CreditStatus> | undefined;
  if (!c || typeof c.balance !== 'number') return { ok: false, code: 'server_error', message: FALLBACK.server_error };
  return { ok: true, value: { plan: String(c.plan ?? ''), balance: c.balance, monthlyCredits: Number(c.monthlyCredits ?? 0), requestsPerMinute: Number(c.requestsPerMinute ?? 0) } };
}

export interface DesignSuggestion {
  plan: AiPlan;
  balance: number | null;
}

/**
 * Asks Forge AI for changes to `doc`. The plan the server returns is validated AGAIN here against the real design
 * (layer ids, parts), so nothing unexpected can reach the editor even if the server were misconfigured.
 */
export async function requestDesign(
  doc: ProjectDocument,
  prompt: string,
  image: { mediaType: 'image/jpeg'; base64: string } | null,
  o: CallOptions,
): Promise<AiResult<DesignSuggestion>> {
  const r = await post({ action: 'generate', projectId: doc.id, prompt, context: buildContext(doc), image }, o);
  if (!r.ok) return r;
  const checked = validatePlan(r.value.plan, { clothingType: doc.clothingType, layerIds: doc.layers.map((l) => l.id) });
  if (!checked.ok) return { ok: false, code: 'invalid_output', message: `${FALLBACK.invalid_output} (${checked.error})` };
  const balance = (r.value.credits as { balance?: unknown } | undefined)?.balance;
  return { ok: true, value: { plan: checked.plan, balance: typeof balance === 'number' ? balance : null } };
}
