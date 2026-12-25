import { execFileSync } from 'node:child_process';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminModel, AdminUser, AuditEntry, Role } from '@whsto/core';
import type { ProviderAdapter } from '../../src/ai/types.ts';
import { admin, anon, createUser, PASSWORD, startApi, type TestUser } from './setup.ts';

/** What only an operator with database access can do. The local database runs in a container. */
const sql = (query: string) => execFileSync('docker', ['exec', '-i', 'supabase_db_whsto-ai', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtAc', query], { encoding: 'utf8' }).trim();

let apps: FastifyInstance[];
let owner: TestUser;
let boss: TestUser;
let helper: TestUser;
let user: TestUser;
const says = (id: string): ProviderAdapter => ({
  id,
  async *streamText(_m, _r, usage) { usage.input = 10; usage.output = 1; yield { type: 'text', text: 'ready' }; },
  listModels: async () => [
    { model: 'test/new-free', display_name: 'New', vision: true, context_tokens: 1000 },
    { model: 'test/new-paid', input_usd: 1, output_usd: 2 },
  ],
});
const role = (by: TestUser, on: TestUser, to: Role) => by.json('POST', `/v1/admin/users/${on.id}/role`, { role: to });

beforeAll(async () => {
  const api = await startApi(says('openrouter'));
  apps = [api.app];
  [owner, boss, helper, user] = await Promise.all([1, 2, 3, 4].map(() => createUser(api.url))) as [TestUser, TestUser, TestUser, TestUser];
  // Other owners may be left from an earlier run or from trying the app by hand.
  sql(`delete from public.user_access where role = 'platform_owner'; select public.bootstrap_platform_owner('${owner.id}')`);
});
afterAll(async () => {
  sql(`delete from public.ai_model_catalog where model like 'test/%'; delete from public.user_access where user_id = '${owner.id}'`);
  await Promise.all(apps.map((a) => a.close()));
});

describe('roles', () => {
  it('names one owner, once, and only a real confirmed account', () => {
    expect(() => sql(`select public.bootstrap_platform_owner('${user.id}')`)).toThrow(/already a platform owner/);
  });
  it('tells a person their role and refuses everything administrative to everybody else', async () => {
    expect((await owner.json('GET', '/v1/me')).body.role).toBe('platform_owner');
    expect((await user.json('GET', '/v1/me')).body.role).toBe('user');
    expect((await user.json('PATCH', '/v1/me', { role: 'admin' })).status).toBe(400);
    for (const [method, path] of [['GET', 'overview'], ['GET', 'users'], ['GET', `users/${owner.id}`], ['POST', `users/${user.id}/role`], ['POST', `users/${owner.id}/suspension`],
      ['POST', `users/${user.id}/limits`], ['GET', 'models'], ['PATCH', 'models/1'], ['POST', 'models/1/test'], ['POST', 'providers/openrouter/models'], ['PATCH', 'providers/openrouter'],
      ['GET', 'settings'], ['POST', 'settings'], ['POST', 'limits'], ['GET', 'audit']] as const) {
      const answer = await user.json(method, `/v1/admin/${path}`, method === 'GET' ? undefined : {});
      expect([answer.status, answer.body.error?.code], `${method} ${path}`).toEqual([403, 'forbidden']);
    }
  });
  it('lets each rank act only below itself, and nobody on themselves', async () => {
    expect((await role(owner, boss, 'super_admin')).body.user.role).toBe('super_admin');
    expect((await role(boss, helper, 'support')).status).toBe(200);
    expect((await role(boss, helper, 'super_admin')).status).toBe(403);
    expect((await role(boss, helper, 'platform_owner')).status).toBe(403);
    expect((await role(boss, owner, 'user')).status).toBe(403);
    expect((await role(boss, boss, 'platform_owner')).status).toBe(403);
    expect((await role(owner, owner, 'user')).status).toBe(403);
    expect((await role(helper, user, 'support')).status).toBe(403);
    expect((await role(owner, user, 'king' as Role)).status).toBe(400);
    // The database refuses too, whatever the server asks for.
    expect((await admin.rpc('admin_set_role', { p_actor: helper.id, p_target: user.id, p_role: 'admin', p_ip: null })).error?.code).toBe('42501');
  });
  it('keeps the last owner\'s account', async () => {
    const answer = await owner.json('DELETE', '/v1/me', { password: PASSWORD });
    expect([answer.status, answer.body.error.code]).toEqual([409, 'last_owner']);
  });
});

describe('people', () => {
  it('finds accounts and shows their use', async () => {
    const found = (await helper.json('GET', `/v1/admin/users?q=${encodeURIComponent(user.email)}`)).body.items as AdminUser[];
    expect(found).toMatchObject([{ id: user.id, role: 'user', confirmed: true, suspended_at: null }]);
    expect((await helper.json('GET', '/v1/admin/users?q=100%25')).body.items).toEqual([]);
    expect((await helper.json('GET', '/v1/admin/users?role=super_admin')).body.items.map((u: AdminUser) => u.id)).toContain(boss.id);
    expect((await helper.json('GET', `/v1/admin/users/${user.id}`)).body.limits).toHaveLength(7);
    expect((await helper.json('GET', '/v1/admin/overview')).body.days).toHaveLength(14);
  });
  it('suspends an account at once, and gives it back', async () => {
    expect((await helper.json('POST', `/v1/admin/users/${user.id}/suspension`, { suspended: true })).status).toBe(403);
    expect((await boss.json('POST', `/v1/admin/users/${owner.id}/suspension`, { suspended: true })).status).toBe(403);
    expect((await user.json('GET', '/v1/me')).status).toBe(200);
    const { body } = await boss.json('POST', `/v1/admin/users/${user.id}/suspension`, { suspended: true, reason: 'spam' });
    expect(body.user).toMatchObject({ suspended_reason: 'spam' });
    expect((await user.json('GET', '/v1/me')).status).toBeGreaterThanOrEqual(401);
    expect((await anon().auth.signInWithPassword({ email: user.email, password: PASSWORD })).error?.code).toBe('user_banned');
    await boss.json('POST', `/v1/admin/users/${user.id}/suspension`, { suspended: false });
    expect((await anon().auth.signInWithPassword({ email: user.email, password: PASSWORD })).error).toBeNull();
  });
  it('gives one person their own limits and takes them back', async () => {
    const limit = async (body: object) => (await boss.json('POST', `/v1/admin/users/${helper.id}/limits`, body)).body.limits?.find((l: { kind: string }) => l.kind === 'message');
    expect(await limit({ kind: 'message', daily: 7, monthly: 9 })).toMatchObject({ daily: 7, monthly: 9, source: 'own' });
    expect((await helper.json('GET', '/v1/usage')).body.rows[0].day.limit).toBe(7);
    expect(await limit({ kind: 'message', daily: null, monthly: null })).toMatchObject({ source: 'everyone' });
    expect(await limit({ kind: 'message', daily: -1, monthly: 9 })).toBeUndefined();
  });
});

describe('model hub', () => {
  const hub = async (by = boss) => (await by.json('GET', '/v1/admin/models')).body as { models: AdminModel[]; providers: { id: string; connected: boolean }[] };
  const model = async (name: string) => (await hub()).models.find((m) => m.model === name)!;
  beforeAll(async () => { await role(owner, helper, 'admin'); });

  it('says which providers are connected without showing any key', async () => {
    const all = await hub();
    expect(all.providers.filter((p) => p.connected).map((p) => p.id)).toEqual(['openrouter']);
    expect(JSON.stringify(all)).not.toMatch(/api_?key|secret/i);
  });
  it('adds a provider\'s own list switched off, and keeps it off until approved', async () => {
    expect((await helper.json('POST', '/v1/admin/providers/openrouter/models')).body.added).toBe(2);
    expect((await helper.json('POST', '/v1/admin/providers/openrouter/models')).body.added).toBe(0);
    expect((await helper.json('POST', '/v1/admin/providers/anthropic/models')).status).toBe(503);
    const free = await model('test/new-free');
    const paid = await model('test/new-paid');
    expect(free).toMatchObject({ enabled: false, approved_at: null, billing: 'free', vision: true, context_tokens: 1000 });
    expect(paid).toMatchObject({ enabled: false, billing: 'paid', output_usd_per_mtok: 2 });
    const change = (by: TestUser, id: number, body: object) => by.json('PATCH', `/v1/admin/models/${id}`, body);
    expect((await change(helper, free.id, { enabled: true })).status).toBe(400);
    expect((await change(helper, free.id, { approved: true })).status).toBe(403);
    expect((await change(boss, free.id, { approved: true })).status).toBe(200);
    expect((await change(helper, free.id, { enabled: true, strengths: ['coding'], quality: 3 })).status).toBe(200);
    expect(await model('test/new-free')).toMatchObject({ enabled: true, strengths: ['coding'], quality: 3 });
    expect((await change(boss, paid.id, { approved: true })).status).toBe(200);
    expect((await change(helper, paid.id, { enabled: true })).status).toBe(403);
    // Calling a paid model free would get round that.
    expect((await change(helper, paid.id, { billing: 'free' })).status).toBe(403);
    expect((await change(boss, free.id, { approved: false })).status).toBe(200);
    expect(await model('test/new-free')).toMatchObject({ enabled: false, approved_at: null });
    expect((await change(boss, free.id, { provider_id: 'x' })).status).toBe(400);
    expect((await change(boss, free.id, {})).status).toBe(400);
  });
  it('tests a model for real and records the call', async () => {
    const free = await model('test/new-free');
    expect((await helper.json('POST', `/v1/admin/models/${free.id}/test`)).body).toMatchObject({ ok: true, error: null });
    expect((await helper.json('POST', `/v1/admin/models/${(await model('test/new-paid')).id}/test`)).status).toBe(403);
    expect((await admin.from('usage_records').select('task').eq('user_id', helper.id)).data).toEqual([{ task: 'model_test' }]);
  });
});

describe('settings and trail', () => {
  it('changes limits and settings by rank, and checks values', async () => {
    const before = (await helper.json('GET', '/v1/admin/settings')).body;
    expect((await helper.json('POST', '/v1/admin/settings', { key: 'paid_models', value: false })).status).toBe(403);
    expect((await boss.json('POST', '/v1/admin/settings', { key: 'paid_models', value: 'no' })).status).toBe(400);
    expect((await boss.json('POST', '/v1/admin/settings', { key: 'other', value: 1 })).status).toBe(400);
    expect((await boss.json('POST', '/v1/admin/settings', { key: 'paid_models', value: false })).body.paid_models).toBe(false);
    await boss.json('POST', '/v1/admin/settings', { key: 'paid_models', value: before.paid_models });
    const voice = before.limits.find((l: { kind: string }) => l.kind === 'voice');
    expect((await helper.json('POST', '/v1/admin/limits', { ...voice, daily: voice.daily + 1 })).status).toBe(200);
    expect((await helper.json('POST', '/v1/admin/limits', voice)).body).toEqual(before);
  });
  it('has an entry for every change, with who, what and from where', async () => {
    const trail = (await helper.json('GET', '/v1/admin/audit')).body.items as AuditEntry[];
    const mine = trail.filter((e) => [owner.id, boss.id, helper.id].includes(e.actor_id!));
    for (const action of ['user.role', 'user.suspend', 'user.restore', 'limit.set', 'model.discover', 'model.update', 'setting.set']) {
      expect(mine.map((e) => e.action), action).toContain(action);
    }
    expect(mine.find((e) => e.action === 'user.suspend')).toMatchObject({ actor_role: 'super_admin', actor: 'Test', target_id: user.id, detail: { reason: 'spam' }, ip: '127.0.0.1' });
    expect(mine.find((e) => e.action === 'user.role' && e.target_id === boss.id)).toMatchObject({ detail: { from: 'user', to: 'super_admin' } });
  });
});
