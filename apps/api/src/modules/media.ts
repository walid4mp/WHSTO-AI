import { readFile } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { z } from 'zod';
import { audioRequestSchema, imageRequestSchema, MAX_CAPTION, MAX_SOUND_BYTES, videoRequestSchema, type Media } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import { aiRateLimit, type User } from '../context.ts';
import { ok, type Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { clean, forListening, joinSounds, toMp3, toSrt, trim } from '../media/audio.ts';
import { check, CUTOUT, cropTo, enlarge, prepare, SIZES, styled, VARIATION } from '../media/images.ts';
import { safeName } from '../files/detect.ts';
import { createJobs, MEDIA_COLUMNS, ONE, type Result, type Row } from '../media/jobs.ts';
import { character, fillFrame, FRAMES, hasFfmpeg, montage, type Clip } from '../media/video.ts';
import { page } from '../paging.ts';

const params = z.object({ id: z.uuid() });
/** For a picture brought to life without instructions. */
const ANIMATE = 'Bring this picture to life with gentle, natural movement. Keep everything in it the same.';
const LINK_SECONDS = 3600;
type Stored = Row & { path: string | null; poster_path: string | null };

const AD_WORDS = {
  type: 'object', additionalProperties: false, required: ['headline', 'captions', 'call'],
  properties: { headline: { type: 'string' }, captions: { type: 'array', items: { type: 'string' } }, call: { type: 'string' } },
};
const adWordsSchema = z.object({ headline: z.string(), captions: z.array(z.string()), call: z.string() });

export async function mediaRoutes(app: FastifyInstance) {
  const { admin, ai } = app.services;
  const { begin, giveUpOnStale } = createJobs(app);

  // Links are reused while they last, so a list that refreshes does not download every picture again.
  const links = new Map<string, { url: string; until: number }>();
  async function sign(rows: Stored[]): Promise<Media[]> {
    const now = Date.now();
    const wanted = rows.flatMap((r) => [r.path, r.poster_path]).filter((p): p is string => !!p && (links.get(p)?.until ?? 0) < now);
    if (wanted.length) {
      if (links.size > 5000) links.clear();
      const { data, error } = await admin.storage.from('media').createSignedUrls(wanted, LINK_SECONDS);
      if (error) throw error;
      for (const d of data) if (d.path && d.signedUrl) links.set(d.path, { url: d.signedUrl, until: now + LINK_SECONDS * 500 });
    }
    const link = (path: string | null) => (path ? links.get(path)?.url ?? null : null);
    return rows.map(({ path, poster_path, ...row }) => ({ ...row, url: link(path), poster: link(poster_path) }));
  }
  /** Paths are not readable by users, so this uses the service key; every query names the owner. */
  const mine = (user: User) => admin.from('media').select(`${MEDIA_COLUMNS}, path, poster_path`).eq('user_id', user.id);
  const one = async (user: User, id: string) => ok(await mine(user).eq('id', id).single()) as unknown as Stored;
  const download = async (bucket: string, path: string) => {
    const { data, error } = await admin.storage.from(bucket).download(path);
    if (error) throw error;
    return Buffer.from(await data.arrayBuffer());
  };

  /** Checks now that the person may use this, and reads it when the work gets to it. */
  async function open(db: Db, user: User, source: { from: 'media' | 'file'; id: string }, kinds: Media['kind'][] = ['image']) {
    if (source.from === 'media') {
      // From the unmarked original, so marks do not pile up. The result gets its own.
      const row = ok(await admin.from('media').select('kind, tool, seconds, path, original_path').eq('id', source.id).eq('user_id', user.id).in('kind', kinds).eq('status', 'ready').single());
      return { kind: row.kind as Media['kind'], seconds: Number(row.seconds ?? 0), tool: row.tool as string, read: () => (row.original_path ? download('originals', row.original_path as string) : download('media', row.path as string)) };
    }
    const { storage_path } = ok(await db.from('attachments').select('storage_path').eq('id', source.id).eq('kind', 'image').single());
    return { kind: 'image' as const, tool: 'file', seconds: 0, read: () => download('attachments', storage_path as string) };
  }

  async function toEnglish(prompt: string, ctx: CallContext): Promise<string> {
    if (!/[^\p{ASCII}\p{P}\p{S}\s]/u.test(prompt)) return prompt;
    try {
      const text = await ai.text({
        system: 'Translate the picture description to English. Keep every detail, name and quoted text. Reply with the translation only.',
        messages: [{ role: 'user', parts: [{ type: 'text', text: prompt }] }], maxTokens: 1000, effort: 'low',
      }, { ...ctx, task: 'translate_prompt' }, { tier: 'fast' });
      return text.trim() || prompt;
    } catch (error) {
      app.log.warn({ err: error }, 'could not translate an image prompt');
      return prompt;
    }
  }

  app.get('/media', async ({ user, query }) => {
    const { before, kind } = z.object({ before: z.iso.datetime({ offset: true }).optional(), kind: z.enum(['image', 'video', 'audio']) }).parse(query);
    await giveUpOnStale(user.id);
    const found = await page<Stored>(mine(user).eq('kind', kind), 'created_at', 24, before);
    return { ...found, items: await sign(found.items) };
  });
  app.get('/media/:id', async (request) => (await sign([await one(request.user, params.parse(request.params).id)]))[0]);

  app.post('/media/images', aiRateLimit, async (request, reply) => {
    const { user } = request;
    const { tool, prompt, style, ratio, source } = imageRequestSchema.parse(request.body);
    const local = tool === 'enlarge';
    const transparent = tool === 'background';
    if (!local && !await ai.can('image', { vision: source !== null, transparent })) throw new AppError(503, 'ai_unavailable');
    const input = source ? await (await open(user.db, user, source)).read() : null;
    if (input) await check(input);
    const row = { kind: 'image' as const, tool, prompt, options: { style, ratio }, parent_id: source?.from === 'media' ? source.id : null };

    const media = await begin(user, row, local ? null : ONE, async ({ ctx }) => {
      if (local) return { original: await enlarge(input!), ai: false };
      const picture = input ? await prepare(input, 1024) : null;
      const wanted = tool === 'variation' ? [VARIATION, prompt].filter(Boolean).join('\n') : transparent ? CUTOUT : prompt;
      // A changed picture keeps its shape. The size sent is the nearest one models accept.
      const shape = picture ?? SIZES[ratio];
      const size = picture ? nearest(picture) : SIZES[ratio];
      const { data, route } = await ai.image(
        { prompt: styled(wanted, style), images: picture ? [picture.data] : [], ...size, transparent },
        async () => styled(await toEnglish(wanted, ctx), style), ctx,
      );
      return { original: await cropTo(data, shape), ai: true, provider: route.provider, model: route.model };
    });
    return reply.status(202).send(media);
  });

  /** Something to listen to: subtitles are filed under sound but have none. */
  async function openSound(user: User, id: string, kinds: Media['kind'][] = ['audio']) {
    const source = await open(user.db, user, { from: 'media', id }, kinds);
    if (source.tool === 'subtitles') throw new AppError(404, 'not_found');
    return source;
  }

  app.post('/media/audio', aiRateLimit, async (request, reply) => {
    const { user } = request;
    const { tool, prompt, voice, sources, start, end } = audioRequestSchema.parse(request.body);
    if (!hasFfmpeg() || (tool === 'narrate' && !await ai.can('tts')) || (tool === 'subtitles' && !await ai.can('stt', { timed: true }))) throw new AppError(503, 'ai_unavailable');
    const opened: Awaited<ReturnType<typeof open>>[] = [];
    for (const id of sources) opened.push(await openSound(user, id, tool === 'subtitles' ? ['audio', 'video'] : ['audio']));
    const options = tool === 'narrate' ? { voice } : tool === 'trim' ? { start, end } : { sources };
    const row = { kind: 'audio' as const, tool, prompt, options, parent_id: sources.length === 1 ? sources[0]! : null };

    // Cutting and cleaning cost nothing, so only the tools that call a model count.
    const media = await begin(user, row, tool === 'narrate' || tool === 'subtitles' ? ONE : null, async ({ ctx, dir, heavy }) => {
      const done = (file: Result['file'] & object, more: Partial<Result> = {}): Result => ({ original: file.data, ai: false, file, ...more });
      if (tool === 'narrate') {
        const { data, route } = await ai.speak(prompt, voice, { ...ctx, task: 'narrate' });
        return done(await heavy(() => toMp3(data, dir, ctx.signal)), { ai: true, provider: route.provider, model: route.model });
      }
      if (tool === 'subtitles') {
        const speech = await heavy(async () => forListening(await opened[0]!.read(), dir, ctx.signal));
        if (!speech) throw new AppError(400, 'no_sound');
        const { lines, route } = await ai.subtitles({ data: speech, name: 'speech.mp3', mime: 'audio/mpeg', seconds: opened[0]!.seconds }, { ...ctx, task: 'subtitles' });
        if (!lines.length) throw new AppError(400, 'no_speech');
        return done({ data: Buffer.from(toSrt(lines)), mime: 'application/x-subrip', ext: 'srt', seconds: lines.at(-1)!.end },
          { ai: true, provider: route.provider, model: route.model, options: { ...options, text: lines.map((l) => l.text.trim()).join('\n') } });
      }
      return done(await heavy(async () => {
        if (tool === 'clean') return clean(await opened[0]!.read(), dir, ctx.signal);
        if (tool === 'trim') return trim(await opened[0]!.read(), start, end, dir, ctx.signal);
        return joinSounds((async function* () { for (const s of opened) yield await s.read(); })(), dir, ctx.signal);
      }));
    });
    return reply.status(202).send(media);
  });

  /** Adds a recording or music of the person's own, to work on. */
  app.post('/media/audio/upload', aiRateLimit, async (request, reply) => {
    if (!hasFfmpeg()) throw new AppError(503, 'ai_unavailable');
    const file = await request.file({ limits: { fileSize: MAX_SOUND_BYTES } });
    if (!file) throw new AppError(400, 'validation');
    const data = await file.toBuffer();
    const type = await fileTypeFromBuffer(data);
    // Phones record sound into containers that are also used for video.
    if (!type || !/^(audio|video)\//.test(type.mime)) throw new AppError(415, 'file_type');
    const label = file.fields['name'];
    const name = safeName(label && 'value' in label ? String(label.value) : file.filename);
    const media = await begin(request.user, { kind: 'audio', tool: 'added', prompt: name, options: {}, parent_id: null }, null, async ({ ctx, dir, heavy }) => {
      const sound = await heavy(() => toMp3(data, dir, ctx.signal)).catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
        throw new AppError(415, 'file_type');
      });
      return { original: sound.data, ai: false, file: sound };
    });
    return reply.status(202).send(media);
  });

  /** Words for an advert, from what the person says about it and nothing else. */
  async function writeAdvert(about: string, pictures: number, ctx: CallContext) {
    const raw = await ai.text({
      system: `Write the words for a short video advert with ${pictures} picture${pictures > 1 ? 's' : ''}. Use the language of the description. "headline": at most 6 words. "captions": exactly ${pictures}, one per picture in order, at most 9 words each. "call": what to do next, at most 4 words. Say only what the description says: never add prices, discounts, numbers, awards, guarantees, dates or contact details that are not in it. No emoji, no hashtags.`,
      messages: [{ role: 'user', parts: [{ type: 'text', text: about }] }], maxTokens: 1500, effort: 'low', jsonSchema: AD_WORDS,
    }, { ...ctx, task: 'write_advert' }, { strength: 'creative' });
    const parsed = adWordsSchema.safeParse(readJson(raw));
    if (!parsed.success) throw new AppError(502, 'ai_failed');
    const { headline, captions, call } = parsed.data;
    return { title: headline.trim().slice(0, MAX_CAPTION), captions: captions.map((c) => c.trim().slice(0, MAX_CAPTION)), call: call.trim().slice(0, MAX_CAPTION) };
  }

  app.post('/media/videos', aiRateLimit, async (request, reply) => {
    const { user } = request;
    const { tool, prompt, ratio, seconds, clips, title, call, move, sound } = videoRequestSchema.parse(request.body);
    const films = tool === 'film' || tool === 'animate';
    if (!hasFfmpeg() || (films && !await ai.can('video', { vision: tool === 'animate' }))) throw new AppError(503, 'ai_unavailable');
    if (tool === 'advert' && !title && !await ai.can('text')) throw new AppError(503, 'ai_unavailable');
    const sources: Awaited<ReturnType<typeof open>>[] = [];
    for (const clip of clips) sources.push(await open(user.db, user, clip, films ? ['image'] : ['image', 'video']));
    const track = sound ? await openSound(user, sound) : null;
    const options = { ratio, seconds, title, call, move, clips, sound };
    const row = { kind: 'video' as const, tool, prompt, options, parent_id: clips.length === 1 && clips[0]!.from === 'media' ? clips[0]!.id : null };

    const media = await begin(user, row, films ? { kind: 'video', amount: seconds } : ONE, async ({ ctx, dir, heavy }) => {
      const size = FRAMES[ratio];
      if (films) {
        const picture = sources[0] ? await sharp(await fillFrame(await sources[0].read(), size)).png().toBuffer() : null;
        const { data, route } = await ai.video({ prompt: prompt || ANIMATE, image: picture, ratio: ratio === '16:9' ? '16:9' : '9:16', seconds }, ctx);
        return { original: data, ai: true, provider: route.provider, model: route.model, ratio };
      }
      if (tool === 'character') return { original: await readFile(await heavy(() => character({ size, move: move!, text: prompt, seconds }, dir, ctx.signal))), ai: false };
      // What the person wrote wins; the AI fills in only an advert without a title.
      const written = tool === 'advert' && !title ? await writeAdvert(prompt, clips.length, ctx) : null;
      const words = { title: title || written?.title || '', call: call || written?.call || '', clips: clips.map((c, i) => ({ ...c, text: c.text || written?.captions[i] || '' })) };
      const music = track ? await track.read() : null;
      async function* read(): AsyncGenerator<Clip> {
        for (const [i, source] of sources.entries()) {
          const data = await source.read();
          const { text } = words.clips[i]!;
          yield source.kind === 'video' ? { kind: 'video', data, seconds: source.seconds, text } : { kind: 'image', data, text };
        }
      }
      const path = await heavy(() => montage({ size, seconds: Math.min(seconds, 6), title: words.title, clips: read(), end: tool === 'advert' ? { title: words.title, call: words.call } : null, sound: music }, dir, ctx.signal));
      return { original: await readFile(path), ai: false, options: { ...options, ...words } };
    });
    return reply.status(202).send(media);
  });

  /** A fresh link: to look at, to save under a name, or to give to somebody for a week. */
  app.get('/media/:id/link', async (request) => {
    const { purpose } = z.object({ purpose: z.enum(['download', 'share']) }).parse(request.query);
    const { path, mime, id } = await one(request.user, params.parse(request.params).id);
    if (!path) throw new AppError(409, 'media_not_ready');
    const { data, error } = await admin.storage.from('media').createSignedUrl(path, purpose === 'share' ? 7 * 86_400 : 300,
      purpose === 'download' ? { download: `whsto-ai-${id.slice(0, 8)}.${path.split('.').at(-1)}` } : {});
    if (error) throw error;
    return { url: data.signedUrl, mime };
  });

  app.delete('/media/:id', async (request, reply) => {
    const { id } = params.parse(request.params);
    const removed = ok(await admin.from('media').delete().eq('id', id).eq('user_id', request.user.id).select('path, original_path, poster_path').single());
    for (const [bucket, path] of [['media', removed.path], ['media', removed.poster_path], ['originals', removed.original_path]] as const) {
      if (path) await admin.storage.from(bucket).remove([path as string]);
    }
    return reply.status(204).send();
  });
}

function nearest({ width, height }: { width: number; height: number }) {
  const off = (s: { width: number; height: number }) => Math.abs(Math.log((s.width / s.height) / (width / height)));
  return Object.values(SIZES).reduce((a, b) => (off(b) < off(a) ? b : a));
}

/** Some models wrap JSON in a code block. */
function readJson(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
}
