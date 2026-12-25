import type { FastifyInstance } from 'fastify';
import { createTranslator, LOCALES, noticeText, type AppNotification } from '@whsto/core';
import { ok } from '../db.ts';
import { nextOccurrence } from './recurrence.ts';

const INTERVAL = 15_000;

/** Delivers everything due now. Safe to run on several instances: claims are exclusive. */
export async function deliverDueReminders(app: FastifyInstance): Promise<number> {
  const { admin } = app.services;
  const due = ok(await admin.rpc('claim_due_reminders', { p_limit: 100 })) as {
    id: string; user_id: string; title: string; anchor_at: string; remind_at: string; timezone: string; recurrence: never;
  }[];
  for (const reminder of due) {
    try {
      // The unique (reminder, time) pair makes a retry after a crash a no-op.
      const { data: created, error } = await admin.from('notifications').upsert({
        user_id: reminder.user_id, type: 'reminder', title: reminder.title, reminder_id: reminder.id, fire_at: reminder.remind_at,
      }, { onConflict: 'reminder_id,fire_at', ignoreDuplicates: true }).select('id');
      if (error) throw error;
      if (created.length) await push(app, reminder.user_id, reminder.title);

      const now = new Date();
      const next = nextOccurrence(new Date(reminder.anchor_at), reminder.recurrence, reminder.timezone, now);
      ok(await admin.from('reminders').update({
        last_fired_at: now.toISOString(),
        claimed_at: null,
        ...(next ? { remind_at: next.toISOString() } : { status: 'completed' }),
      }).eq('id', reminder.id).eq('remind_at', reminder.remind_at).select('id'));
    } catch (error) {
      app.log.error({ err: error, reminder: reminder.id }, 'reminder delivery failed; it will be retried');
    }
  }
  return due.length;
}

/** Expo's push service forwards to FCM and APNs. */
async function send(app: FastifyInstance, messages: { to: string; body: string; url: string }[]) {
  const { admin, config } = app.services;
  // The service takes 100 at a time.
  for (let from = 0; from < messages.length; from += 100) {
    const part = messages.slice(from, from + 100);
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(config.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${config.EXPO_ACCESS_TOKEN}` } : {}) },
        body: JSON.stringify(part.map((m) => ({ to: m.to, title: 'WHSTO AI', body: m.body, sound: 'default', channelId: 'reminders', data: { url: m.url } }))),
        signal: AbortSignal.timeout(10_000),
      });
      const { data } = (await response.json()) as { data?: { status: string; details?: { error?: string } }[] };
      const dead = part.filter((_, i) => data?.[i]?.details?.error === 'DeviceNotRegistered').map((m) => m.to);
      if (dead.length) await admin.from('push_tokens').delete().in('token', dead);
    } catch (error) {
      // The notice is already in the app, so a push failure is not retried.
      app.log.warn({ err: error }, 'push delivery failed');
    }
  }
}
async function push(app: FastifyInstance, userId: string, title: string) {
  const { admin } = app.services;
  const [profile, tokens] = await Promise.all([
    admin.from('profiles').select('notifications_enabled').eq('id', userId).single(),
    admin.from('push_tokens').select('token').eq('user_id', userId),
  ]);
  if (profile.data?.notifications_enabled && tokens.data) await send(app, tokens.data.map(({ token }) => ({ to: token as string, body: title, url: '/reminders' })));
}

/** Everything that is not a reminder: words it in each person's language and sends it to their phones. */
export async function deliverNotices(app: FastifyInstance): Promise<number> {
  const { admin, settings } = app.services;
  const rows = ok(await admin.rpc('claim_pushes', { p_limit: 200 })) as (Pick<AppNotification, 'code' | 'data' | 'title' | 'body' | 'link'> & { locale: string; tokens: string[] })[];
  const { texts } = await settings.get();
  await send(app, rows.flatMap((n) => {
    const locale = LOCALES.find((l) => l === n.locale) ?? 'en';
    const { title, body } = noticeText(n, createTranslator(locale, texts[locale]), locale);
    return n.tokens.map((to) => ({ to, body: body ? `${title}\n${body}` : title, url: n.link ?? '/notifications' }));
  }));
  return rows.length;
}

export function startReminderWorker(app: FastifyInstance): () => void {
  let running = false;
  let expiry = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      while (await deliverDueReminders(app) === 100);
      if (Date.now() - expiry > 5 * 60_000) {
        expiry = Date.now();
        ok(await app.services.admin.rpc('notice_expiry'));
      }
      while (await deliverNotices(app) === 200);
    } catch (error) {
      app.log.error({ err: error }, 'reminder worker failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), INTERVAL);
  return () => clearInterval(timer);
}
