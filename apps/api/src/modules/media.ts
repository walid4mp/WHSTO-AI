import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { imageRequestSchema, type Media } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import { aiRateLimit, consume, release, type User } from '../context.ts';
import { ok, type Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { check, CUTOUT, cropTo, enlarge, prepare, SIZES, styled, VARIATION } from '../media/images.ts';
import { createQueue } from '../media/queue.ts';
import { exportImage } from '../media/watermark.ts';
import { page } from '../paging.ts';

export const MEDIA_COLUMNS = 'id, kind, tool, prompt, options, parent_id, provider, model, status, error_code, mime, size_bytes, width, height, seconds, sha256, created_at';
const params = z.object({ id: z.uuid() });
const WAITING = 3;
/** Nothing takes this long, so the server stopped while it ran. */
const STALE_MS = 10 * 60_000;
const LINK_SECONDS = 3600;

type Result = { original: Buffer; ai: boolean; provider?: string; model?: string };

export async function mediaRoutes(app: FastifyInstance) {
  const { admin, ai } = app.services;
  const queue = createQueue(2);
  const stopping = new AbortController();
  app.addHook('onClose', async () => stopping.abort());

  // Links are reused while they last, so a list that refreshes does not download every picture again.
  const links = new Map<string, { url: string; until: number }>();
  async function sign(rows: (Omit<Media, 'url'> & { path?: string | null })[]): Promise<Media[]> {
    const now = Date.now();
    const wanted = rows.flatMap((r) => (r.path && (links.get(r.path)?.until ?? 0) < now ? [r.path] : []));
    if (wanted.length) {
      if (links.size > 5000) links.clear();
      const { data, error } = await admin.storage.from('media').createSignedUrls(wanted, LINK_SECONDS);
      if (error) throw error;
      for (const d of data) if (d.path && d.signedUrl) links.set(d.path, { url: d.signedUrl, until: now + LINK_SECONDS * 500 });
    }
    return rows.map(({ path, ...row }) => ({ ...row, url: path ? links.get(path)?.url ?? null : null }));
  }
  /** `path` is not readable by users, so this uses the service key; every query names the owner. */
  const mine = (user: User) => admin.from('media').select(`${MEDIA_COLUMNS}, path`).eq('user_id', user.id);
  const one = async (user: User, id: string) => ok(await mine(user).eq('id', id).single()) as unknown as Omit<Media, 'url'> & { path: string | null };

  async function giveUpOnStale(userId: string) {
    const rows = ok(await admin.from('media').update({ status: 'failed', error_code: 'interrupted' }).eq('user_id', userId).eq('status', 'running')
      .lt('created_at', new Date(Date.now() - STALE_MS).toISOString()).select('charged'));
    const charged = rows.filter((r) => r.charged).length;
    if (charged) await release(app, userId, 'create', charged);
  }

  async function readSource(db: Db, user: User, source: { from: 'media' | 'file'; id: string }): Promise<Buffer> {
    let bucket = 'attachments';
    let path: string;
    if (source.from === 'media') {
      // From the unmarked original, so marks do not pile up. The result gets its own.
      const row = ok(await admin.from('media').select('original_path').eq('id', source.id).eq('user_id', user.id).eq('kind', 'image').eq('status', 'ready').single());
      bucket = 'originals';
      path = row.original_path as string;
    } else {
      path = ok(await db.from('attachments').select('storage_path').eq('id', source.id).eq('kind', 'image').single()).storage_path as string;
    }
    const { data, error } = await admin.storage.from(bucket).download(path);
    if (error) throw error;
    return Buffer.from(await data.arrayBuffer());
  }

  /** Records the work, answers at once, and finishes in the background: closing the page loses nothing. */
  async function begin(user: User, row: Record<string, unknown>, charge: boolean, work: (ctx: CallContext) => Promise<Result>): Promise<Media> {
    await giveUpOnStale(user.id);
    const { count } = await admin.from('media').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('status', 'running').throwOnError();
    if ((count ?? 0) >= WAITING) throw new AppError(429, 'media_busy');
    if (charge) await consume(app, user.id, 'create');
    let created: Omit<Media, 'url'>;
    try {
      created = ok(await admin.from('media').insert({ ...row, user_id: user.id, charged: charge }).select(MEDIA_COLUMNS).single()) as unknown as Omit<Media, 'url'>;
    } catch (error) {
      if (charge) await release(app, user.id, 'create');
      throw error;
    }
    void queue(() => finish(user.id, created.id, charge, work)).catch((error: unknown) => app.log.error({ err: error, media: created.id }, 'could not finish media'));
    return { ...created, url: null };
  }

  async function finish(userId: string, id: string, charge: boolean, work: (ctx: CallContext) => Promise<Result>) {
    const saved: [string, string][] = [];
    try {
      const signal = AbortSignal.any([stopping.signal, AbortSignal.timeout(STALE_MS / 2)]);
      const { original, ai: byModel, provider, model } = await work({ userId, task: 'image', signal });
      const copy = await exportImage(original, { ai: byModel });
      const store = async (bucket: string, path: string, data: Buffer, contentType: string) => {
        saved.push([bucket, path]);
        const { error } = await admin.storage.from(bucket).upload(path, data, { contentType, cacheControl: '3600' });
        if (error) throw error;
        return path;
      };
      const change = {
        original_path: await store('originals', `${userId}/${id}`, original, 'application/octet-stream'),
        path: await store('media', `${userId}/${id}.${copy.ext}`, copy.data, copy.mime),
        status: 'ready', provider: provider ?? null, model: model ?? null, mime: copy.mime, size_bytes: copy.data.length, width: copy.width, height: copy.height,
        sha256: createHash('sha256').update(copy.data).digest('hex'),
      };
      const kept = ok(await admin.from('media').update(change).eq('id', id).eq('status', 'running').select('id'));
      // Deleted by its owner in the meantime.
      if (!kept.length) for (const [bucket, path] of saved) await admin.storage.from(bucket).remove([path]);
    } catch (error) {
      for (const [bucket, path] of saved) await admin.storage.from(bucket).remove([path]);
      const code = error instanceof AppError ? error.code : stopping.signal.aborted ? 'interrupted' : 'server_error';
      if (!(error instanceof AppError)) app.log.error({ err: error, media: id }, 'media failed');
      const failed = ok(await admin.from('media').update({ status: 'failed', error_code: code }).eq('id', id).eq('status', 'running').select('id'));
      if (charge && failed.length) await release(app, userId, 'create');
    }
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
    const found = await page<Omit<Media, 'url'>>(mine(user).eq('kind', kind), 'created_at', 24, before);
    return { ...found, items: await sign(found.items) };
  });
  app.get('/media/:id', async (request) => (await sign([await one(request.user, params.parse(request.params).id)]))[0]);

  app.post('/media/images', aiRateLimit, async (request, reply) => {
    const { user } = request;
    const { tool, prompt, style, ratio, source } = imageRequestSchema.parse(request.body);
    const local = tool === 'enlarge';
    const transparent = tool === 'background';
    if (!local && !await ai.can('image', { vision: source !== null, transparent })) throw new AppError(503, 'ai_unavailable');
    const input = source ? await readSource(user.db, user, source) : null;
    if (input) await check(input);
    const row = { kind: 'image', tool, prompt, options: { style, ratio }, parent_id: source?.from === 'media' ? source.id : null };

    const media = await begin(user, row, !local, async (ctx) => {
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
    const removed = ok(await admin.from('media').delete().eq('id', id).eq('user_id', request.user.id).select('path, original_path').single());
    for (const [bucket, path] of [['media', removed.path], ['originals', removed.original_path]] as const) {
      if (path) await admin.storage.from(bucket).remove([path as string]);
    }
    return reply.status(204).send();
  });
}

function nearest({ width, height }: { width: number; height: number }) {
  const off = (s: { width: number; height: number }) => Math.abs(Math.log((s.width / s.height) / (width / height)));
  return Object.values(SIZES).reduce((a, b) => (off(b) < off(a) ? b : a));
}
