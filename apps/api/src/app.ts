import { bucketOf, createStorage } from './storage.ts';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { may, MAX_FILE_BYTES, type Feature } from '@whsto/core';
import type { ProviderAdapter } from './ai/types.ts';
import { AiRouter, createAdapters } from './ai/router.ts';
import { callerOf, registerAuth } from './auth.ts';
import type { Config } from './config.ts';
import { createAdminDb } from './db.ts';
import { AppError } from './errors.ts';
import { createJobs } from './media/jobs.ts';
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
import { appRoutes, platformRoutes, supportRoutes } from './modules/platform.ts';
import { featureOf, Settings } from './settings.ts';
import { usageRoutes } from './modules/usage.ts';
import { voiceRoutes } from './modules/voice.ts';
import { githubRoutes } from './modules/github.ts';
import { billingRoutes, paymentHook } from './modules/billing.ts';
import { createPayments } from './payments/index.ts';
import type { PaymentProvider } from './payments/types.ts';
import { GitHub } from './research/github.ts';
import { createPageReader, type PageReader } from './research/page.ts';

export async function buildApp(config: Config, overrides: { adapters?: Map<string, ProviderAdapter>; readPage?: PageReader; github?: GitHub; payments?: PaymentProvider } = {}): Promise<FastifyInstance> {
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
  const settings = new Settings(admin);
  app.decorate('services', { settings, config, admin, ai, readPage: overrides.readPage ?? createPageReader(), github: overrides.github ?? new GitHub(config, admin), payments: overrides.payments ?? createPayments(config), storage: createStorage(admin, bucketOf(config)) });
  // One set of queues, shared by everything that makes media.
  app.decorate('jobs', createJobs(app));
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
    // For administrators: where and what kind, never what was sent. Database messages can quote a value, so only their code is kept.
    const message = /^Database error \w*/.exec(error.message)?.[0] ?? error.message.split('\n')[0]!.replace(/https?:\/\/\S+|"[^"]*"|'[^']*'/g, '…');
    const place = error.stack?.split('\n').find((l) => l.includes('/src/'))?.replace(/^.*\/src\//, 'src/').replace(/\)$/, '');
    void admin.rpc('log_error', { p_method: request.method, p_route: request.routeOptions.url ?? '?', p_name: error.name, p_message: message, p_place: place ?? null })
      .then(({ error: failed }) => { if (failed) request.log.warn({ err: failed }, 'could not keep a fault'); });
    return send(500, 'server_error');
  });
  app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: { code: 'not_found' } }));

  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } });
  await app.register(cors, { origin: config.CORS_ORIGINS, methods: ['GET', 'POST', 'PATCH', 'DELETE'], maxAge: 600 });
  await app.register(rateLimit, { global: true, max: 600, timeWindow: '1 minute', keyGenerator: callerOf });
  await app.register(multipart, { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 4, parts: 5 } });

  app.get('/health', { logLevel: 'warn' }, async () => ({ status: 'ok' }));

  await app.register(async (v1) => {
    v1.get('/capabilities', async () => {
      const { features } = await settings.get();
      const on = (...names: Feature[]) => names.every((f) => features[f] !== false);
      const [text, vision, stt, tts, search, image, image_edit, image_cutout, video, video_animate, subtitles] = await Promise.all([
        ai.can('text'), ai.can('text', { vision: true }), ai.can('stt'), ai.can('tts'), ai.can('search'),
        ai.can('image'), ai.can('image', { vision: true }), ai.can('image', { vision: true, transparent: true }),
        ai.can('video'), ai.can('video', { vision: true }), ai.can('stt', { timed: true }),
      ]);
      const pictures = on('images'), films = on('videos') && hasFfmpeg(), sounds = on('audio') && hasFfmpeg();
      return {
        text, vision, stt: stt && on('voice'), tts: tts && on('voice'), search: search && on('search'),
        image: image && pictures, image_edit: image_edit && pictures, image_cutout: image_cutout && pictures, enlarge: pictures,
        audio_tools: sounds, subtitles: subtitles && sounds, video_tools: films, video: video && films, video_animate: video_animate && films, mock: ai.isMock,
      };
    });
    await v1.register(paymentHook);
    await v1.register(appRoutes);
    await v1.register(async (secured) => {
      registerAuth(secured);
      secured.addHook('onRequest', async (request) => {
        const now = await settings.get();
        if (now.maintenance && !may(request.user.role, 'overview')) throw new AppError(503, 'maintenance');
        const feature = featureOf(request.method, request.routeOptions.url);
        if (feature && now.features[feature] === false) throw new AppError(503, 'feature_off');
      });
      for (const routes of [
        accountRoutes, conversationRoutes, chatRoutes, fileRoutes, mediaRoutes, recordRoutes,
        actionRoutes, studioRoutes, voiceRoutes, characterRoutes, usageRoutes, adminRoutes, githubRoutes, billingRoutes, supportRoutes, platformRoutes,
      ]) await secured.register(routes);
    });
  }, { prefix: '/v1' });

  if (config.REMINDER_WORKER && config.NODE_ENV !== 'test') {
    const stop = startReminderWorker(app);
    app.addHook('onClose', async () => stop());
  }
  return app;
}
