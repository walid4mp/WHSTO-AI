import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { localeSchema, timezoneSchema, type ActionProposal, type Conversation, type Locale, type Message } from '@whsto/core';
import { aiRateLimit, callContext, consume, release } from '../context.ts';
import type { CallContext } from '../ai/router.ts';
import { ok } from '../db.ts';
import { notFound } from '../errors.ts';
import { page } from '../paging.ts';
import { propose, toPayload } from './action-tools.ts';
import { MESSAGE_COLUMNS, withRelations } from './history.ts';
import { extractSchema, extractSystem } from './prompts.ts';

const params = z.object({ id: z.uuid() });
const before = z.iso.datetime({ offset: true }).optional();
export const extractBody = z.strictObject({ timezone: timezoneSchema, locale: localeSchema });

const extracted = z.object({
  items: z.array(z.object({
    kind: z.enum(['task', 'reminder']), title: z.string(), notes: z.string(), when: z.string().nullable(), priority: z.string(),
  })).max(30),
});

/** Finds tasks in text and stores them as proposals for the user to approve. */
export async function extractTasks(app: FastifyInstance, ctx: CallContext, text: string, options: {
  timezone: string; locale: Locale; origin: 'chat' | 'file'; conversationId?: string;
}): Promise<ActionProposal[]> {
  const { ai, admin } = app.services;
  const now = DateTime.now().setZone(options.timezone).toFormat('cccc yyyy-MM-dd HH:mm');
  const charge = await consume(app, ctx.userId, 'message');
  let answer: string;
  try {
    answer = await ai.text({
      system: extractSystem(now, options.timezone, options.locale),
      messages: [{ role: 'user', parts: [{ type: 'text', text }] }],
      maxTokens: 8000, effort: 'low', jsonSchema: extractSchema,
    }, ctx, { tier: 'fast' });
  } catch (error) {
    await release(app, ctx.userId, charge);
    throw error;
  }
  const { items } = extracted.parse(JSON.parse(answer));
  const proposals: ActionProposal[] = [];
  for (const item of items.slice(0, 12)) {
    const reminder = item.kind === 'reminder' && item.when;
    try {
      const payload = reminder
        ? toPayload('create_reminder', { title: item.title.slice(0, 200), when: item.when }, options.timezone)
        : toPayload('create_task', { title: item.title.slice(0, 200), notes: item.notes.slice(0, 4000), due: item.when, priority: item.priority }, options.timezone);
      proposals.push(await propose(admin, {
        user_id: ctx.userId, type: reminder ? 'create_reminder' : 'create_task', payload,
        origin: options.origin, conversation_id: options.conversationId ?? null,
      }));
    } catch (error) {
      // One malformed item, such as a date already past, should not lose the others.
      app.log.debug({ err: error }, 'skipped an extracted item');
    }
  }
  return proposals;
}

export async function conversationRoutes(app: FastifyInstance) {
  const { admin } = app.services;

  app.get('/conversations', async ({ user, query }) => {
    const input = z.object({ q: z.string().trim().max(200).optional(), before }).parse(query);
    if (input.q) return { items: ok(await user.db.rpc('search_conversations', { p_query: input.q })), next: null };
    return page<Conversation>(user.db.from('conversations').select('id, title, created_at, updated_at'), 'updated_at', 30, input.before);
  });

  app.get('/conversations/:id/messages', async (request) => {
    const { id } = params.parse(request.params);
    const input = z.object({ before }).parse(request.query);
    const { db } = request.user;
    const conversation = ok(await db.from('conversations').select('id, title, created_at, updated_at').eq('id', id).single());
    const result = await page<Message>(db.from('messages').select(MESSAGE_COLUMNS).eq('conversation_id', id), 'created_at', 40, input.before);
    return { conversation, items: await withRelations(db, result.items, admin), next: result.next };
  });

  app.patch('/conversations/:id', async (request) => {
    const { id } = params.parse(request.params);
    const { title } = z.strictObject({ title: z.string().trim().min(1).max(160) }).parse(request.body);
    return ok(await request.user.db.from('conversations').update({ title }).eq('id', id).select('id, title, created_at, updated_at').single());
  });

  app.delete('/conversations/:id', async (request, reply) => {
    const { id } = params.parse(request.params);
    if (!ok(await request.user.db.from('conversations').delete().eq('id', id).select('id')).length) throw notFound();
    return reply.status(204).send();
  });

  app.post('/conversations/:id/tasks', aiRateLimit, async (request, reply) => {
    const { id } = params.parse(request.params);
    const body = extractBody.parse(request.body);
    const { db } = request.user;
    ok(await db.from('conversations').select('id').eq('id', id).single());
    const rows = ok(await db.from('messages').select('role, content').eq('conversation_id', id).order('created_at', { ascending: false }).limit(60));
    const text = rows.reverse().map((m) => `${m.role}: ${m.content}`).join('\n\n').slice(-60_000);
    if (!text.trim()) return [];
    return extractTasks(app, callContext(request, reply, 'extract'), text, { ...body, origin: 'chat', conversationId: id });
  });
}
