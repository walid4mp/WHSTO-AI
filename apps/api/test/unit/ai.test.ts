import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOpenAi } from '../../src/ai/providers/openai.ts';
import { AiRouter, costOf } from '../../src/ai/router.ts';
import { AiError, type ProviderAdapter, type TextRequest } from '../../src/ai/types.ts';
import type { Db } from '../../src/db.ts';

/** Just enough of the database client for the router. */
function fakeDb(options: { spend?: number; paid?: boolean; catalog?: Record<string, object> } = {}) {
  const records: Record<string, unknown>[] = [];
  const row = (provider_id: string, priority: number, extra = {}) => ({
    provider_id, model: `${provider_id}-model`, capability: 'text', tier: 'smart', vision: true, priority,
    input_usd_per_mtok: '2', output_usd_per_mtok: '10', cached_usd_per_mtok: '0.2', unit_usd: '0', billing: 'paid', strengths: [], ...extra, ...options.catalog?.[provider_id],
  });
  const catalog = [row('second', 20), row('first', 10), row('blind', 5, { vision: false, tier: 'fast' })];
  const db = {
    rpc: async () => ({ data: options.spend ?? 0, error: null }),
    from: (table: string) => {
      if (table === 'usage_records') return { insert: async (r: Record<string, unknown>) => { records.push(r); return { error: null }; } };
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq']) chain[m] = () => chain;
      chain.order = async () => ({ data: catalog, error: null });
      chain.in = async () => ({ data: [{ key: 'daily_budget_usd', value: 10 }, { key: 'paid_models', value: options.paid ?? true }], error: null });
      return chain;
    },
  } as unknown as Db;
  return { db, records };
}
const adapter = (id: string, run: NonNullable<ProviderAdapter['streamText']>): ProviderAdapter => ({ id, streamText: run });
const says = (id: string, text: string) => adapter(id, async function* (_m, _r, usage) {
  usage.input += 1000;
  usage.output += 100;
  yield { type: 'text', text };
});
// eslint-disable-next-line require-yield -- fails before producing anything
const fails = (id: string, error: Error = new Error('down')) => adapter(id, async function* () { throw error; });
const router = (db: Db, ...list: ProviderAdapter[]) => new AiRouter(db, new Map(list.map((a) => [a.id, a])), pino({ level: 'silent' }));
const request = (signal = new AbortController().signal): TextRequest =>
  ({ system: 's', messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }], maxTokens: 10, signal });
const ctx = (signal = new AbortController().signal) => ({ userId: 'u', task: 'chat', signal });

describe('AI router', () => {
  it('uses the best route and records tokens and cost', async () => {
    const { db, records } = fakeDb();
    expect(await router(db, says('first', 'one'), says('second', 'two')).text(request(), ctx(), { tier: 'smart' })).toBe('one');
    expect(records).toMatchObject([{ provider: 'first', status: 'ok', input_tokens: 1000, output_tokens: 100, cost_usd: 0.003 }]);
  });
  it('falls back when the first provider is down', async () => {
    const { db, records } = fakeDb();
    expect(await router(db, fails('first'), says('second', 'two')).text(request(), ctx(), { tier: 'smart' })).toBe('two');
    expect(records.map((r) => [r.provider, r.status])).toEqual([['first', 'error'], ['second', 'ok']]);
  });
  it('never moves a free request to a paid model', async () => {
    const { db, records } = fakeDb({ catalog: { first: { billing: 'free' } } });
    await expect(router(db, fails('first'), says('second', 'paid')).text(request(), ctx(), { tier: 'smart' })).rejects.toMatchObject({ code: 'ai_failed' });
    expect(records.map((r) => r.provider)).toEqual(['first']);
    // Nor for a model that suits the job better.
    const better = fakeDb({ catalog: { first: { billing: 'free' }, second: { strengths: ['coding'] } } });
    expect(await router(better.db, says('first', 'free'), says('second', 'paid')).text(request(), ctx(), { tier: 'smart', strength: 'coding' })).toBe('free');
  });
  it('uses only free models when paid ones are switched off', async () => {
    const { db } = fakeDb({ paid: false, catalog: { second: { billing: 'free' } } });
    expect(await router(db, says('first', 'paid'), says('second', 'free')).text(request(), ctx(), { tier: 'smart' })).toBe('free');
    await expect(router(fakeDb({ paid: false }).db, says('first', 'paid')).text(request(), ctx())).rejects.toMatchObject({ code: 'ai_unavailable' });
  });
  it('prefers a model that suits the job, unless it just failed', async () => {
    const { db } = fakeDb({ catalog: { second: { strengths: ['coding'] } } });
    const ai = router(db, says('first', 'one'), says('second', 'two'));
    expect(await ai.text(request(), ctx(), { tier: 'smart', strength: 'coding' })).toBe('two');
    expect(await ai.text(request(), ctx(), { tier: 'smart', strength: 'creative' })).toBe('one');
    const tired = router(db, says('first', 'one'), fails('second'));
    expect(await tired.text(request(), ctx(), { tier: 'smart', strength: 'coding' })).toBe('one');
    expect(await tired.text(request(), ctx(), { tier: 'smart', strength: 'coding' })).toBe('one');
  });
  it('does not restart an answer that already began', async () => {
    const { db } = fakeDb();
    const half = adapter('first', async function* () { yield { type: 'text', text: 'ha' }; throw new Error('cut'); });
    const second = vi.fn();
    await expect(router(db, half, adapter('second', second)).text(request(), ctx(), { tier: 'smart' })).rejects.toMatchObject({ code: 'ai_failed' });
    expect(second).not.toHaveBeenCalled();
  });
  it('does not shop a refusal around', async () => {
    const { db } = fakeDb();
    await expect(router(db, fails('first', new AiError('ai_refused')), says('second', 'two')).text(request(), ctx(), { tier: 'smart' }))
      .rejects.toMatchObject({ code: 'ai_refused' });
  });
  it('sends images only to models that can see', async () => {
    const { db } = fakeDb();
    const ai = router(db, says('blind', 'no'), says('first', 'yes'));
    const image = { ...request(), messages: [{ role: 'user' as const, parts: [{ type: 'image' as const, mime: 'image/png', data: Buffer.from('') }] }] };
    expect(await ai.text(image, ctx(), { tier: 'fast' })).toBe('yes');
    expect(await ai.text(request(), ctx(), { tier: 'fast' })).toBe('no');
  });
  it('stops at the daily budget and when nothing is configured', async () => {
    await expect(router(fakeDb({ spend: 10 }).db, says('first', 'x')).text(request(), ctx())).rejects.toMatchObject({ code: 'budget' });
    await expect(router(fakeDb().db).text(request(), ctx())).rejects.toMatchObject({ code: 'ai_unavailable' });
  });
  it('records a stopped answer', async () => {
    const { db, records } = fakeDb();
    const controller = new AbortController();
    const slow = adapter('first', async function* (_m, r, usage) {
      usage.output += 5;
      yield { type: 'text', text: 'a' };
      controller.abort();
      r.signal.throwIfAborted();
    });
    await expect(router(db, slow).text(request(), ctx(controller.signal))).rejects.toThrow();
    expect(records).toMatchObject([{ status: 'aborted', output_tokens: 5 }]);
  });
  it('leaves a silent provider early and tries it last for a while', async () => {
    vi.useFakeTimers();
    try {
      const { db, records } = fakeDb();
      const silent = adapter('first', async function* (_m, r) {
        await new Promise((_, reject) => { r.signal.addEventListener('abort', () => reject(r.signal.reason)); });
        yield { type: 'text', text: '' };
      });
      const ai = router(db, { ...silent, patience: 1000 }, says('second', 'ok'));
      const answer = ai.text(request(), ctx());
      await vi.advanceTimersByTimeAsync(1001);
      expect(await answer).toBe('ok');
      expect(await ai.text(request(), ctx())).toBe('ok');
      expect(records.map((r) => r.provider)).toEqual(['first', 'second', 'second']);
    } finally {
      vi.useRealTimers();
    }
  });
  it('prices cached input separately', () => {
    const route = { inputUsd: 4, outputUsd: 20, cachedUsd: 0.2, unitUsd: 0.01 } as Parameters<typeof costOf>[0];
    expect(costOf(route, { input: 1e6, output: 1e6, cached: 1e6 })).toBeCloseTo(24.21);
  });
});

/** The real SDK talking to a local server, to check the wire format we produce and read. */
describe('OpenAI-compatible adapter', () => {
  let server: Server | undefined;
  afterEach(() => server?.close());
  const serve = async (replies: unknown[][]) => {
    const bodies: Record<string, never>[] = [];
    const read = async (req: IncomingMessage) => { let s = ''; for await (const c of req) s += c; return JSON.parse(s); };
    server = createServer(async (req, res) => {
      bodies.push(await read(req));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const chunk of replies.shift() ?? []) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      res.end('data: [DONE]\n\n');
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bodies };
  };
  const choice = (delta: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason }] });

  it('runs tools split across chunks, then finishes the answer', async () => {
    const { url, bodies } = await serve([
      [
        choice({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'create_task', arguments: '{"ti' } }] }),
        choice({ tool_calls: [{ index: 0, function: { arguments: 'tle":"x"}' } }] }),
        choice({}, 'tool_calls'),
        { choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 4 } } },
      ],
      [choice({ content: 'Ready' }), choice({}, 'stop'), { choices: [], usage: { prompt_tokens: 5, completion_tokens: 1 } }],
    ]);
    const onTool = vi.fn(async () => 'shown');
    const usage = { input: 0, output: 0, cached: 0 };
    const events = [];
    const stream = createOpenAi('key', { baseURL: url }).streamText!('m', {
      ...request(), tools: [{ name: 'create_task', description: 'd', schema: { properties: {} } }], onTool,
    }, usage);
    for await (const e of stream) events.push(e);
    expect(onTool).toHaveBeenCalledWith('create_task', { title: 'x' });
    expect(events).toEqual([{ type: 'tool', name: 'create_task' }, { type: 'text', text: 'Ready' }]);
    expect(usage).toEqual({ input: 11, output: 3, cached: 4 });
    expect((bodies[1] as unknown as { messages: object[] }).messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'shown' });
  });
  it('handles Gemini: signed parallel calls, running totals and an ordinary stop', async () => {
    const extra = { google: { thought_signature: 'sig' } };
    const total = (completion_tokens: number) => ({ usage: { prompt_tokens: 10, completion_tokens } });
    const { url, bodies } = await serve([
      [
        { ...choice({ tool_calls: [{ index: 0, id: 'a', function: { name: 'one', arguments: '{"n":1}' }, extra_content: extra }] }), ...total(3) },
        { ...choice({ tool_calls: [{ index: 0, id: 'b', function: { name: 'two', arguments: '{"n":2}' } }] }, 'stop'), ...total(5) },
      ],
      [{ ...choice({ content: 'Done' }, 'stop'), ...total(1) }],
    ]);
    const onTool = vi.fn(async () => 'shown');
    const usage = { input: 0, output: 0, cached: 0 };
    const gemini = createOpenAi('key', { id: 'gemini', baseURL: url, effort: true, maxTokens: 50 });
    const tool = (name: string) => ({ name, description: 'd', schema: { properties: {} } });
    let text = '';
    for await (const e of gemini.streamText!('m', { ...request(), maxTokens: 900, effort: 'low', tools: [tool('one'), tool('two')], onTool }, usage)) {
      if (e.type === 'text') text += e.text;
    }
    expect(text).toBe('Done');
    expect(onTool.mock.calls).toEqual([['one', { n: 1 }], ['two', { n: 2 }]]);
    expect(usage).toEqual({ input: 20, output: 6, cached: 0 });
    expect(bodies[0]).toMatchObject({ max_tokens: 50, reasoning_effort: 'low' });
    const replay = (bodies[1] as unknown as { messages: { tool_calls?: object[] }[] }).messages.find((m) => m.tool_calls)!;
    expect(replay.tool_calls).toEqual([
      { id: 'a', type: 'function', function: { name: 'one', arguments: '{"n":1}' }, extra_content: extra },
      { id: 'b', type: 'function', function: { name: 'two', arguments: '{"n":2}' } },
    ]);
  });
});

describe('Tavily adapter', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('limits questions about a period to it, and widens an empty search', async () => {
    const { createTavily, periodOf } = await import('../../src/ai/providers/tavily.ts');
    expect(['أخبار التقنية هذا الأسبوع', 'weather today', 'les actualités', 'history of Algeria'].map(periodOf))
      .toEqual(['week', 'day', 'month', undefined]);
    const bodies: { time_range?: string }[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { time_range?: string };
      bodies.push(body);
      const results = body.time_range ? [] : [{ title: 't', url: 'https://x.test', content: 'c', published_date: '2026-04-01' }];
      return new Response(JSON.stringify({ results }));
    });
    const { hits } = await createTavily('k').search!('basic', 'news this week', { input: 0, output: 0, cached: 0 }, new AbortController().signal);
    expect(bodies.map((b) => b.time_range)).toEqual(['week', undefined]);
    expect(hits).toEqual([{ title: 't', url: 'https://x.test', snippet: 'c', published_at: '2026-04-01' }]);
  });
});

describe('Anthropic adapter', () => {
  let server: Server | undefined;
  afterEach(() => {
    server?.close();
    vi.unstubAllEnvs();
  });
  it('replays the tool turn unchanged and reads refusals', async () => {
    const { createAnthropic } = await import('../../src/ai/providers/anthropic.ts');
    const turn = (blocks: { block: object; delta?: object }[], stop_reason: string) => [
      { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 4, cache_creation_input_tokens: 0 } } },
      ...blocks.flatMap(({ block, delta }, index) => [
        { type: 'content_block_start', index, content_block: block },
        ...(delta ? [{ type: 'content_block_delta', index, delta }] : []),
        { type: 'content_block_stop', index },
      ]),
      { type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 7 } },
      { type: 'message_stop' },
    ];
    const replies = [
      turn([
        { block: { type: 'thinking', thinking: '', signature: '' }, delta: { type: 'signature_delta', signature: 'sig' } },
        { block: { type: 'tool_use', id: 't1', name: 'create_task', input: {} }, delta: { type: 'input_json_delta', partial_json: '{"title":"x"}' } },
      ], 'tool_use'),
      turn([{ block: { type: 'text', text: '' }, delta: { type: 'text_delta', text: 'Ready' } }], 'end_turn'),
      turn([], 'refusal'),
    ];
    const bodies: { messages: { role: string; content: Record<string, unknown>[] }[]; fallbacks?: string }[] = [];
    server = createServer(async (req, res) => {
      let s = '';
      for await (const c of req) s += c;
      bodies.push(JSON.parse(s));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const e of replies.shift()!) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
      res.end();
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);

    const provider = createAnthropic('key');
    const usage = { input: 0, output: 0, cached: 0 };
    const events = [];
    const onTool = vi.fn(async () => 'shown');
    const tools = [{ name: 'create_task', description: 'd', schema: { properties: {} } }];
    for await (const e of provider.streamText!('claude-opus-5-6', { ...request(), tools, onTool }, usage)) events.push(e);
    expect(events).toEqual([{ type: 'tool', name: 'create_task' }, { type: 'text', text: 'Ready' }]);
    expect(onTool).toHaveBeenCalledWith('create_task', { title: 'x' });
    expect(usage).toEqual({ input: 20, output: 14, cached: 8 });
    expect(bodies[0]!.fallbacks).toBe('default');
    expect(bodies[1]!.messages.at(-2)!.content).toMatchObject([{ type: 'thinking', signature: 'sig' }, { type: 'tool_use', id: 't1', input: { title: 'x' } }]);
    expect(bodies[1]!.messages.at(-1)).toMatchObject({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'shown' }] });
    await expect(async () => {
      for await (const _ of provider.streamText!('claude-haiku-5-5', request(), usage)) void _;
    }).rejects.toMatchObject({ code: 'ai_refused' });
    expect(bodies[2]).not.toHaveProperty('fallbacks');
  });
});
