import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { parseEventStream, type StreamEvent } from '@whsto/core';
import { buildApp } from '../../src/app.ts';
import { createMock } from '../../src/ai/providers/mock.ts';
import type { ProviderAdapter } from '../../src/ai/types.ts';
import { loadConfig } from '../../src/config.ts';

/** Runs against the local Supabase stack only, so it can never touch a hosted project. */
function localKeys(): Record<string, string> {
  const root = new URL('../../../../', import.meta.url).pathname;
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return Object.fromEntries([...out.matchAll(/^(\w+)="?(.*?)"?$/gm)].map((m) => [m[1]!, m[2]!]));
}
const keys = localKeys();
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(keys.API_URL ?? '')) throw new Error('Start the local database first: npm run db:start');

export const config = loadConfig({
  NODE_ENV: 'test', AI_MOCK: 'true', LOG_LEVEL: 'silent',
  SUPABASE_URL: keys.API_URL, SUPABASE_PUBLISHABLE_KEY: keys.PUBLISHABLE_KEY, SUPABASE_SECRET_KEY: keys.SECRET_KEY,
});
const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, options);
export const anon = () => createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, options);
export type BlobPart = NonNullable<ConstructorParameters<typeof Blob>[0]>[number];
export const PASSWORD = 'correct-horse-1';

/** The local stack speaks the same S3 protocol as R2, so it stands in for it. */
export const r2 = (bucket: string) => ({ R2_BUCKET: bucket, R2_ENDPOINT: keys.STORAGE_S3_URL!, R2_REGION: keys.S3_PROTOCOL_REGION!, R2_ACCESS_KEY_ID: keys.S3_PROTOCOL_ACCESS_KEY_ID!, R2_SECRET_ACCESS_KEY: keys.S3_PROTOCOL_ACCESS_KEY_SECRET! });

export async function startApi(adapter: ProviderAdapter = createMock(), { env, ...overrides }: Omit<NonNullable<Parameters<typeof buildApp>[1]>, 'adapters'> & { env?: Partial<typeof config> } = {}) {
  const app = await buildApp({ ...config, ...env }, { ...overrides, adapters: new Map([[adapter.id, adapter]]) });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  return { app, url };
}

export async function createUser(url: string) {
  const email = `test-${randomUUID()}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: 'Test', locale: 'ar' } });
  if (error) throw error;
  const db = anon();
  const login = await db.auth.signInWithPassword({ email, password: PASSWORD });
  if (login.error) throw login.error;
  const token = login.data.session.access_token;
  const call = async (method: string, path: string, body?: unknown, signal?: AbortSignal) => {
    const form = body instanceof FormData;
    return fetch(url + path, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}) },
      ...(body === undefined ? {} : { body: form ? body : JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
  };
  const json = async (method: string, path: string, body?: unknown) => {
    const r = await call(method, path, body);
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  const stream = async (path: string, body: unknown): Promise<StreamEvent[]> => {
    const r = await call('POST', path, body);
    if (!r.ok) throw Object.assign(new Error(await r.text()), { status: r.status });
    const events: StreamEvent[] = [];
    for await (const e of parseEventStream(r.body!)) events.push(e);
    return events;
  };
  const chat = (content: string, extra: object = {}) =>
    stream('/v1/chat', { request_id: randomUUID(), content, timezone: 'Africa/Algiers', locale: 'en', ...extra });
  const upload = (name: string, data: BlobPart, type = 'application/octet-stream') => {
    const form = new FormData();
    form.append('file', new Blob([data], { type }), name);
    return json('POST', '/v1/files', form);
  };
  return { id: data.user.id, email, token, db, call, json, stream, chat, upload };
}
export type TestUser = Awaited<ReturnType<typeof createUser>>;
export const pick = <T extends StreamEvent['type']>(events: StreamEvent[], type: T) =>
  events.filter((e): e is Extract<StreamEvent, { type: T }> => e.type === type);
