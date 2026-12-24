import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { createUserDb } from './db.ts';
import { AppError } from './errors.ts';

const TTL = 30_000;
const cache = new Map<string, { id: string; email: string; until: number }>();
const keyOf = (token: string) => createHash('sha256').update(token).digest('base64');

/** Makes a logout or revoked session take effect at once on this instance. */
export function forgetUser(userId: string) {
  for (const [key, entry] of cache) if (entry.id === userId) cache.delete(key);
}

/**
 * Asks Supabase Auth about each token instead of only checking its signature, so revoked
 * sessions and deleted accounts stop working within TTL.
 */
export function registerAuth(app: FastifyInstance) {
  const { admin, config } = app.services;
  app.addHook('onRequest', async (request) => {
    const token = /^Bearer (\S{20,4096})$/.exec(request.headers.authorization ?? '')?.[1];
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
      entry = { id: data.user.id, email: data.user.email ?? '', until: Date.now() + TTL };
      if (cache.size > 5000) cache.clear();
      cache.set(key, entry);
    }
    request.user = { id: entry.id, email: entry.email, token, db: createUserDb(config, token) };
  });
}
