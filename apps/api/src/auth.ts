import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Role } from '@whsto/core';
import { createUserDb, ok } from './db.ts';
import { AppError } from './errors.ts';

const TTL = 30_000;
const cache = new Map<string, { id: string; email: string; role: Role; until: number }>();
const keyOf = (token: string) => createHash('sha256').update(token).digest('base64');

const tokenOf = (request: FastifyRequest) => /^Bearer (\S{20,4096})$/.exec(request.headers.authorization ?? '')?.[1];

/**
 * Who a request counts against. Whole mobile networks share one address, so people are counted one by one,
 * but only with a token that was already checked: a made-up one counts against its address.
 */
export function callerOf(request: FastifyRequest): string {
  const token = tokenOf(request);
  const entry = token && cache.get(keyOf(token));
  return entry && entry.until > Date.now() ? `person:${entry.id}` : request.ip;
}

/** Makes a logout or revoked session take effect at once on this instance. */
export function forgetUser(userId: string) {
  for (const [key, entry] of cache) if (entry.id === userId) cache.delete(key);
}

/**
 * Asks Supabase Auth about each token instead of only checking its signature, so revoked
 * sessions, suspended and deleted accounts stop working within TTL.
 */
export function registerAuth(app: FastifyInstance) {
  const { admin, config } = app.services;
  app.addHook('onRequest', async (request) => {
    const token = tokenOf(request);
    if (!token) throw new AppError(401, 'unauthorized');
    const key = keyOf(token);
    let entry = cache.get(key);
    if (!entry || entry.until < Date.now()) {
      cache.delete(key);
      const { data, error } = await admin.auth.getUser(token);
      if (error || !data.user) {
        if (error?.status && error.status >= 500) throw error;
        throw new AppError(401, 'unauthorized');
      }
      const access = ok(await admin.from('user_access').select('role, suspended_at').eq('user_id', data.user.id))[0];
      if (access?.suspended_at) throw new AppError(403, 'suspended');
      entry = { id: data.user.id, email: data.user.email ?? '', role: (access?.role ?? 'user') as Role, until: Date.now() + TTL };
      if (cache.size > 5000) cache.clear();
      cache.set(key, entry);
    }
    request.user = { id: entry.id, email: entry.email, role: entry.role, token, db: createUserDb(config, token) };
  });
}
