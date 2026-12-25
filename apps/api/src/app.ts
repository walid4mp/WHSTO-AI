import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { MAX_FILE_BYTES } from '@whsto/core';
import type { ProviderAdapter } from './ai/types.ts';
import { AiRouter, createAdapters } from './ai/router.ts';
import { registerAuth } from './auth.ts';
import type { Config } from './config.ts';
import { createAdminDb } from './db.ts';
import { AppError } from './errors.ts';
import { hasFfmpeg } from './media/video.ts';
import { startReminderWorker } from './jobs/reminders.ts';
import { accountRoutes } from './modules/account.ts';
import { actionRoutes } from './modules/actions.ts';
import { adminRoutes } from './modules/admin.ts';
import { characterRoutes } from './modules/character.ts';
import { chatRoutes } from './modules/chat.ts';
import { conversationRoutes } from './modules/conversations.ts';
import { fileRoutes } from './modules/files.ts';
import { mediaRoutes } from './modules/media.ts';
import { recordRoutes } from './modules/records.ts';
import { studioRoutes } from './modules/studio.ts';
import { usageRoutes } from './modules/usage.ts';
import { voiceRoutes } from './modules/voice.ts';
import { githubRoutes } from './modules/github.ts';
import { GitHub } from './research/github.ts';
import { createPageReader, type PageReader } from './research/page.ts';

export async function buildApp(config: Config, overrides: { adapters?: Map<string, ProviderAdapter>; readPage?: PageReader; github?: GitHub } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? { level: 'silent' } : {
      level: config.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    trustProxy: (_address: string, hop: number) => hop < config.TRUST_PROXY,
    bodyLimit: 512 * 1024,
    // Finish open answers before shutting down.
    forceCloseConnections: 'idle',
  });
  const admin = createAdminDb(config);
  const ai = new AiRouter(admin, overrides.adapters ?? createAdapters(config), app.log);
  app.decorate('services', { config, admin, ai, readPage: overrides.readPage ?? createPageReader(), github: overrides.github ?? new GitHub(config, admin) });
  app.decorateRequest('user');

  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
    const send = (status: number, code: string, details: Record<string, unknown> = {}) =>
      reply.status(status).send({ error: { code, details } });
    if (error instanceof AppError) return send(error.status, error.code, error.details);
    if (error instanceof ZodError) {
      return send(400, 'validation', { fields: error.issues.map((i) => i.path.join('.')) });
    }
    if (error.code === 'FST_REQ_FILE_TOO_LARGE') return send(413, 'file_size');
    const status = error.statusCode ?? 500;
    if (status === 429) return send(429, 'rate_limited');
    if (status < 500) return send(status, 'validation');
    request.log.error({ err: error }, 'request failed');
    return send(500, 'server_error');
  });
  app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: { code: 'not_found' } }));

  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } });
  await app.register(cors, { origin: config.CORS_ORIGINS, methods: ['GET', 'POST', 'PATCH', 'DELETE'], maxAge: 600 });
  await app.register(rateLimit, { global: true, max: 600, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 4, parts: 5 } });

  app.get('/health', { logLevel: 'warn' }, async () => ({ status: 'ok' }));

  await app.register(async (v1) => {
    v1.get('/capabilities', async () => {
      const [text, vision, stt, tts, search, image, image_edit, image_cutout, video, video_animate, subtitles] = await Promise.all([
        ai.can('text'), ai.can('text', { vision: true }), ai.can('stt'), ai.can('tts'), ai.can('search'),
        ai.can('image'), ai.can('image', { vision: true }), ai.can('image', { vision: true, transparent: true }),
        ai.can('video'), ai.can('video', { vision: true }), ai.can('stt', { timed: true }),
      ]);
      return { text, vision, stt, tts, search, image, image_edit, image_cutout, audio_tools: hasFfmpeg(), subtitles: subtitles && hasFfmpeg(), video_tools: hasFfmpeg(), video: video && hasFfmpeg(), video_animate: video_animate && hasFfmpeg(), mock: ai.isMock };
    });
    await v1.register(async (secured) => {
      registerAuth(secured);
      for (const routes of [
        accountRoutes, conversationRoutes, chatRoutes, fileRoutes, mediaRoutes, recordRoutes,
        actionRoutes, studioRoutes, voiceRoutes, characterRoutes, usageRoutes, adminRoutes, githubRoutes,
      ]) await secured.register(routes);
    });
  }, { prefix: '/v1' });

  if (config.REMINDER_WORKER && config.NODE_ENV !== 'test') {
    const stop = startReminderWorker(app);
    app.addHook('onClose', async () => stop());
  }
  return app;
}
