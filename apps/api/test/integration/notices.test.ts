import { execFileSync } from 'node:child_process';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTranslator, noticeText, type AppNotification, type Campaign, type Summary } from '@whsto/core';
import { createMock } from '../../src/ai/providers/mock.ts';
import { deliverNotices } from '../../src/jobs/reminders.ts';
import { admin, createUser, startApi, type TestUser } from './setup.ts';

const sql = (query: string) => execFileSync('docker', ['exec', '-i', 'supabase_db_whsto-ai', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtAc', query], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
let api: { app: FastifyInstance; url: string };
let boss: TestUser;
beforeAll(async () => {
  api = await startApi(createMock());
  boss = await createUser(api.url);
  sql(`insert into public.user_access (user_id, role) values ('${boss.id}', 'admin')`);
});
afterAll(() => api.app.close());
afterEach(() => vi.unstubAllGlobals());
const notices = async (u: TestUser) => (await u.json('GET', '/v1/notifications')).body as AppNotification[];
const codes = async (u: TestUser) => (await notices(u)).map((n) => n.code);

describe('profile', () => {
  it('has a username nobody else can take, and none of the app’s own', async () => {
    const [a, b] = await Promise.all([createUser(api.url), createUser(api.url)]);
    const name = `u${a.id.replaceAll('-', '').slice(0, 15)}`;
    expect((await a.json('PATCH', '/v1/me', { username: name.toUpperCase() })).body.username).toBe(name);
    expect((await b.json('PATCH', '/v1/me', { username: name })).body.error.code).toBe('username_taken');
    expect((await b.json('PATCH', '/v1/me', { username: 'whsto_ai' })).body.error.code).toBe('username_taken');
    for (const bad of ['ab', '1abc', 'with space', 'عربي', 'x'.repeat(21)]) expect((await b.json('PATCH', '/v1/me', { username: bad })).status).toBe(400);
    expect((await a.json('PATCH', '/v1/me', { username: null })).body.username).toBeNull();
  });
  it('sums up only one’s own things', async () => {
    const u = await createUser(api.url);
    await u.upload('a.txt', 'hello');
    sql(`insert into public.media (user_id, kind, tool, status, path, sha256) values ('${u.id}', 'image', 'generate', 'ready', gen_random_uuid()::text, repeat('a', 64)), ('${u.id}', 'video', 'montage', 'failed', null, null), ('${boss.id}', 'video', 'montage', 'ready', gen_random_uuid()::text, repeat('b', 64))`);
    expect((await u.json('GET', '/v1/me/summary')).body as Summary).toMatchObject({ images: 1, videos: 0, sounds: 0, files: 1, chats: 0, github: null });
  });
});

describe('notices', () => {
  it('tell about slow and failed creations, unless switched off', async () => {
    const u = await createUser(api.url);
    const make = (age: string, status: string) => sql(`with m as (insert into public.media (user_id, kind, tool, status, created_at) values ('${u.id}', 'video', 'montage', 'running', now() - interval '${age}') returning id) select id from m`)
      && sql(`update public.media set status = '${status}', path = gen_random_uuid()::text, sha256 = repeat('a', 64) where user_id = '${u.id}' and status = 'running'`);
    make('1 second', 'ready');
    expect(await notices(u)).toEqual([]);
    make('1 minute', 'ready');
    make('1 second', 'failed');
    expect((await codes(u)).sort()).toEqual(['media_failed', 'media_ready']);
    await u.json('PATCH', '/v1/me', { notify_creations: false });
    make('1 minute', 'ready');
    expect(await notices(u)).toHaveLength(2);
    const ready = (await notices(u)).find((n) => n.code === 'media_ready')!;
    expect(noticeText(ready, createTranslator('ar'), 'ar').title).toBe('الفيديو جاهز');
    expect(ready.link).toBe('/create');
  });
  it('tell about credits, plans and their end, each once', async () => {
    const u = await createUser(api.url);
    await boss.json('POST', `/v1/admin/users/${u.id}/credits`, { amount: 12, note: '' });
    await boss.json('POST', `/v1/admin/users/${u.id}/plan`, { plan_id: 'plus', days: 30, note: '' });
    sql(`select public.move_credits('${u.id}', -5, 'use', 'message', null, '')`);
    sql(`select public.move_credits('${u.id}', -1, 'use', 'message', null, '')`);
    sql(`update public.subscriptions set ends_at = now() + interval '2 days', starts_at = now() - interval '28 days' where user_id = '${u.id}'`);
    sql('select public.notice_expiry()');
    sql('select public.notice_expiry()');
    expect((await codes(u)).sort()).toEqual(['credits_added', 'credits_low', 'plan_ending', 'plan_started']);
    const ending = (await notices(u)).find((n) => n.code === 'plan_ending')!;
    expect(noticeText(ending, createTranslator('en'), 'en').title).toMatch(/^Plus ends: /);
    sql(`update public.subscriptions set ends_at = now() - interval '1 minute' where user_id = '${u.id}'`);
    sql('select public.notice_expiry()');
    sql('select public.notice_expiry()');
    expect((await codes(u)).filter((c) => c === 'plan_ended')).toHaveLength(1);
  });
  it('always tell about a changed password, and about answers from support', async () => {
    const u = await createUser(api.url);
    await u.json('PATCH', '/v1/me', { notify_account: false, notify_news: false, notify_creations: false });
    expect((await admin.auth.admin.updateUserById(u.id, { password: 'Another-pass-9182' })).error).toBeNull();
    const ticket = (await u.json('POST', '/v1/support', { topic: 'idea', subject: 'My idea', body: 'x' })).body.id;
    await boss.json('POST', `/v1/admin/support/${ticket}`, { body: 'Thanks', close: false });
    const list = await notices(u);
    expect(list.map((n) => n.code).sort()).toEqual(['password_changed', 'support_answer']);
    expect(noticeText(list.find((n) => n.code === 'support_answer')!, createTranslator('en'), 'en').body).toBe('My idea');
  });
  it('reach the phone once, in the person’s language, and not after they were switched off', async () => {
    const [u, quiet] = await Promise.all([createUser(api.url), createUser(api.url)]);
    await u.json('PATCH', '/v1/me', { locale: 'fr' });
    await quiet.json('PATCH', '/v1/me', { notifications_enabled: false });
    sql(`insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[${u.id}]', '${u.id}', 'android'), ('ExponentPushToken[${quiet.id}]', '${quiet.id}', 'android')`);
    for (const x of [u, quiet]) await boss.json('POST', `/v1/admin/users/${x.id}/credits`, { amount: 40, note: '' });
    const sent: { to: string; body: string; data: { url: string } }[] = [];
    const real = fetch;
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url).startsWith('https://exp.host/')) return real(url, init);
      const part = JSON.parse(String(init!.body)) as typeof sent;
      sent.push(...part);
      return Response.json({ data: part.map(() => ({ status: 'ok' })) });
    });
    while (await deliverNotices(api.app) === 200);
    await deliverNotices(api.app);
    expect(sent.filter((m) => m.to.includes(u.id))).toEqual([expect.objectContaining({ body: 'Vous avez reçu 40 crédits', data: { url: '/plans' } })]);
    expect(sent.filter((m) => m.to.includes(quiet.id))).toEqual([]);
    expect(await notices(quiet)).toHaveLength(1);
  });
});

describe('campaigns', () => {
  const words = (x: string) => ({ ar: `${x} ar`, en: `${x} en`, fr: `${x} fr` });
  const send = (body: object, path = '') => boss.json('POST', `/v1/admin/campaigns${path}`, { title: words('T'), body: words('B'), link: '/plans', ...body });
  it('send offers only to people who agreed, and news to all who did not refuse', async () => {
    const [yes, no, arabic, refused] = await Promise.all([0, 1, 2, 3].map(() => createUser(api.url))) as [TestUser, TestUser, TestUser, TestUser];
    expect((await yes.json('GET', '/v1/me')).body.notify_promos).toBe(false);
    await yes.json('PATCH', '/v1/me', { notify_promos: true });
    await arabic.json('PATCH', '/v1/me', { locale: 'ar', notify_promos: true });
    await refused.json('PATCH', '/v1/me', { notify_news: false });
    expect(sql(`select promos_agreed_at is not null from public.profiles where id = '${yes.id}'`)).toBe('t');
    const users = [yes.id, no.id, arabic.id, refused.id];
    expect((await send({ kind: 'promo', audience: 'selected', users }, '/reach')).body).toEqual({ people: 2 });
    const [first] = (await send({ kind: 'promo', audience: 'selected', users })).body as Campaign[];
    expect(first).toMatchObject({ kind: 'promo', recipients: 2 });
    expect(await notices(no)).toEqual([]);
    expect((await notices(arabic))[0]).toMatchObject({ type: 'promo', title: 'T ar', body: 'B ar', link: '/plans' });
    expect((await send({ kind: 'news', audience: 'selected', users })).body[0].recipients).toBe(3);
    expect(await notices(refused)).toEqual([]);
    // Taking consent back takes effect at once, and the moment is cleared.
    await yes.json('PATCH', '/v1/me', { notify_promos: false });
    expect((await send({ kind: 'promo', audience: 'selected', users }, '/reach')).body.people).toBe(1);
    expect(sql(`select promos_agreed_at is null from public.profiles where id = '${yes.id}'`)).toBe('t');
  });
  it('choose people by plan, age and absence', async () => {
    const [pro, away] = await Promise.all([createUser(api.url), createUser(api.url)]);
    await boss.json('POST', `/v1/admin/users/${pro.id}/plan`, { plan_id: 'pro', days: 5, note: '' });
    sql(`update auth.users set last_sign_in_at = now() - interval '40 days', created_at = now() - interval '90 days' where id = '${away.id}'`);
    const reach = (campaign: string, id: string) => sql(`select count(*) from public.campaign_people(jsonb_populate_record(null::public.campaigns, '${campaign}'), null) c where c = '${id}'`);
    expect(reach('{"kind":"news","audience":"plan","plan_id":"pro"}', pro.id)).toBe('1');
    expect(reach('{"kind":"news","audience":"free"}', pro.id)).toBe('0');
    expect(reach('{"kind":"news","audience":"free"}', away.id)).toBe('1');
    expect(reach('{"kind":"news","audience":"inactive"}', away.id)).toBe('1');
    expect(reach('{"kind":"news","audience":"inactive"}', pro.id)).toBe('0');
    expect(reach('{"kind":"news","audience":"new"}', pro.id)).toBe('1');
    expect(reach('{"kind":"news","audience":"new"}', away.id)).toBe('0');
  });
  it('are for administrators, and refuse half-written ones', async () => {
    const u = await createUser(api.url);
    for (const [method, path] of [['GET', ''], ['POST', ''], ['POST', '/reach']] as const) expect((await u.json(method, `/v1/admin/campaigns${path}`, method === 'POST' ? {} : undefined)).status).toBe(403);
    expect((await send({ kind: 'promo', audience: 'selected' })).status).toBe(400);
    expect((await send({ kind: 'news', audience: 'plan' })).status).toBe(400);
    expect((await send({ kind: 'news', audience: 'all', link: 'javascript:x' })).status).toBe(400);
    expect((await admin.rpc('admin_send_campaign', { p_actor: u.id, p_data: {}, p_users: [], p_ip: null })).error?.code).toBe('42501');
    expect((await u.db.from('campaigns').select('id')).error?.code).toBe('42501');
    expect((await u.db.from('profiles').update({ promos_agreed_at: new Date().toISOString() }).eq('id', u.id)).error?.code).toBe('42501');
    expect((await u.db.from('notifications').insert({ user_id: boss.id, type: 'security', title: 'fake' })).error?.code).toBe('42501');
  });
});
