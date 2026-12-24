import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { searchRequestSchema, studioRequestSchema, type StreamEvent, type UsageKind } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import type { SearchResult, TextEvent } from '../ai/types.ts';
import { aiRateLimit, callContext, consume, release } from '../context.ts';
import { AppError } from '../errors.ts';
import { openStream } from '../sse.ts';
import { searchSystem, studioSystem } from './prompts.ts';

const clean = (text: string) => text.replace(/<\/?search_results>/gi, '');

/** Numbers continue from `offset`, so several searches in one answer share one source list. */
export function formatHits(result: SearchResult, offset = 0): string {
  if (!result.hits.length) return '<search_results>No results.</search_results>';
  const list = result.hits.map((h, i) =>
    `[${offset + i + 1}] ${clean(h.title)}\n${h.url}\nPublished: ${h.published_at ?? 'unknown'}\n${clean(h.snippet)}`).join('\n\n');
  return `<search_results>\n${list}${result.notes ? `\n\nNotes from these pages:\n${clean(result.notes)}` : ''}\n</search_results>`;
}

export async function studioRoutes(app: FastifyInstance) {
  const { ai } = app.services;

  /** Runs a one-shot answer as a stream and gives quota back if nothing was produced. */
  async function respond(
    request: FastifyRequest, reply: FastifyReply, task: string, kind: UsageKind,
    run: (ctx: CallContext, send: (event: StreamEvent) => void) => Promise<AsyncGenerator<TextEvent, unknown> | null>,
  ) {
    await consume(app, request.user.id, kind);
    const ctx = callContext(request, reply, task);
    const stream = openStream(reply);
    let produced = false;
    try {
      const answer = await run(ctx, (event) => {
        produced = true;
        stream.send(event);
      });
      if (answer) {
        for await (const event of answer) {
          if (event.type !== 'text') continue;
          produced = true;
          stream.send({ type: 'delta', text: event.text });
        }
      }
      stream.send({ type: 'done', status: 'complete' });
    } catch (error) {
      if (!ctx.signal.aborted) {
        if (!(error instanceof AppError)) request.log.error({ err: error }, `${task} failed`);
        if (!produced) await release(app, request.user.id, kind);
        stream.send({ type: 'error', code: error instanceof AppError ? error.code : 'server_error' });
      }
    }
    stream.close();
  }

  app.post('/studio', aiRateLimit, async (request, reply) => {
    const body = studioRequestSchema.parse(request.body);
    if (!await ai.can('text')) throw new AppError(503, 'ai_unavailable');
    await respond(request, reply, 'studio', 'message', async (ctx) => ai.streamText({
      system: studioSystem(body),
      messages: [{ role: 'user', parts: [{ type: 'text', text: body.input }] }],
      maxTokens: 16_000, effort: 'medium', signal: ctx.signal,
    }, ctx, { tier: 'smart' }));
  });

  app.post('/search', aiRateLimit, async (request, reply) => {
    const body = searchRequestSchema.parse(request.body);
    if (!await ai.can('search') || !await ai.can('text')) throw new AppError(503, 'ai_unavailable');
    await respond(request, reply, 'search', 'search', async (ctx, send) => {
      const result = await ai.search(body.query, ctx);
      send({ type: 'sources', sources: result.hits });
      if (!result.hits.length) return null;
      return ai.streamText({
        system: searchSystem(body.locale, new Date().toISOString().slice(0, 10)),
        messages: [{ role: 'user', parts: [{ type: 'text', text: `${formatHits(result)}\n\nQuestion: ${body.query}` }] }],
        maxTokens: 8000, effort: 'low', signal: ctx.signal,
      }, { ...ctx, task: 'search_summary' }, { tier: 'smart' });
    });
  });
}
