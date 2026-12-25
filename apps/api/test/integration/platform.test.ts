import { execFileSync } from 'node:child_process';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dictionaries, type AdminTicket, type Analytics, type Announcement, type AppInfo, type Faults, type SecurityReport, type StorageReport, type TicketDetail } from '@whsto/core';
import { createMock } from '../../src/ai/providers/mock.ts';
import { admin, createUser, startApi, type TestUser } from './setup.ts';

const sql = (query: string) => execFileSync('docker', ['exec', '-i', 'supabase_db_whsto-ai', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtAc', query], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
let api: { app: FastifyInstance; url: string };
let boss: TestUser;
let helper: TestUser;
let user: TestUser;
const app = async () => (await fetch(`${api.url}/v1/app`)).json() as Promise<AppInfo>;
const set = (key: string, value: unknown) => boss.json('POST', '/v1/admin/settings', { key, value });
const reset = () => sql(`update public.app_settings set value = v.value from (values ('features', '{}'::jsonb), ('maintenance', 'false'), ('support_open', 'true'), ('wardrobe_off', '[]'),
  ('watermark', '{"corner": "bottom-right", "size": 1, "opacity": 0.9}')) v(key, value) where app_settings.key = v.key; delete from public.text_overrides; delete from public.announcements; delete from public.error_logs`);

beforeAll(async () => {
  reset();
  api = await startApi(createMock());
  [boss, helper, user] = await Promise.all([1, 2, 3].map(() => createUser(api.url))) as [TestUser, TestUser, TestUser];
  sql(`insert into public.user_access (user_id, role) values ('${boss.id}', 'super_admin'), ('${helper.id}', 'support')`);
});
afterAll(async () => { reset(); await api.app.close(); });

describe('switches', () => {
  it('turn a feature off for everybody at once, and keep what people already have', async () => {
    const file = await user.upload('kept.txt', 'hello');
    expect((await set('features', { images: false, files: false, chat: true })).status).toBe(200);
    expect((await user.json('POST', '/v1/media/images', { tool: 'generate', prompt: 'x', style: 'none', ratio: '1:1', source: null })).body.error.code).toBe('feature_off');
    expect((await user.upload('b.txt', 'x')).body.error.code).toBe('feature_off');
    expect((await fetch(`${api.url}/v1/capabilities`).then((r) => r.json()))).toMatchObject({ image: false, image_edit: false, enlarge: false, video_tools: true });
    expect((await user.json('GET', '/v1/files')).body.items).toHaveLength(1);
    expect((await user.json('DELETE', `/v1/files/${file.body.id}`)).status).toBe(204);
    expect((await app()).features).toEqual({ images: false, files: false, chat: true });
    expect((await set('features', { rockets: false })).status).toBe(400);
    await set('features', {});
    expect((await user.upload('c.txt', 'x')).status).toBe(201);
  });
  it('close the app for work on it, except for staff', async () => {
    await set('maintenance', true);
    expect((await user.json('GET', '/v1/me')).body.error.code).toBe('maintenance');
    expect((await helper.json('GET', '/v1/me')).status).toBe(200);
    expect((await app()).maintenance).toBe(true);
    await set('maintenance', false);
    expect((await user.json('GET', '/v1/me')).status).toBe(200);
  });
  it('take an outfit out of the wardrobe, but never the first one', async () => {
    expect((await set('wardrobe_off', ['classic'])).status).toBe(400);
    await set('wardrobe_off', ['hero']);
    expect((await user.json('PATCH', '/v1/me', { character: { outfit: 'hero' } })).body.error.code).toBe('outfit_off');
    expect((await user.json('PATCH', '/v1/me', { character: { outfit: 'doctor' } })).status).toBe(200);
    await set('wardrobe_off', []);
  });
});

describe('the mark', () => {
  it('moves and grows where an administrator wants it, on new creations, and cannot be made to vanish', async () => {
    const look = { corner: 'top-left', size: 1.4, opacity: 1 };
    for (const bad of [{ ...look, size: 0 }, { ...look, opacity: 0.1 }, { ...look, corner: 'none' }, null]) expect((await set('watermark', bad)).status).toBe(400);
    expect(() => sql(`update public.app_settings set value = '{"corner":"top-left","size":1,"opacity":0}' where key = 'watermark'`)).toThrow(/must stay readable/);
    const preview = await boss.json('POST', '/v1/admin/watermark/preview', look);
    const picture = Buffer.from((preview.body.url as string).split(',')[1]!, 'base64');
    // The dark corner now holds something bright; the other corner is empty.
    const brightest = async (left: number, top: number) => (await sharp(picture).extract({ left, top, width: 160, height: 60 }).stats()).channels[0]!.max;
    expect(await brightest(0, 0)).toBeGreaterThan(230);
    expect((await set('watermark', look)).body.watermark).toEqual(look);
    const made = await user.json('POST', '/v1/media/images', { tool: 'generate', prompt: 'a cat', style: 'none', ratio: '1:1', source: null });
    let done = made.body;
    for (let i = 0; i < 60 && done.status === 'running'; i++) { await new Promise((r) => setTimeout(r, 200)); done = (await user.json('GET', `/v1/media/${made.body.id}`)).body; }
    expect(done.status).toBe('ready');
    const original = await admin.storage.from('originals').download(`${user.id}/${done.id}`);
    const [a, b] = await Promise.all([Buffer.from(await (await fetch(done.url)).arrayBuffer()), Buffer.from(await original.data!.arrayBuffer())]
      .map(async (p) => sharp(await p).resize(400, 400).removeAlpha().extract({ left: 0, top: 0, width: 150, height: 50 }).raw().toBuffer()));
    const difference = a!.reduce((sum, v, i) => sum + Math.abs(v - b![i]!), 0) / a!.length;
    expect(difference).toBeGreaterThan(10);
    reset();
  });
});

describe('words', () => {
  it('replace a text for everybody, keep its names, and go back to the original', async () => {
    const say = (body: object) => boss.json('POST', '/v1/admin/texts', body);
    expect((await say({ key: 'app.tagline', locale: 'ar', text: 'نص جديد' })).status).toBe(200);
    expect((await app()).texts).toEqual({ ar: { 'app.tagline': 'نص جديد' } });
    expect((await say({ key: 'no.such', locale: 'ar', text: 'x' })).status).toBe(400);
    expect(dictionaries.en['plans.per_day']).toContain('{n}');
    expect((await say({ key: 'plans.per_day', locale: 'en', text: 'every day' })).status).toBe(400);
    expect((await say({ key: 'plans.per_day', locale: 'en', text: 'daily {n}' })).status).toBe(200);
    await say({ key: 'app.tagline', locale: 'ar', text: null });
    expect((await app()).texts).toEqual({ en: { 'plans.per_day': 'daily {n}' } });
  });
  it('announce something in every language, for as long as it lasts', async () => {
    const every = (x: string) => ({ ar: x, en: x, fr: x });
    const base = { title: every('Hello'), body: every(''), tone: 'info', link: '/plans', enabled: true };
    const save = (body: object, id = '') => boss.json('POST', `/v1/admin/announcements${id && `/${id}`}`, body);
    expect((await save({ ...base, title: { en: 'only' } })).status).toBe(400);
    expect((await save({ ...base, link: 'javascript:alert(1)' })).status).toBe(400);
    const [first] = (await save(base)).body as Announcement[];
    await save({ ...base, title: every('Later'), starts_at: new Date(Date.now() + 3_600_000).toISOString() });
    await save({ ...base, title: every('Over'), starts_at: new Date(Date.now() - 7_200_000).toISOString(), ends_at: new Date(Date.now() - 3_600_000).toISOString() });
    expect((await app()).announcements.map((a) => a.title.en)).toEqual(['Hello']);
    await save({ ...base, enabled: false }, first!.id);
    expect((await app()).announcements).toEqual([]);
    expect((await save(base, boss.id)).status).toBe(404);
    expect((await boss.json('DELETE', `/v1/admin/announcements/${first!.id}`)).body).toHaveLength(2);
  });
});

describe('help', () => {
  it('goes from a person to staff and back, and nobody else reads it', async () => {
    const opened = await user.json('POST', '/v1/support', { topic: 'problem', subject: 'It stopped', body: 'The sound stops.' });
    expect(opened.status).toBe(201);
    const ticket = opened.body as TicketDetail;
    expect(ticket).toMatchObject({ status: 'open', messages: [{ staff: false, body: 'The sound stops.' }] });
    const other = await createUser(api.url);
    expect((await other.json('GET', `/v1/support/${ticket.id}`)).status).toBe(404);
    expect((await other.json('POST', `/v1/support/${ticket.id}/messages`, { body: 'x' })).status).toBe(404);
    expect((await other.json('GET', '/v1/admin/support')).status).toBe(403);
    const list = (await helper.json('GET', '/v1/admin/support?status=open')).body.items as AdminTicket[];
    expect(list.find((t) => t.id === ticket.id)).toMatchObject({ subject: 'It stopped', name: 'Test' });
    expect((await helper.json('POST', `/v1/admin/support/${ticket.id}`, { body: 'Try again now.', close: false })).body.status).toBe('answered');
    // Who answered stays inside.
    const seen = (await user.json('GET', `/v1/support/${ticket.id}`)).body;
    expect(seen.messages[1]).toEqual({ id: expect.any(Number), staff: true, body: 'Try again now.', created_at: expect.any(String) });
    expect(JSON.stringify(seen)).not.toContain(helper.id);
    expect((await user.json('POST', `/v1/support/${ticket.id}/messages`, { body: 'Still broken' })).body.status).toBe('open');
    expect((await user.json('POST', `/v1/support/${ticket.id}/close`)).body.status).toBe('closed');
    expect(sql(`select count(*) from public.audit_logs where action = 'support.answer' and target_id = '${ticket.id}' and detail::text not like '%Try again%'`)).toBe('1');
  });
  it('takes five open requests from one person, and can be closed', async () => {
    const u = await createUser(api.url);
    const ask = () => u.json('POST', '/v1/support', { topic: 'idea', subject: 's', body: 'b' });
    for (let i = 0; i < 5; i++) expect((await ask()).status).toBe(201);
    expect((await ask()).body.error.code).toBe('support_many');
    await set('support_open', false);
    expect((await ask()).body.error.code).toBe('support_closed');
    await set('support_open', true);
  });
});

describe('what administrators see', () => {
  it('counts use without anybody’s words', async () => {
    await user.chat('a very private sentence');
    const { body } = await helper.json('GET', '/v1/admin/analytics?days=7') as { body: Analytics };
    expect(body.days).toHaveLength(7);
    expect(body.days.at(-1)!.messages).toBeGreaterThan(0);
    expect(body.days.at(-1)!.signups).toBeGreaterThan(2);
    expect(body.tasks.find((t) => t.task === 'chat')!.calls).toBeGreaterThan(0);
    expect(body.creations.find((c) => c.tool === 'generate')!.total).toBeGreaterThan(0);
    expect(JSON.stringify(body)).not.toContain('private');
    const storage = (await boss.json('GET', '/v1/admin/storage')).body as StorageReport;
    expect(storage.kinds.map((k) => k.kind)).toContain('files');
    expect(storage.buckets.find((b) => b.bucket === 'originals')!.bytes).toBeGreaterThan(0);
  });
  it('keeps server faults, counted, without what was sent', async () => {
    const { ai } = api.app.services;
    const real = ai.can.bind(ai);
    ai.can = () => { throw new Error('Broken for "secret words" at https://x.example/?token=1'); };
    await fetch(`${api.url}/v1/capabilities`);
    await fetch(`${api.url}/v1/capabilities`);
    ai.can = real;
    await new Promise((r) => setTimeout(r, 300));
    const { body } = await boss.json('GET', '/v1/admin/faults') as { body: Faults };
    expect(body.server).toHaveLength(1);
    expect(body.server[0]).toMatchObject({ route: '/v1/capabilities', times: 2, message: 'Broken for … at …' });
    expect(body.system).toMatchObject({ simulator: true, node: process.version });
  });
  it('reports on security without a single secret', async () => {
    const { body } = await boss.json('GET', '/v1/admin/security') as { body: SecurityReport };
    expect(body.staff.map((s) => s.id)).toEqual(expect.arrayContaining([boss.id, helper.id]));
    expect(body.open_tables).toBe(0);
    expect(Object.values(body.server).every((v) => typeof v === 'boolean')).toBe(true);
  });
  it('is closed to people without the rights, in the API and in the database', async () => {
    const admins = [['GET', 'storage'], ['GET', 'faults'], ['GET', 'security'], ['GET', 'texts'], ['POST', 'texts'], ['GET', 'announcements'], ['POST', 'announcements'],
      ['POST', `announcements/${boss.id}`], ['DELETE', `announcements/${boss.id}`], ['POST', 'watermark/preview'], ['POST', 'settings']] as const;
    for (const [method, path] of admins) expect((await helper.json(method, `/v1/admin/${path}`, method === 'POST' ? {} : undefined)).status, path).toBe(403);
    for (const path of ['analytics', 'support', `support/${boss.id}`]) expect((await user.json('GET', `/v1/admin/${path}`)).status).toBe(403);
    expect((await admin.rpc('admin_set_text', { p_actor: helper.id, p_key: 'app.tagline', p_locale: 'ar', p_text: 'x', p_ip: null })).error?.code).toBe('42501');
    for (const table of ['text_overrides', 'announcements', 'error_logs', 'support_tickets', 'support_messages']) {
      expect((await user.db.from(table).select('*').limit(1)).error?.code, table).toBe('42501');
      expect((await admin.from(table).delete().neq('created_at', '')).error, table).not.toBeNull();
    }
    expect((await user.db.rpc('ask_support', { p_user: boss.id, p_ticket: null, p_topic: 'idea', p_subject: 'x', p_body: 'x' })).error?.code).toBe('42501');
  });
});
