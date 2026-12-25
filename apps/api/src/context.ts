import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AiRouter, CallContext } from './ai/router.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { ok } from './db.ts';
import { AppError } from './errors.ts';
import type { PageReader } from './research/page.ts';
import type { GitHub } from './research/github.ts';
import type { Role, UsageKind } from '@whsto/core';

export interface Services { config: Config; admin: Db; ai: AiRouter; readPage: PageReader; github: GitHub }
export interface User { id: string; email: string; role: Role; db: Db; token: string }

declare module 'fastify' {
  interface FastifyInstance { services: Services }
  interface FastifyRequest { user: User }
}

/** Aborts when the client disconnects before the response is complete. */
export function callContext(request: FastifyRequest, reply: FastifyReply, task: string): CallContext {
  const controller = new AbortController();
  reply.raw.once('close', () => {
    if (!reply.raw.writableEnded) controller.abort();
  });
  return { userId: request.user.id, task, signal: controller.signal };
}

export async function consume(app: FastifyInstance, userId: string, kind: UsageKind, amount = 1) {
  const result = ok(await app.services.admin.rpc('consume_usage', { p_user: userId, p_kind: kind, p_amount: amount })) as
    { allowed: boolean; period?: string; limit?: number };
  if (!result.allowed) throw new AppError(429, 'usage_limit', { kind, period: result.period, limit: result.limit });
}
export async function release(app: FastifyInstance, userId: string, kind: UsageKind, amount = 1) {
  const { error } = await app.services.admin.rpc('release_usage', { p_user: userId, p_kind: kind, p_amount: amount });
  if (error) app.log.error({ err: error }, 'could not release usage');
}

/** Per-user limit for routes that cost money. */
export const aiRateLimit = {
  config: { rateLimit: { max: 20, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (r: FastifyRequest) => `user:${r.user.id}` } },
};
export const strictRateLimit = {
  config: { rateLimit: { max: 5, timeWindow: '5 minutes', hook: 'preHandler' as const, keyGenerator: (r: FastifyRequest) => `user:${r.user.id}` } },
};
