import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anon, createUser, pick, startApi, type TestUser } from './setup.ts';

/** Attacks the database directly with real user tokens, bypassing our API. */
let app: FastifyInstance;
let alice: TestUser;
let bob: TestUser;
let conversation: string;
const OWNED = ['conversations', 'messages', 'attachments', 'message_attachments', 'memories', 'tasks', 'reminders', 'documents',
  'action_proposals', 'action_approvals', 'action_logs', 'usage_records', 'usage_counters', 'notifications'];

beforeAll(async () => {
  const api = await startApi();
  app = api.app;
  [alice, bob] = await Promise.all([createUser(api.url), createUser(api.url)]);
  const file = await alice.upload('note.txt', 'private text');
  const events = await alice.chat('Add a task', { attachment_ids: [file.body.id] });
  conversation = pick(events, 'start')[0]!.conversation.id;
  const action = pick(events, 'action')[0]!.action;
  await alice.json('POST', `/v1/actions/${action.id}/decision`, { decision: 'approved', payload_hash: action.payload_hash });
  await alice.json('POST', '/v1/memories', { content: 'secret' });
  await alice.json('POST', '/v1/documents', { content: 'secret' });
  const reminder = await alice.json('POST', '/v1/reminders', { title: 'secret', remind_at: '2035-01-01T00:00:00Z', timezone: 'UTC' });
  await admin.from('notifications').insert({ user_id: alice.id, type: 'reminder', title: 'secret', reminder_id: reminder.body.id });
});
afterAll(() => app?.close());

describe('row level security', () => {
  it.each(OWNED)('%s: the owner sees rows, others and anonymous visitors see none', async (table) => {
    const own = await alice.db.from(table).select('*');
    expect(own.error).toBeNull();
    expect(own.data!.length).toBeGreaterThan(0);
    expect((await bob.db.from(table).select('*').eq('user_id', alice.id)).data).toEqual([]);
    expect((await anon().from(table).select('*')).error).not.toBeNull();
  });

  it('hides other profiles', async () => {
    expect((await bob.db.from('profiles').select('id')).data).toEqual([{ id: bob.id }]);
  });

  it('blocks changing or deleting another user\'s rows', async () => {
    for (const table of ['conversations', 'memories', 'tasks', 'reminders', 'documents']) {
      expect((await bob.db.from(table).delete().eq('user_id', alice.id).select()).data, table).toEqual([]);
      expect((await bob.db.from(table).update({ user_id: bob.id }).eq('user_id', alice.id).select()).data, table).toEqual([]);
      expect((await admin.from(table).select('id').eq('user_id', alice.id)).data!.length, table).toBeGreaterThan(0);
    }
  });

  it('blocks writing rows for another user or attaching to their data', async () => {
    expect((await bob.db.from('tasks').insert({ user_id: alice.id, title: 'x' })).error?.code).toBe('42501');
    const task = (await alice.db.from('tasks').select('id').limit(1).single()).data!;
    const linked = await bob.db.from('reminders').insert({ user_id: bob.id, title: 'x', task_id: task.id, anchor_at: '2035-01-01', remind_at: '2035-01-01' });
    expect(linked.error?.code).toBe('23503');
  });

  it('keeps roles and the administrators\' trail away from every client, and the trail unchangeable for the server', async () => {
    for (const table of ['user_access', 'audit_logs', 'ai_model_catalog', 'ai_providers', 'app_settings']) {
      expect((await bob.db.from(table).select('*')).error?.code, table).toBe('42501');
    }
    expect((await bob.db.from('user_access').insert({ user_id: bob.id, role: 'platform_owner' })).error?.code).toBe('42501');
    for (const [name, args] of Object.entries({
      admin_set_role: { p_actor: bob.id, p_target: bob.id, p_role: 'admin', p_ip: null }, bootstrap_platform_owner: { p_user: bob.id },
      write_audit: { p_actor: bob.id, p_role: 'x', p_action: 'x', p_type: 'x', p_target: 'x', p_detail: {}, p_ip: 'x' },
    })) expect((await bob.db.rpc(name, args)).error?.code, name).toBe('42501');
    expect((await admin.rpc('bootstrap_platform_owner', { p_user: bob.id })).error?.code).toBe('42501');
    expect((await admin.from('user_access').insert({ user_id: bob.id, role: 'admin' })).error?.code).toBe('42501');
    expect((await admin.from('audit_logs').delete().gt('id', 0)).error?.code).toBe('42501');
  });

  it('blocks forging server-written data, even one\'s own', async () => {
    const attempts = [
      bob.db.from('messages').insert({ user_id: bob.id, conversation_id: conversation, role: 'assistant' }),
      bob.db.from('action_proposals').insert({ user_id: bob.id, type: 'create_task', payload: {}, origin: 'chat' }),
      alice.db.from('action_proposals').update({ status: 'executed' }).eq('user_id', alice.id),
      alice.db.from('action_logs').delete().eq('user_id', alice.id),
      alice.db.from('usage_counters').update({ used: 0 }).eq('user_id', alice.id),
      alice.db.from('user_usage_limits').insert({ user_id: alice.id, kind: 'message', daily: 99999 }),
      alice.db.from('usage_limits').update({ daily: 99999 }).eq('kind', 'message'),
      alice.db.from('profiles').update({ avatar_path: 'x' }).eq('id', alice.id),
      alice.db.from('notifications').update({ title: 'x' }).eq('user_id', alice.id),
    ];
    for (const [i, attempt] of attempts.entries()) expect((await attempt).error?.code, String(i)).toBe('42501');
  });

  it('hides server configuration and privileged functions', async () => {
    for (const table of ['ai_providers', 'ai_model_catalog', 'app_settings', 'push_tokens']) {
      expect((await alice.db.from(table).select('*')).error?.code, table).toBe('42501');
    }
    const calls: [string, object][] = [
      ['consume_usage', { p_user: alice.id, p_kind: 'message' }], ['release_usage', { p_user: alice.id, p_kind: 'message' }],
      ['decide_action', { p_user: alice.id, p_proposal: alice.id, p_hash: '', p_decision: 'approved' }],
      ['claim_due_reminders', {}], ['ai_spend_today', {}],
    ];
    for (const [name, args] of calls) expect((await alice.db.rpc(name, args)).error, name).not.toBeNull();
    expect((await anon().rpc('list_my_sessions')).error).not.toBeNull();
  });

  it('keeps the audit trail append-only for the server too', async () => {
    expect((await admin.from('action_logs').delete().eq('user_id', alice.id)).error?.code).toBe('42501');
    expect((await admin.from('action_logs').update({ event: 'edited' }).eq('user_id', alice.id)).error?.code).toBe('42501');
  });
});

describe('storage', () => {
  it('serves files to their owner only and accepts no direct uploads', async () => {
    const { data: row } = await admin.from('attachments').select('storage_path').eq('user_id', alice.id).single();
    expect((await alice.db.storage.from('attachments').download(row!.storage_path)).error).toBeNull();
    expect((await bob.db.storage.from('attachments').download(row!.storage_path)).error).not.toBeNull();
    expect((await anon().storage.from('attachments').download(row!.storage_path)).error).not.toBeNull();
    expect((await bob.db.storage.from('attachments').upload(`${bob.id}/x.txt`, 'x')).error).not.toBeNull();
    expect((await bob.db.storage.from('attachments').remove([row!.storage_path])).data).toEqual([]);
    expect((await alice.db.storage.from('attachments').download(row!.storage_path)).error).toBeNull();
  });
});

describe('API access', () => {
  it('rejects missing and invalid tokens', async () => {
    const base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    for (const headers of [{}, { authorization: 'Bearer not-a-real-token-at-all' }] as Record<string, string>[]) {
      expect((await fetch(`${base}/v1/tasks`, { headers })).status).toBe(401);
    }
  });
  it('answers 404 for another user\'s items', async () => {
    const id = async (table: string) => (await admin.from(table).select('id').eq('user_id', alice.id).limit(1).single()).data!.id as string;
    const paths: [string, string, unknown?][] = [
      ['GET', `/v1/conversations/${conversation}/messages`], ['PATCH', `/v1/conversations/${conversation}`, { title: 'x' }],
      ['DELETE', `/v1/conversations/${conversation}`], ['PATCH', `/v1/tasks/${await id('tasks')}`, { title: 'x' }],
      ['DELETE', `/v1/memories/${await id('memories')}`], ['GET', `/v1/files/${await id('attachments')}/url`],
      ['DELETE', `/v1/files/${await id('attachments')}`], ['POST', `/v1/files/${await id('attachments')}/tasks`, { timezone: 'UTC', locale: 'en' }],
      ['POST', `/v1/actions/${await id('action_proposals')}/decision`, { decision: 'approved', payload_hash: 'a'.repeat(64) }],
      ['PATCH', `/v1/actions/${await id('action_proposals')}`, { payload: { title: 'x' } }],
    ];
    for (const [method, path, body] of paths) expect((await bob.json(method, path, body)).status, `${method} ${path}`).toBe(404);
    await expect(bob.chat('hi', { conversation_id: conversation })).rejects.toMatchObject({ status: 404 });
    await expect(bob.chat('hi', { attachment_ids: [await id('attachments')] })).rejects.toMatchObject({ status: 404 });
  });
});
