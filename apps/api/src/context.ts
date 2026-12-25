import type { Storage } from './storage.ts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AiRouter, CallContext } from './ai/router.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { ok } from './db.ts';
import { AppError } from './errors.ts';
import type { Jobs } from './media/jobs.ts';
import type { PageReader } from './research/page.ts';
import type { PaymentProvider } from './payments/types.ts';
import type { GitHub } from './research/github.ts';
import type { Settings } from './settings.ts';
import type { Role, UsageKind } from '@whsto/core';

export interface Services { settings: Settings; config: Config; admin: Db; ai: AiRouter; readPage: PageReader; github: GitHub; payments: PaymentProvider | null; storage: Storage }
export interface User { id: string; email: string; role: Role; db: Db; token: string }

declare module 'fastify' {
  interface FastifyInstance { services: Services; jobs: Jobs }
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

/** What something used, kept to give exactly that back if it fails. */
export interface Charge { kind: UsageKind; amount: number; credits: number }
export async function consume(app: FastifyInstance, userId: string, kind: UsageKind, amount = 1): Promise<Charge> {
  const result = ok(await app.services.admin.rpc('consume_usage', { p_user: userId, p_kind: kind, p_amount: amount })) as
    { allowed: boolean; period?: string; limit?: number; credits?: number };
  if (!result.allowed) throw new AppError(429, 'usage_limit', { kind, period: result.period, limit: result.limit });
  return { kind, amount, credits: result.credits ?? 0 };
}
export async function release(app: FastifyInstance, userId: string, { kind, amount, credits }: Charge) {
  const { error } = await app.services.admin.rpc('release_usage', { p_user: userId, p_kind: kind, p_amount: amount, p_credits: credits });
  if (error) app.log.error({ err: error }, 'could not release usage');
}

/** Stops new files when a person's space is full. What they already have stays. */
export async function needRoom(app: FastifyInstance, userId: string, bytes = 1) {
  const { admin } = app.services;
  const [plan, used] = await Promise.all([admin.rpc('current_plan', { p_user: userId }), admin.rpc('storage_used', { p_user: userId })]);
  const limit = (ok(plan) as { storage_mb: number }).storage_mb * 1024 * 1024;
  if (Number(ok(used)) + bytes > limit) throw new AppError(403, 'storage_full', { limit });
}

/** Per-user limit for routes that cost money. */
export const aiRateLimit = {
  config: { rateLimit: { max: 20, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (r: FastifyRequest) => `user:${r.user.id}` } },
};
export const strictRateLimit = {
  config: { rateLimit: { max: 5, timeWindow: '5 minutes', hook: 'preHandler' as const, keyGenerator: (r: FastifyRequest) => `user:${r.user.id}` } },
};
