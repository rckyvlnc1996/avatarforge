// Supabase Edge Function: POST /functions/v1/ai-design
// Deno runtime. Wires real dependencies into the tested handler in ../_shared/handler.ts.
// Secrets (set with `supabase secrets set`, never in the app): ANTHROPIC_API_KEY, AI_MODEL (optional), or the
// OPENAI_COMPAT_* trio with AI_PROVIDER=openai-compatible. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided
// automatically by Supabase. Optional ALLOWED_ORIGINS (comma-separated) restricts CORS.
// See docs/DEPLOYMENT.md and docs/API.md.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleAiRequest, type CreditStatus, type HandlerDeps } from '../_shared/handler.ts';
import { callProvider, readProviderConfig } from '../_shared/providers.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const env = (name: string) => Deno.env.get(name);
const supabase = createClient(env('SUPABASE_URL') ?? '', env('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

const allowedOrigins = (env('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = allowedOrigins.length === 0 ? '*' : origin && allowedOrigins.includes(origin) ? origin : allowedOrigins[0]!;
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  };
}

const deps: HandlerDeps = {
  provider: readProviderConfig(env),
  async verifyUser(token) {
    const { data, error } = await supabase.auth.getUser(token);
    return error || !data.user ? null : data.user.id;
  },
  async creditStatus(userId): Promise<CreditStatus> {
    const { data, error } = await supabase.rpc('ai_credit_status', { p_user: userId });
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as {
      plan_id: string;
      balance: number;
      monthly_ai_credits: number;
      requests_per_minute: number;
    };
    return { plan: row.plan_id, balance: row.balance, monthlyCredits: row.monthly_ai_credits, requestsPerMinute: row.requests_per_minute };
  },
  async recentRequests(userId, seconds) {
    const since = new Date(Date.now() - seconds * 1000).toISOString();
    const { count, error } = await supabase
      .from('ai_generations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', since);
    if (error) throw error;
    return count ?? 0;
  },
  async consumeCredits(userId, amount) {
    const { data, error } = await supabase.rpc('ai_consume_credits', { p_user: userId, p_amount: amount });
    if (error) throw error;
    return typeof data === 'number' ? data : null;
  },
  async refundCredits(userId, amount) {
    const { error } = await supabase.rpc('ai_refund_credits', { p_user: userId, p_amount: amount });
    if (error) throw error;
  },
  async startGeneration(row) {
    const { data, error } = await supabase
      .from('ai_generations')
      .insert({
        user_id: row.userId,
        project_id: row.projectId,
        provider: row.provider,
        model: row.model,
        prompt: row.prompt,
        credits_used: row.credits,
        status: 'pending',
      })
      .select('id')
      .single();
    if (error) throw error;
    return (data as { id: string }).id;
  },
  async finishGeneration(id, patch) {
    const update: Record<string, unknown> = { status: patch.status };
    if (patch.output) update.output = patch.output;
    if (patch.error) update.error = patch.error.slice(0, 500);
    if (patch.status !== 'succeeded') update.credits_used = 0;
    const { error } = await supabase.from('ai_generations').update(update).eq('id', id);
    if (error) throw error;
  },
  callProvider: (cfg, req) => callProvider(cfg, req, (url, init) => fetch(url, init)),
};

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const headers: Record<string, string | undefined> = { authorization: req.headers.get('authorization') ?? undefined };
  const result = await handleAiRequest({ method: req.method, headers, body }, deps);
  return new Response(JSON.stringify(result.body), { status: result.status, headers: { ...cors, 'content-type': 'application/json' } });
});
