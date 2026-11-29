import { describe, expect, it, vi } from 'vitest';
import { cleanPrompt, parseContext } from '../../../supabase/functions/_shared/context.ts';
import { handleAiRequest, type HandlerDeps } from '../../../supabase/functions/_shared/handler.ts';
import {
  buildAnthropicRequest,
  buildOpenAiRequest,
  callProvider,
  parseOpenAiResponse,
  ProviderError,
  readProviderConfig,
  type DesignRequest,
} from '../../../supabase/functions/_shared/providers.ts';

const ctx = { clothingType: 'shirt', background: '#ffffff', palette: { primary: '#000000' }, layers: [{ id: 'L1', type: 'fill', name: 'Body', visible: true, colors: { color: '#000000' }, roles: { color: 'primary' }, part: 'torso-F' }] };
const request: DesignRequest = { prompt: 'make it red', context: parseContext(ctx)!, image: null };

describe('parseContext / cleanPrompt', () => {
  it('keeps the expected shape and drops junk', () => {
    const parsed = parseContext({ ...ctx, extra: 'x', layers: [...ctx.layers, { id: 5 }, { id: 'L2', type: 'text', name: 'x'.repeat(200), colors: { color: 'nope', fill: '#abc' }, roles: { color: 'boss' } }] });
    expect(parsed?.layers).toHaveLength(2);
    expect(parsed?.layers[1]).toMatchObject({ id: 'L2', colors: { fill: '#aabbcc' } });
    expect(parsed?.layers[1]!.name.length).toBe(40);
    expect(parsed?.layers[1]!.roles).toBeUndefined();
    expect(parseContext({ clothingType: 'hat' })).toBeNull();
    expect(cleanPrompt('  hi\u0000 ')).toBe('hi');
    expect(cleanPrompt('x'.repeat(900))).toHaveLength(500);
  });
});

describe('provider config and adapters', () => {
  it('reads secrets; null when missing', () => {
    expect(readProviderConfig(() => undefined)).toBeNull();
    expect(readProviderConfig((n) => ({ ANTHROPIC_API_KEY: 'k' })[n])).toEqual({ kind: 'anthropic', apiKey: 'k', model: 'claude-sonnet-5-5' });
    expect(readProviderConfig((n) => ({ ANTHROPIC_API_KEY: 'k', AI_MODEL: 'm' })[n])).toMatchObject({ model: 'm' });
    const env: Record<string, string> = { AI_PROVIDER: 'openai-compatible', OPENAI_COMPAT_BASE_URL: 'https://x.example/v1/', OPENAI_COMPAT_API_KEY: 'k', OPENAI_COMPAT_MODEL: 'm' };
    expect(readProviderConfig((n) => env[n])).toEqual({ kind: 'openai-compatible', baseUrl: 'https://x.example/v1', apiKey: 'k', model: 'm' });
    expect(readProviderConfig((n) => ({ ...env, OPENAI_COMPAT_BASE_URL: 'http://insecure' })[n])).toBeNull();
  });

  it('builds an Anthropic tool-use request with the image first', () => {
    const r = buildAnthropicRequest({ kind: 'anthropic', apiKey: 'k', model: 'm' }, { ...request, image: { mediaType: 'image/jpeg', base64: 'AAAA' } });
    expect(r.headers['x-api-key']).toBe('k');
    expect(r.body.tool_choice).toEqual({ type: 'tool', name: 'apply_design_plan' });
    const content = r.body.messages[0]!.content as { type: string }[];
    expect(content.map((c) => c.type)).toEqual(['image', 'text']);
  });

  it('builds an OpenAI-compatible request', () => {
    const r = buildOpenAiRequest({ kind: 'openai-compatible', baseUrl: 'https://x', apiKey: 'k', model: 'm' }, request);
    expect(r.url).toBe('https://x/chat/completions');
    expect(r.headers.authorization).toBe('Bearer k');
  });

  it('parses responses and maps errors', async () => {
    const ok = (json: unknown) => vi.fn(async () => ({ ok: true, status: 200, json: async () => json, text: async () => '' }));
    const plan = { summary: 's', ops: [] };
    await expect(callProvider({ kind: 'anthropic', apiKey: 'k', model: 'm' }, request, ok({ content: [{ type: 'text', text: 'hi' }, { type: 'tool_use', input: plan }] }))).resolves.toEqual(plan);
    await expect(callProvider({ kind: 'anthropic', apiKey: 'k', model: 'm' }, request, ok({ content: [] }))).rejects.toBeInstanceOf(ProviderError);
    expect(parseOpenAiResponse({ choices: [{ message: { content: '```json\n{"summary":"s","ops":[]}\n```' } }] })).toEqual(plan);
    expect(() => parseOpenAiResponse({ choices: [{ message: { content: 'not json' } }] })).toThrow(ProviderError);
    const busy = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}), text: async () => 'secret account detail' }));
    await expect(callProvider({ kind: 'anthropic', apiKey: 'k', model: 'm' }, request, busy)).rejects.toMatchObject({ status: 503 });
    const down = vi.fn(async () => {
      throw new Error('dns');
    });
    await expect(callProvider({ kind: 'anthropic', apiKey: 'k', model: 'm' }, request, down)).rejects.toMatchObject({ status: 502 });
  });
});

function makeDeps(over: Partial<HandlerDeps> = {}) {
  const calls = { refunds: 0, finished: [] as string[] };
  const deps: HandlerDeps = {
    provider: { kind: 'anthropic', apiKey: 'k', model: 'm' },
    verifyUser: async (t) => (t === 'good' ? 'user-1' : null),
    creditStatus: async () => ({ plan: 'free', balance: 5, monthlyCredits: 20, requestsPerMinute: 5 }),
    recentRequests: async () => 0,
    consumeCredits: async () => 4,
    refundCredits: async () => {
      calls.refunds += 1;
    },
    startGeneration: async () => 'gen-1',
    finishGeneration: async (_id, p) => {
      calls.finished.push(p.status);
    },
    callProvider: async () => ({ summary: 'Red body', ops: [{ op: 'setLayerColor', layerId: 'L1', color: '#ff0000' }] }),
    ...over,
  };
  return { deps, calls };
}
const post = (body: unknown, token = 'good') => ({ method: 'POST', headers: { authorization: `Bearer ${token}` }, body });

describe('handleAiRequest', () => {
  it('returns a validated plan and the new balance', async () => {
    const { deps, calls } = makeDeps();
    const r = await handleAiRequest(post({ prompt: 'red', context: ctx }), deps);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, plan: { summary: 'Red body' }, credits: { balance: 4 } });
    expect(calls.finished).toEqual(['succeeded']);
  });

  it('requires a valid sign-in', async () => {
    const { deps } = makeDeps();
    expect((await handleAiRequest(post({}, 'bad'), deps)).status).toBe(401);
    expect((await handleAiRequest({ method: 'POST', headers: {}, body: {} }, deps)).status).toBe(401);
  });

  it('reports credit status', async () => {
    const { deps } = makeDeps();
    expect((await handleAiRequest(post({ action: 'status' }), deps)).body).toMatchObject({ ok: true, credits: { balance: 5, plan: 'free' } });
  });

  it('says plainly when AI is not configured', async () => {
    const { deps } = makeDeps({ provider: null });
    expect((await handleAiRequest(post({ prompt: 'x', context: ctx }), deps)).body).toMatchObject({ ok: false, code: 'not_configured' });
  });

  it('validates input', async () => {
    const { deps } = makeDeps();
    expect((await handleAiRequest(post({ prompt: '', context: ctx }), deps)).status).toBe(400);
    expect((await handleAiRequest(post({ prompt: 'x', context: { clothingType: 'hat' } }), deps)).status).toBe(400);
    expect((await handleAiRequest(post({ prompt: 'x', context: ctx, image: { mediaType: 'image/gif', base64: 'AA' } }), deps)).status).toBe(400);
  });

  it('rate-limits and checks credits before calling the provider', async () => {
    const provider = vi.fn();
    const limited = makeDeps({ recentRequests: async () => 5, callProvider: provider });
    expect((await handleAiRequest(post({ prompt: 'x', context: ctx }), limited.deps)).body).toMatchObject({ code: 'rate_limited' });
    const broke = makeDeps({ consumeCredits: async () => null, callProvider: provider });
    expect((await handleAiRequest(post({ prompt: 'x', context: ctx }), broke.deps)).status).toBe(402);
    expect(provider).not.toHaveBeenCalled();
  });

  it('refunds when the provider fails or returns an invalid plan', async () => {
    const failing = makeDeps({
      callProvider: async () => {
        throw new ProviderError('busy', 503);
      },
    });
    expect((await handleAiRequest(post({ prompt: 'x', context: ctx }), failing.deps)).body).toMatchObject({ code: 'provider_error' });
    expect(failing.calls).toEqual({ refunds: 1, finished: ['failed'] });

    const invalid = makeDeps({ callProvider: async () => ({ ops: [{ op: 'removeLayer', layerId: 'not-in-design' }] }) });
    expect((await handleAiRequest(post({ prompt: 'x', context: ctx }), invalid.deps)).status).toBe(422);
    expect(invalid.calls).toEqual({ refunds: 1, finished: ['rejected'] });

    const dbDown = makeDeps({
      startGeneration: async () => {
        throw new Error('db');
      },
    });
    const r = await handleAiRequest(post({ prompt: 'x', context: ctx }), dbDown.deps);
    expect(r.body).toMatchObject({ code: 'server_error' });
    expect(dbDown.calls.refunds).toBe(1);
  });
});
