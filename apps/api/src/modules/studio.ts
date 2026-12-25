import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { searchRequestSchema, studioRequestSchema, type StreamEvent, type UsageKind } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import type { SearchResult, TextEvent } from '../ai/types.ts';
import { aiRateLimit, callContext, consume, release } from '../context.ts';
import { AppError } from '../errors.ts';
import { openStream } from '../sse.ts';
import { linksIn } from '../research/page.ts';
import { research } from '../research/engine.ts';
import { ok } from '../db.ts';
import { studioSystem } from './prompts.ts';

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
    run: (ctx: CallContext, send: (event: StreamEvent) => void) => Promise<AsyncGenerator<TextEvent, unknown> | void>,
  ) {
    const charge = await consume(app, request.user.id, kind);
    const ctx = callContext(request, reply, task);
    const stream = openStream(reply);
    let produced = false;
    try {
      const answer = await run(ctx, (event) => {
        if (event.type !== 'step') produced = true;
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
        if (!produced) await release(app, request.user.id, charge);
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
    if (!await ai.can('text')) throw new AppError(503, 'ai_unavailable');
    const ids = [...new Set(body.attachment_ids)];
    // Named pages and files can be read without a search provider.
    if ((body.depth === 'deep' || (!ids.length && !linksIn(body.query).length)) && !await ai.can('search')) throw new AppError(503, 'ai_unavailable');
    const files = ids.length ? ok(await request.user.db.from('attachments').select('id, name, extracted_text, created_at').in('id', ids)) : [];
    if (files.length !== ids.length) throw new AppError(404, 'not_found');
    if (files.some((f) => !f.extracted_text)) throw new AppError(422, 'file_unreadable');
    await respond(request, reply, 'search', 'search', (ctx, send) => research(app, ctx, {
      query: body.query, depth: body.depth, period: body.period, locale: body.locale,
      files: files.map((f) => ({ id: f.id as string, name: f.name as string, text: f.extracted_text as string, created_at: f.created_at as string })),
    }, send));
  });
}
