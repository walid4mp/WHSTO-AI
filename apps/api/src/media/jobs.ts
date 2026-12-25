import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Media, UsageKind, VideoRatio } from '@whsto/core';
import type { CallContext } from '../ai/router.ts';
import { consume, needRoom, release, type Charge, type User } from '../context.ts';
import { ok } from '../db.ts';
import { AppError } from '../errors.ts';
import type { Area } from '../storage.ts';
import { createQueue } from './queue.ts';
import { exportVideo } from './video.ts';
import { exportImage } from './watermark.ts';

export const MEDIA_COLUMNS = 'id, kind, tool, prompt, options, parent_id, provider, model, status, error_code, mime, size_bytes, width, height, seconds, sha256, created_at';
const WAITING = 3;
/** Nothing takes longer, so a row still running after this lost its server. */
const STALE_MS = { image: 10 * 60_000, video: 40 * 60_000, audio: 20 * 60_000 };
type Kind = Media['kind'];
export type Row = Omit<Media, 'url' | 'poster'>;

export interface Result {
  /** For pictures and videos, without the mark; it stays private. Sound has no mark, so it is kept once. */
  original: Buffer;
  /** For sound and subtitles, the finished file. */
  file?: { data: Buffer; mime: string; ext: string; seconds: number };
  /** A model made it, which is written into the file. */
  ai: boolean;
  provider?: string;
  model?: string;
  /** Replaces the saved options, for example with words the AI wrote. */
  options?: Record<string, unknown>;
  /** For videos: the shape asked for. */
  ratio?: VideoRatio;
}
export interface Desk {
  ctx: CallContext;
  /** An empty folder that is deleted afterwards. */
  dir: string;
  /** Runs heavy work, one piece at a time on the whole server. */
  heavy: <T>(work: () => Promise<T>) => Promise<T>;
}

/** One creation of any sort. */
export const ONE = { kind: 'create', amount: 1 } as const;

export type Jobs = ReturnType<typeof createJobs>;
/** Records work, answers at once, and finishes in the background: closing the page loses nothing. */
export function createJobs(app: FastifyInstance) {
  const { admin, storage } = app.services;
  // Films mostly wait for another service, so they do not hold up pictures.
  const queues = { image: createQueue(2), video: createQueue(4), audio: createQueue(2) };
  const heavy = createQueue(1);
  const stopping = new AbortController();
  app.addHook('onClose', async () => stopping.abort());

  async function giveUpOnStale(userId: string) {
    for (const [kind, age] of Object.entries(STALE_MS)) {
      const rows = ok(await admin.from('media').update({ status: 'failed', error_code: 'interrupted' }).eq('user_id', userId).eq('kind', kind).eq('status', 'running')
        .lt('created_at', new Date(Date.now() - age).toISOString()).select('charge'));
      for (const { charge } of rows) if (charge) await release(app, userId, charge as Charge);
    }
  }

  async function begin(user: User, row: { kind: Kind; tool: string; prompt: string; options: Record<string, unknown>; parent_id: string | null }, cost: { kind: UsageKind; amount: number } | null, work: (desk: Desk) => Promise<Result>): Promise<Media> {
    await giveUpOnStale(user.id);
    const { count } = await admin.from('media').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('status', 'running').throwOnError();
    if ((count ?? 0) >= WAITING) throw new AppError(429, 'media_busy');
    await needRoom(app, user.id);
    const rank = Number((await admin.rpc('plan_rank', { p_user: user.id }).throwOnError()).data);
    const charge = cost && await consume(app, user.id, cost.kind, cost.amount);
    let created: Row;
    try {
      created = ok(await admin.from('media').insert({ ...row, user_id: user.id, charge }).select(MEDIA_COLUMNS).single()) as unknown as Row;
    } catch (error) {
      if (charge) await release(app, user.id, charge);
      throw error;
    }
    void queues[row.kind](() => finish(user.id, created, charge, work), rank).catch((error: unknown) => app.log.error({ err: error, media: created.id }, 'could not finish media'));
    return { ...created, url: null, poster: null };
  }

  async function finish(userId: string, { id, kind }: Row, charge: Charge | null, work: (desk: Desk) => Promise<Result>) {
    const saved: [Area, string][] = [];
    const store = async (area: Area, path: string, data: Buffer, contentType: string) => {
      const kept = await storage.put(area, path, data, contentType);
      saved.push([area, kept]);
      return kept;
    };
    const undo = async () => { for (const [bucket, path] of saved) await storage.remove(bucket, [path]); };
    const dir = await mkdtemp(join(tmpdir(), 'whsto-'));
    try {
      const signal = AbortSignal.any([stopping.signal, AbortSignal.timeout(STALE_MS[kind] / 2)]);
      const made = await work({ ctx: { userId, task: kind, signal }, dir, heavy });
      const { watermark: look } = await app.services.settings.get();
      const copy = made.file ? { ...made.file, width: null, height: null, poster: null } : kind === 'video' ? { ...await heavy(() => exportVideo(made.original, { ...made, look }, dir, signal)) } : { ...await exportImage(made.original, { ...made, look }), seconds: null, poster: null };
      const change = {
        original_path: made.file ? null : await store('originals', `${userId}/${id}`, made.original, 'application/octet-stream'),
        path: await store('media', `${userId}/${id}.${copy.ext}`, copy.data, copy.mime),
        poster_path: copy.poster ? await store('media', `${userId}/${id}.poster.jpg`, copy.poster, 'image/jpeg') : null,
        status: 'ready', provider: made.provider ?? null, model: made.model ?? null, mime: copy.mime, size_bytes: copy.data.length, width: copy.width, height: copy.height,
        seconds: copy.seconds, sha256: createHash('sha256').update(copy.data).digest('hex'), ...(made.options ? { options: made.options } : {}),
      };
      const kept = ok(await admin.from('media').update(change).eq('id', id).eq('status', 'running').select('id'));
      // Deleted by its owner in the meantime.
      if (!kept.length) await undo();
    } catch (error) {
      await undo();
      const code = error instanceof AppError ? error.code : stopping.signal.aborted ? 'interrupted' : 'server_error';
      if (!(error instanceof AppError)) app.log.error({ err: error, media: id }, 'media failed');
      const failed = ok(await admin.from('media').update({ status: 'failed', error_code: code }).eq('id', id).eq('status', 'running').select('id'));
      if (charge && failed.length) await release(app, userId, charge);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  return { begin, giveUpOnStale };
}
