import type { FastifyBaseLogger } from 'fastify';
import type { Period, Voice } from '@whsto/core';
import type { Line } from '../media/audio.ts';
import type { Config } from '../config.ts';
import { ok, type Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { createAnthropic } from './providers/anthropic.ts';
import { createCloudflare } from './providers/cloudflare.ts';
import { createGeminiVideo } from './providers/gemini-video.ts';
import { createGeminiVoice } from './providers/gemini-voice.ts';
import { createMock } from './providers/mock.ts';
import { createOpenAi } from './providers/openai.ts';
import { createTavily } from './providers/tavily.ts';
import {
  AiError, type Capability, type ImageCall, type ProviderAdapter, type Route, type SearchResult, type TextEvent, type TextRequest, type TokenUsage, type VideoCall,
} from './types.ts';

const CATALOG_TTL = 60_000;
/** Longest silence allowed from a provider before moving on. Models may think for a while first. */
const IDLE_TIMEOUT = 90_000;
/** A model that just failed is tried last for this long. */
const COOLDOWN = 3 * 60_000;

/** Adding a provider: write an adapter, register it here, add its rows to ai_model_catalog. */
export function createAdapters(config: Config): Map<string, ProviderAdapter> {
  const adapters: ProviderAdapter[] = [];
  if (config.AI_MOCK) adapters.push(createMock());
  else {
    if (config.ANTHROPIC_API_KEY) adapters.push(createAnthropic(config.ANTHROPIC_API_KEY));
    if (config.OPENAI_API_KEY) adapters.push(createOpenAi(config.OPENAI_API_KEY, { baseURL: config.OPENAI_BASE_URL }));
    // Free plans are often full or slow. The next model answers sooner than a retry or a long wait would.
    const free = { retries: 0, patience: 12_000 };
    if (config.GEMINI_API_KEY) {
      adapters.push({
        ...createOpenAi(config.GEMINI_API_KEY, { id: 'gemini', baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/', ...free, effort: true }),
        video: createGeminiVideo(config.GEMINI_API_KEY),
        speak: createGeminiVoice(config.GEMINI_API_KEY),
      });
    }
    if (config.GROQ_API_KEY) {
      adapters.push(createOpenAi(config.GROQ_API_KEY, {
        id: 'groq', baseURL: 'https://api.groq.com/openai/v1', ...free, maxTokens: 4000,
      }));
    }
    if (config.OPENROUTER_API_KEY) {
      adapters.push(createOpenAi(config.OPENROUTER_API_KEY, {
        id: 'openrouter', baseURL: 'https://openrouter.ai/api/v1', ...free, maxTokens: 8000,
      }));
    }
    if (config.CLOUDFLARE_API_TOKEN && config.CLOUDFLARE_ACCOUNT_ID) adapters.push(createCloudflare(config.CLOUDFLARE_API_TOKEN, config.CLOUDFLARE_ACCOUNT_ID));
    if (config.TAVILY_API_KEY) adapters.push(createTavily(config.TAVILY_API_KEY));
  }
  return new Map(adapters.map((a) => [a.id, a]));
}

const METHODS: Partial<Record<Capability, keyof ProviderAdapter>> = {
  text: 'streamText', stt: 'transcribe', tts: 'speak', embeddings: 'embed', search: 'search', image: 'image', video: 'video',
};
const mockRoute = (capability: Capability, tier: Route['tier']): Route => ({
  provider: 'mock', model: 'simulator', capability, tier, vision: true, priority: 0,
  inputUsd: 0, outputUsd: 0, cachedUsd: 0, unitUsd: 0, billing: 'free', strengths: [], minRank: 0,
});
export const mockCatalog: Route[] = [
  mockRoute('text', 'smart'), mockRoute('text', 'fast'), mockRoute('stt', 'smart'), mockRoute('tts', 'smart'), mockRoute('search', 'smart'), mockRoute('image', 'smart'), mockRoute('video', 'smart'),
];

export interface CallContext { userId: string; task: string; signal: AbortSignal }
interface Needs { strength?: string; tier?: Route['tier']; vision?: boolean; pdf?: boolean; transparent?: boolean; timed?: boolean }

/** What a call produced or read, when tokens do not say it. */
interface Sound { data: Buffer; name: string; mime: string; seconds?: number }
interface Made { unit: 'image' | 'video_second' | 'audio_second' | 'speech_char' | 'search'; units: number }
const listened = (seconds?: number): Made | undefined => (seconds ? { unit: 'audio_second', units: Math.round(seconds * 100) / 100 } : undefined);

export function costOf(route: Route, usage: TokenUsage): number {
  return (usage.input * route.inputUsd + usage.output * route.outputUsd + usage.cached * route.cachedUsd) / 1e6 + route.unitUsd;
}

/**
 * The order in which models are tried: working ones first, then those that suit the job.
 * What the best of them costs decides the rest: a free start stays free, whatever fails.
 */
export function order(routes: Route[], isResting: (r: Route) => boolean, strength?: string): Route[] {
  const awake = [...routes.filter((r) => !isResting(r)), ...routes.filter(isResting)];
  const kept = awake[0]?.billing === 'free' ? awake.filter((r) => r.billing === 'free') : awake;
  if (!strength) return kept;
  const suits = (r: Route) => !isResting(r) && r.strengths.includes(strength) && r.billing === kept[0]!.billing;
  return [...kept.filter(suits), ...kept.filter((r) => !suits(r))];
}

export class AiRouter {
  private readonly db: Db;
  private readonly adapters: Map<string, ProviderAdapter>;
  private readonly log: FastifyBaseLogger;
  private readonly resting = new Map<string, number>();
  private catalog: { routes: Route[]; at: number } | null = null;

  constructor(db: Db, adapters: Map<string, ProviderAdapter>, log: FastifyBaseLogger) {
    this.db = db;
    this.adapters = adapters;
    this.log = log;
  }

  isResting(r: { provider: string; model: string }) {
    return (this.resting.get(`${r.provider}/${r.model}`) ?? 0) > Date.now();
  }
  private rest(r: Route) {
    this.resting.set(`${r.provider}/${r.model}`, Date.now() + COOLDOWN);
  }
  /** Makes an administrator's change take effect at once on this instance. */
  forgetCatalog() {
    this.catalog = null;
  }
  adapter(id: string) {
    return this.adapters.get(id);
  }
  /** Asks one model for one word. Used by administrators, so it ignores the catalogue, but it is recorded and counts. */
  async test(route: Route, ctx: CallContext): Promise<{ ok: boolean; latency_ms: number; error: string | null }> {
    const usage: TokenUsage = { input: 0, output: 0, cached: 0 };
    const startedAt = Date.now();
    let error: Error | null = null;
    try {
      const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(30_000)]);
      let text = '';
      for await (const e of this.adapters.get(route.provider)!.streamText!(route.model, {
        system: 'Reply with the single word: ready', messages: [{ role: 'user', parts: [{ type: 'text', text: 'Are you ready?' }] }], maxTokens: 1000, effort: 'low', signal,
      }, usage)) if (e.type === 'text') text += e.text;
      if (!text.trim()) error = new Error('empty answer');
    } catch (e) {
      error = e as Error;
    }
    await this.record(route, ctx, usage, startedAt, error);
    if (error) this.rest(route);
    else this.resting.delete(`${route.provider}/${route.model}`);
    return { ok: !error, latency_ms: Date.now() - startedAt, error: error ? error.message.slice(0, 300) : null };
  }

  get isMock() {
    return this.adapters.has('mock');
  }

  private async loadCatalog(): Promise<Route[]> {
    if (this.isMock) return mockCatalog;
    if (this.catalog && Date.now() - this.catalog.at < CATALOG_TTL) return this.catalog.routes;
    try {
      const rows = ok(await this.db.from('ai_model_catalog').select('*, ai_providers!inner(enabled)')
        .eq('enabled', true).eq('ai_providers.enabled', true).order('priority'));
      const routes = rows.map((r): Route => ({
        provider: r.provider_id, model: r.model, capability: r.capability, tier: r.tier, vision: r.vision, priority: r.priority,
        inputUsd: Number(r.input_usd_per_mtok), outputUsd: Number(r.output_usd_per_mtok),
        cachedUsd: Number(r.cached_usd_per_mtok), unitUsd: Number(r.unit_usd), billing: r.billing, strengths: r.strengths ?? [], minRank: r.min_rank ?? 0,
      }));
      this.catalog = { routes, at: Date.now() };
      return routes;
    } catch (error) {
      if (!this.catalog) throw error;
      this.log.warn({ err: error }, 'model catalog refresh failed, using the previous one');
      return this.catalog.routes;
    }
  }

  /** Usable routes, best first. If a tier has none, any model that can do the job will serve. */
  async routes(capability: Capability, needs: Needs = {}): Promise<Route[]> {
    const usable = (await this.loadCatalog()).filter((r) => {
      const adapter = this.adapters.get(r.provider);
      return r.capability === capability && !!METHODS[capability] && !!adapter?.[METHODS[capability]] &&
        (!needs.vision || r.vision) && (!needs.pdf || !!adapter.nativePdf) && (!needs.transparent || !!adapter.transparent) && (!needs.timed || !!adapter.timed?.(r.model));
    }).sort((a, b) => a.priority - b.priority);
    if (!needs.tier) return usable;
    return [...usable.filter((r) => r.tier === needs.tier), ...usable.filter((r) => r.tier !== needs.tier)];
  }

  async can(capability: Capability, needs: Needs = {}) {
    return (await this.routes(capability, needs)).length > 0;
  }

  private async select(capability: Capability, ctx: CallContext, needs: Needs = {}): Promise<Route[]> {
    const all = await this.routes(capability, needs);
    if (!all.length) throw new AppError(503, 'ai_unavailable');
    // Some models may be kept for a plan. Asked only when there are any, as today there are none.
    const rank = all.some((r) => r.minRank > 0) ? Number((await this.db.rpc('plan_rank', { p_user: ctx.userId }).throwOnError()).data) : 0;
    const routes = all.filter((r) => r.minRank <= rank);
    if (!routes.length) throw new AppError(403, 'plan_needed');
    const [spend, settings] = await Promise.all([
      this.db.rpc('ai_spend_today'),
      this.db.from('app_settings').select('key, value').in('key', ['daily_budget_usd', 'paid_models']),
    ]);
    const setting = new Map(ok(settings).map((s) => [s.key as string, s.value as unknown]));
    if (Number(ok(spend)) >= Number(setting.get('daily_budget_usd') ?? 0)) throw new AppError(503, 'budget');
    const isResting = (r: Route) => this.isResting(r);
    const allowed = order(setting.get('paid_models') === false ? routes.filter((r) => r.billing === 'free') : routes, isResting, needs.strength);
    if (!allowed.length) throw new AppError(503, 'ai_unavailable');
    return allowed;
  }

  private async record(route: Route, ctx: CallContext, usage: TokenUsage, startedAt: number, error: unknown, made?: Made) {
    const aborted = ctx.signal.aborted;
    const used = usage.input + usage.output + usage.cached > 0;
    const { error: dbError } = await this.db.from('usage_records').insert({
      user_id: ctx.userId, task: ctx.task, provider: route.provider, model: route.model,
      status: aborted ? 'aborted' : error ? 'error' : 'ok',
      error_code: error && !aborted ? (error instanceof AiError ? error.code : (error as Error).name) : null,
      input_tokens: usage.input, output_tokens: usage.output, cached_tokens: usage.cached,
      cost_usd: error && !used ? 0 : costOf(route, usage),
      latency_ms: Date.now() - startedAt,
      ...(made && !error ? made : {}),
    });
    if (dbError) this.log.error({ err: dbError }, 'could not record AI usage');
  }

  /**
   * Streams an answer from the best route, moving to the next one if it fails before producing
   * anything. After output or a tool call the failure is final: a restart would repeat them.
   */
  async *streamText(request: TextRequest, ctx: CallContext, needs: Needs = {}): AsyncGenerator<TextEvent, Route> {
    const routes = await this.select('text', ctx, {
      ...needs,
      vision: needs.vision || request.messages.some((m) => m.parts.some((p) => p.type === 'image')),
    });
    let failure: unknown;
    for (const [position, route] of routes.entries()) {
      const adapter = this.adapters.get(route.provider)!;
      const firstWait = position < routes.length - 1 ? adapter.patience ?? IDLE_TIMEOUT : IDLE_TIMEOUT;
      const usage: TokenUsage = { input: 0, output: 0, cached: 0 };
      const startedAt = Date.now();
      const idle = new AbortController();
      let timer = setTimeout(() => idle.abort(new Error('provider timed out')), firstWait);
      let started = false;
      let error: unknown = null;
      let finished = false;
      try {
        const stream = adapter.streamText!(route.model, {
          ...request, signal: AbortSignal.any([ctx.signal, idle.signal]),
        }, usage);
        for await (const event of stream) {
          clearTimeout(timer);
          started = true;
          yield event;
          timer = setTimeout(() => idle.abort(new Error('provider timed out')), IDLE_TIMEOUT);
        }
        finished = true;
        return route;
      } catch (e) {
        finished = true;
        error = e;
      } finally {
        clearTimeout(timer);
        // `finished` stays false when the consumer stops reading.
        await this.record(route, ctx, usage, startedAt, finished ? error : new Error('abandoned'));
      }
      if (ctx.signal.aborted) throw error;
      failure = error;
      this.log.warn({ err: error, provider: route.provider, model: route.model, task: ctx.task }, 'AI provider failed');
      if (error instanceof AiError && error.code === 'ai_refused') break;
      this.rest(route);
      if (started) break;
    }
    throw failure instanceof AiError ? new AppError(502, failure.code) : new AppError(502, 'ai_failed');
  }

  /** Collects a short answer, for titles and structured extraction. */
  async text(request: Omit<TextRequest, 'signal'>, ctx: CallContext, needs: Needs = {}): Promise<string> {
    let out = '';
    for await (const event of this.streamText({ ...request, signal: ctx.signal }, ctx, needs)) {
      if (event.type === 'text') out += event.text;
    }
    return out;
  }

  private async once<T>(capability: Capability, ctx: CallContext, call: (a: ProviderAdapter, r: Route, u: TokenUsage) => Promise<T>, needs: Needs = {}, made?: Made): Promise<T> {
    let code: 'ai_failed' | 'ai_quota' = 'ai_failed';
    for (const route of await this.select(capability, ctx, needs)) {
      const usage: TokenUsage = { input: 0, output: 0, cached: 0 };
      const startedAt = Date.now();
      try {
        const result = await call(this.adapters.get(route.provider)!, route, usage);
        await this.record(route, ctx, usage, startedAt, null, made);
        return result;
      } catch (error) {
        await this.record(route, ctx, usage, startedAt, error);
        if (ctx.signal.aborted) throw error;
        this.log.warn({ err: error, provider: route.provider, task: ctx.task }, 'AI provider failed');
        if (error instanceof AiError && error.code === 'ai_refused') throw new AppError(502, 'ai_refused');
        if (error instanceof AiError && error.code === 'ai_quota') code = 'ai_quota';
        this.rest(route);
      }
    }
    throw new AppError(502, code);
  }

  transcribe(audio: Sound, ctx: CallContext): Promise<string> {
    return this.once('stt', ctx, (a, r) => a.transcribe!(r.model, audio, ctx.signal), {}, listened(audio.seconds));
  }
  /** `english` turns the request into English for models that need it. */
  image(call: ImageCall, english: () => Promise<string>, ctx: CallContext): Promise<{ data: Buffer; route: Route }> {
    return this.once('image', ctx, async (a, r, u) => ({
      data: await a.image!(r.model, a.englishOnly ? { ...call, prompt: await english() } : call, u, ctx.signal), route: r,
    }), { vision: call.images.length > 0, transparent: call.transparent }, { unit: 'image', units: 1 });
  }
  video(call: VideoCall, ctx: CallContext): Promise<{ data: Buffer; route: Route }> {
    return this.once('video', ctx, async (a, r, u) => ({ data: await a.video!(r.model, call, u, ctx.signal), route: r }), { vision: call.image !== null }, { unit: 'video_second', units: call.seconds });
  }
  subtitles(audio: Sound, ctx: CallContext): Promise<{ lines: Line[]; route: Route }> {
    return this.once('stt', ctx, async (a, r) => ({ lines: await a.transcribeTimed!(r.model, audio, ctx.signal), route: r }), { timed: true }, listened(audio.seconds));
  }
  speak(text: string, voice: Voice, ctx: CallContext): Promise<{ data: Buffer; mime: string; route: Route }> {
    return this.once('tts', ctx, async (a, r, u) => ({ ...await a.speak!(r.model, text, voice, u, ctx.signal), route: r }), {}, { unit: 'speech_char', units: text.length });
  }
  embed(texts: string[], ctx: CallContext): Promise<number[][]> {
    return this.once('embeddings', ctx, (a, r, u) => a.embed!(r.model, texts, u, ctx.signal));
  }
  search(query: string, ctx: CallContext, period: Period = 'any'): Promise<SearchResult> {
    return this.once('search', ctx, (a, r, u) => a.search!(r.model, query, u, ctx.signal, period), {}, { unit: 'search', units: 1 });
  }
}
