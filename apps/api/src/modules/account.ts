import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MAX_IMAGE_BYTES, profileUpdateSchema, readCharacter, type Profile, type Summary } from '@whsto/core';
import { forgetUser } from '../auth.ts';
import { strictRateLimit, type User } from '../context.ts';
import { ok } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { detectFile } from '../files/detect.ts';
import { MEDIA_COLUMNS } from '../media/jobs.ts';

const COLUMNS = 'id, display_name, avatar_path, locale, theme, timezone, memory_enabled, notifications_enabled, username, notify_creations, notify_account, notify_news, notify_promos, character';
const EXPORTED = ['profiles', 'conversations', 'messages', 'attachments', 'memories', 'tasks', 'reminders',
  'documents', 'action_proposals', 'action_logs', 'usage_records', 'media', 'notifications'];

export async function accountRoutes(app: FastifyInstance) {
  const { admin, config } = app.services;

  async function present(user: User, row: Record<string, unknown>): Promise<Profile> {
    const { avatar_path, ...rest } = row;
    const signed = avatar_path ? await admin.storage.from('avatars').createSignedUrl(avatar_path as string, 3600) : null;
    return { ...rest, character: readCharacter(rest.character), email: user.email, role: user.role, avatar_url: signed?.data?.signedUrl ?? null } as Profile;
  }
  const profile = async (user: User) => ok(await user.db.from('profiles').select(COLUMNS).eq('id', user.id).single());

  app.get('/me', async ({ user }) => present(user, await profile(user)));

  app.patch('/me', async ({ user, body }) => {
    const changes = profileUpdateSchema.parse(body);
    if (!Object.keys(changes).length) throw new AppError(400, 'validation');
    if (changes.character && (await app.services.settings.get()).wardrobe_off.includes(changes.character.outfit)) throw new AppError(409, 'outfit_off');
    const saved = await user.db.from('profiles').update(changes).eq('id', user.id).select(COLUMNS).single();
    // Names the app keeps for itself look the same as names somebody else has.
    if (changes.username && (saved.error?.code === '23505' || saved.error?.code === '23514')) throw new AppError(409, 'username_taken');
    return present(user, ok(saved));
  });

  app.get('/me/summary', async ({ user }): Promise<Summary> => {
    const count = async (table: string, kind?: string) => {
      const all = user.db.from(table).select('id', { count: 'exact', head: true });
      return (await (kind ? all.eq('kind', kind).eq('status', 'ready') : all).throwOnError()).count ?? 0;
    };
    const [images, videos, sounds, files, chats, storage, account, github] = await Promise.all([
      count('media', 'image'), count('media', 'video'), count('media', 'audio'), count('attachments'), count('conversations'),
      admin.rpc('storage_used', { p_user: user.id }), admin.from('profiles').select('created_at').eq('id', user.id).single(),
      admin.from('github_connections').select('login').eq('user_id', user.id).maybeSingle().throwOnError(),
    ]);
    return { joined_at: (ok(account) as { created_at: string }).created_at, images, videos, sounds, files, chats, storage_used: Number(ok(storage)), github: (github.data as { login: string } | null)?.login ?? null };
  });

  async function setAvatar(user: User, path: string | null) {
    const { avatar_path: old } = await profile(user);
    const row = ok(await admin.from('profiles').update({ avatar_path: path }).eq('id', user.id).select(COLUMNS).single());
    if (old) await admin.storage.from('avatars').remove([old]);
    return present(user, row);
  }
  app.post('/me/avatar', async (request) => {
    const file = await request.file({ limits: { fileSize: MAX_IMAGE_BYTES } });
    if (!file) throw new AppError(400, 'validation');
    const data = await file.toBuffer();
    const type = await detectFile(file.filename, data);
    if (type.kind !== 'image') throw new AppError(415, 'file_type');
    const path = `${request.user.id}/${randomUUID()}.${type.ext}`;
    const { error } = await admin.storage.from('avatars').upload(path, data, { contentType: type.mime });
    if (error) throw error;
    return setAvatar(request.user, path);
  });
  app.delete('/me/avatar', async ({ user }) => setAvatar(user, null));

  app.get('/me/sessions', async ({ user }) => ok(await user.db.rpc('list_my_sessions')));
  app.delete('/me/sessions/:id', async (request, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    const removed = await request.user.db.rpc('revoke_my_session', { p_session: id });
    if (removed.error) throw removed.error;
    if (!removed.data) throw notFound();
    forgetUser(request.user.id);
    return reply.status(204).send();
  });

  app.get('/me/export', strictRateLimit, async ({ user }, reply) => {
    const tables = await Promise.all(EXPORTED.map(async (table) => {
      const rows: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const page = ok(await user.db.from(table).select(table === 'media' ? MEDIA_COLUMNS : '*').order('created_at').range(from, from + 999));
        rows.push(...page);
        if (page.length < 1000) return [table, rows] as const;
      }
    }));
    // No client can read these, so the server does, for this person only.
    const kept = await Promise.all((Object.entries({
      support_tickets: 'id, topic, subject, status, created_at, support_messages(staff, body, created_at)', subscriptions: 'plan_id, source, starts_at, ends_at, ended_at, created_at',
      credit_entries: 'amount, balance, reason, kind, created_at', payments: 'provider, plan_id, amount, currency, status, created_at',
    })).map(async ([table, columns]) => [table, ok(await admin.from(table).select(columns).eq('user_id', user.id).order('created_at').limit(1000))] as const));
    return reply.header('content-disposition', 'attachment; filename="whsto-ai-data.json"')
      .send({ exported_at: new Date().toISOString(), email: user.email, ...Object.fromEntries([...tables, ...kept]) });
  });

  // Asks for the password again, so an unlocked device is not enough to destroy an account.
  app.delete('/me', strictRateLimit, async ({ user, body }, reply) => {
    const { password } = z.strictObject({ password: z.string().min(1).max(200) }).parse(body);
    const client = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.auth.signInWithPassword({ email: user.email, password });
    if (error) throw error.status && error.status >= 500 ? error : new AppError(403, 'password');
    if (user.role === 'platform_owner') {
      const others = ok(await admin.from('user_access').select('user_id').eq('role', 'platform_owner').neq('user_id', user.id));
      if (!others.length) throw new AppError(409, 'last_owner');
    }
    // Files first: database rows cascade with the account, stored objects do not.
    for (const area of ['attachments', 'avatars', 'media', 'originals'] as const) await app.services.storage.clear(area, user.id);
    const removed = await admin.auth.admin.deleteUser(user.id);
    if (removed.error) throw removed.error;
    forgetUser(user.id);
    app.log.info({ user: user.id }, 'account deleted');
    return reply.status(204).send();
  });
}
