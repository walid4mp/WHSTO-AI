import type { FastifyInstance } from 'fastify';
import { characterOrder, chatRequestSchema, orderReply, randomReaction, reactionPlan, reactionReply, readCharacter, type ActionType, type Conversation, type Locale, type Message, type Mode, type Source } from '@whsto/core';
import { aiRateLimit, callContext, consume, release } from '../context.ts';
import { ok } from '../db.ts';
import { AppError } from '../errors.ts';
import { openStream } from '../sse.ts';
import { actionTools, propose, toPayload } from './action-tools.ts';
import { buildHistory } from './history.ts';
import { chatSystem, TITLE_SYSTEM } from './prompts.ts';
import { citationFilter } from '../research/citations.ts';
import { readingTools } from './chat-tools.ts';
import { pictureMaker, pictureTool } from './picture-tool.ts';

const MAX_OUTPUT = 16_000;
const MAX_PROPOSALS = 8;
const CONVERSATION = 'id, title, created_at, updated_at';

/** For a model that starts a picture and says nothing. */
const ON_ITS_WAY: Record<Locale, string> = { ar: 'الصورة قيد الإنشاء.', en: 'Your picture is being made.', fr: 'Votre image est en cours de création.' };

const MODE = {
  fast: { tier: 'fast', effort: 'low' }, balanced: { tier: 'smart', effort: 'medium' }, smart: { tier: 'smart', effort: 'high' },
  research: { tier: 'smart', effort: 'high' }, creative: { tier: 'smart', effort: 'medium' }, coding: { tier: 'smart', effort: 'high' },
  voice: { tier: 'smart', effort: 'low' },
} as const satisfies Record<Mode | 'voice', { tier: 'fast' | 'smart'; effort: 'low' | 'medium' | 'high' }>;

export async function chatRoutes(app: FastifyInstance) {
  const { admin, ai } = app.services;

  app.post('/chat', aiRateLimit, async (request, reply) => {
    const body = chatRequestSchema.parse(request.body);
    const { user } = request;
    const { db } = user;
    const way = MODE[body.voice ? 'voice' : body.mode];
    const search = body.search || body.mode === 'research';

    // An emoji or an order for the character needs no AI model, so it costs nothing and always works.
    const forCharacter = !body.regenerate && !body.attachment_ids.length;
    const plan = forCharacter ? reactionPlan(body.content, randomReaction) : [];
    const reaction = plan.length > 0 || (forCharacter && characterOrder(body.content, 'classic') !== null);
    // Everything that can be refused is refused here, as a normal HTTP error.
    if (!reaction && !await ai.can('text')) throw new AppError(503, 'ai_unavailable');
    if (!reaction && search && !await ai.can('search')) throw new AppError(503, 'ai_unavailable');
    let conversation: Conversation | null = body.conversation_id
      ? ok(await db.from('conversations').select(CONVERSATION).eq('id', body.conversation_id).single())
      : null;
    if (body.attachment_ids.length) {
      const files = ok(await db.from('attachments').select('id, kind').in('id', body.attachment_ids));
      if (files.length !== new Set(body.attachment_ids).size) throw new AppError(404, 'not_found');
      if (files.some((f) => f.kind === 'image') && !await ai.can('text', { vision: true })) throw new AppError(503, 'ai_unavailable');
    }
    const profile = ok(await db.from('profiles').select('display_name, memory_enabled, character').eq('id', user.id).single());
    const charge = reaction ? null : await consume(app, user.id, 'message');

    const isNew = !conversation;
    let userMessageId = body.request_id;
    let assistant: { id: string };
    try {
      if (!conversation) {
        const title = (body.content || 'WHSTO AI').replace(/\s+/g, ' ').slice(0, 60);
        conversation = ok(await db.from('conversations').insert({ user_id: user.id, title }).select(CONVERSATION).single()) as Conversation;
      }
      if (body.regenerate) {
        const last = ok(await db.from('messages').select('id, role').eq('conversation_id', conversation.id)
          .order('created_at', { ascending: false }).limit(2));
        const answered = last[0]?.role === 'assistant' ? last[0] : null;
        const question = answered ? last[1] : last[0];
        if (question?.role !== 'user') throw new AppError(409, 'not_found');
        userMessageId = question.id;
        if (answered) ok(await admin.from('messages').delete().eq('id', answered.id).eq('user_id', user.id).select('id'));
      } else {
        ok(await admin.from('messages').insert({
          id: body.request_id, conversation_id: conversation.id, user_id: user.id, role: 'user', content: body.content,
        }).select('id'));
        if (body.attachment_ids.length) {
          ok(await admin.from('message_attachments').insert([...new Set(body.attachment_ids)].map((attachment_id, position) =>
            ({ message_id: body.request_id, attachment_id, user_id: user.id, position }))).select('message_id'));
        }
      }
      assistant = ok(await admin.from('messages').insert({
        conversation_id: conversation.id, user_id: user.id, role: 'assistant', status: 'streaming',
      }).select('id').single());
      // Moves the conversation to the top of the list.
      await db.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversation.id);
    } catch (error) {
      if (charge) await release(app, user.id, charge);
      if (isNew && conversation) await db.from('conversations').delete().eq('id', conversation.id);
      throw error;
    }

    const conversationId = conversation.id;
    const ctx = callContext(request, reply, 'chat');
    const stream = openStream(reply);
    stream.send({ type: 'start', conversation, user_message_id: userMessageId, assistant_id: assistant.id });

    if (reaction) {
      const now = readCharacter(profile.character);
      const order = plan.length ? null : characterOrder(body.content, now.outfit);
      if (order?.kind === 'outfit') ok(await db.from('profiles').update({ character: { ...now, outfit: order.outfit } }).eq('id', user.id).select('id'));
      const content = order ? orderReply(order, body.content, body.locale) : reactionReply(plan, body.content, body.locale);
      const { error } = await admin.from('messages').update({ status: 'complete', content }).eq('id', assistant.id).eq('user_id', user.id);
      if (error) request.log.error({ err: error }, 'could not save the answer');
      stream.send({ type: 'delta', text: content });
      stream.send({ type: 'done', status: 'complete' });
      return stream.close();
    }

    const titled = isNew && body.content
      ? ai.text({
          system: TITLE_SYSTEM, messages: [{ role: 'user', parts: [{ type: 'text', text: body.content.slice(0, 2000) }] }],
          maxTokens: 2000, effort: 'low',
        }, { ...ctx, task: 'title' }, { tier: 'fast' }).then(async (text) => {
          const title = text.trim().replace(/^["'«“]+|["'»”.]+$/g, '').slice(0, 80);
          if (!title || ai.isMock) return;
          ok(await db.from('conversations').update({ title }).eq('id', conversationId).select('id'));
          stream.send({ type: 'title', title });
        }).catch((error: unknown) => request.log.debug({ err: error }, 'title generation failed'))
      : Promise.resolve();

    let content = '';
    let proposals = 0;
    const saved: Partial<Message> = { status: 'complete', error_code: null };

    let used = new Set<number>();
    let tools: Awaited<ReturnType<typeof readingTools>> | undefined;
    const pictures = pictureMaker(app, user, assistant.id, (creation) => stream.send({ type: 'creation', creation }));
    let draws = false;
    const runTool = async (name: string, input: unknown): Promise<string> => {
      if (draws && name === pictureTool.name) return pictures.run(input);
      if (tools?.has(name)) return tools.run(name, input);
      if (!(name in actionTools)) return 'Unknown tool.';
      if (++proposals > MAX_PROPOSALS) return 'Too many proposals in one message.';
      const type = name as ActionType;
      if (type === 'github_comment' && !tools?.repos.has(String((input as { repo?: unknown } | null)?.repo).toLowerCase())) return 'Only for a repository the user gave the address of.';
      try {
        const payload = toPayload(type, input, body.timezone);
        const action = await propose(admin, {
          user_id: user.id, type, payload, origin: 'chat', conversation_id: conversationId, message_id: assistant.id,
        });
        stream.send({ type: 'action', action });
        return 'The proposal is now shown to the user with Approve and Decline buttons. Nothing has happened yet.';
      } catch (error) {
        request.log.debug({ err: error, type }, 'invalid action input');
        return 'The proposal was invalid. Check that every field is present, dates are in the future and no sensitive data is included.';
      }
    };

    try {
      const memories = profile.memory_enabled
        ? ok(await db.from('memories').select('content').order('created_at').limit(100)).map((m) => m.content as string)
        : [];
      const reading = tools = await readingTools(app, db, conversationId, ctx, { search, onSources: (found) => stream.send({ type: 'sources', sources: found }) });
      const connected = reading.github && await app.services.github.connection(user.id) !== null;
      const actions = Object.values(actionTools).filter((t) => (profile.memory_enabled || t.name !== 'save_memory') && (connected || t.name !== 'github_comment'));
      draws = !body.voice && await app.services.settings.on('images') && await ai.can('image');
      const messages = await buildHistory(app.services, db, conversationId, body.timezone, ctx);
      const answer = ai.streamText({
        system: chatSystem({ name: profile.display_name, locale: body.locale, memories, voice: body.voice, search, mode: body.mode, tables: reading.tables, pages: reading.pages, github: reading.github, pictures: draws }),
        messages, maxTokens: MAX_OUTPUT, effort: way.effort,
        tools: [...actions, ...reading.specs, ...(draws ? [pictureTool] : [])], onTool: runTool, signal: ctx.signal,
      }, ctx, { tier: way.tier, strength: body.voice ? 'voice' : body.mode, pdf: messages.some((m) => m.parts.some((p) => p.type === 'pdf')) });
      const filter = citationFilter(() => reading.sources.length);
      const write = (text: string) => {
        if (!text) return;
        content += text;
        stream.send({ type: 'delta', text });
      };
      used = filter.used;
      for (;;) {
        const { done, value } = await answer.next();
        if (done) {
          saved.provider = value.provider;
          saved.model = value.model;
          break;
        }
        if (value.type === 'tool') {
          // Keeps text written before and after a tool call from running together.
          if (content && !content.endsWith('\n')) {
            content += '\n\n';
            stream.send({ type: 'delta', text: '\n\n' });
          }
          stream.send({ type: 'tool', name: value.name });
        } else {
          write(reading.sources.length ? filter.push(value.text) : value.text);
        }
      }
      write(filter.end());
      if (!content.trim() && pictures.made.size) write(ON_ITS_WAY[body.locale]);
      if (!content.trim() && !proposals) throw new AppError(502, 'ai_failed');
    } catch (error) {
      if (ctx.signal.aborted) saved.status = 'stopped';
      else {
        saved.status = 'error';
        saved.error_code = error instanceof AppError ? error.code : 'server_error';
        if (!(error instanceof AppError)) request.log.error({ err: error }, 'chat failed');
        if (!content && charge) await release(app, user.id, charge);
      }
    }

    const sources: Source[] = (tools?.sources ?? []).map((s, i) => ({ ...s, cited: used.has(i + 1) }));
    if (sources.length) stream.send({ type: 'sources', sources });
    const { error } = await admin.from('messages').update({ ...saved, content: content.trim(), sources }).eq('id', assistant.id).eq('user_id', user.id);
    if (error) request.log.error({ err: error }, 'could not save the answer');
    await Promise.race([titled, new Promise((resolve) => setTimeout(resolve, 4000).unref())]);
    if (saved.status === 'error') stream.send({ type: 'error', code: saved.error_code! });
    else stream.send({ type: 'done', status: saved.status! });
    stream.close();
  });
}
