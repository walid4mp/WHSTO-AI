import type { FastifyInstance, FastifyRequest } from 'fastify';
import sharp from 'sharp';
import { z } from 'zod';
import {
  announcementSchema, campaignSchema, answerSchema, askSchema, lookSchema, may, replySchema, textSchema, TICKET_STATES,
  type AdminTicket, type Analytics, type Announcement, type Campaign, type AppInfo, type Faults, type Page, type Permission, type SecurityReport, type StorageReport, type TextOverride, type Ticket, type TicketDetail,
} from '@whsto/core';
import { ok } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { hasFfmpeg } from '../media/video.ts';
import { exportImage } from '../media/watermark.ts';
import { page } from '../paging.ts';

const PAGE = 40;
const TICKET = 'id, topic, subject, status, created_at, updated_at';
const idOf = (request: FastifyRequest) => z.object({ id: z.uuid() }).parse(request.params).id;
const beforeOf = (request: FastifyRequest) => z.object({ before: z.iso.datetime({ offset: true }).optional() }).parse(request.query).before;

/** Needs no session: the sign-in page shows announcements and changed words too. */
export async function appRoutes(app: FastifyInstance) {
  app.get('/app', async (_request, reply): Promise<AppInfo> => {
    const { watermark: _own, ...info } = await app.services.settings.get();
    // Kept in the server's memory; a copy in the browser would hide a change from the administrator who made it.
    reply.header('cache-control', 'no-cache');
    return info;
  });
}

export async function supportRoutes(app: FastifyInstance) {
  const { admin, settings } = app.services;
  /** Without `userId` it is for staff, who have been checked. */
  const read = async (id: string, userId?: string): Promise<TicketDetail & { user_id: string }> => {
    let ticket = admin.from('support_tickets').select(`${TICKET}, user_id`).eq('id', id);
    if (userId) ticket = ticket.eq('user_id', userId);
    const found = ok(await ticket)[0] as unknown as (Ticket & { user_id: string }) | undefined;
    if (!found) throw notFound();
    return { ...found, messages: ok(await admin.from('support_messages').select('id, staff, body, created_at').eq('ticket_id', id).order('id')) as TicketDetail['messages'] };
  };
  const mine = async (id: string, userId: string): Promise<TicketDetail> => {
    const { user_id: _me, ...ticket } = await read(id, userId);
    return ticket;
  };
  const few = { config: { rateLimit: { max: 10, timeWindow: '5 minutes', hook: 'preHandler' as const, keyGenerator: (r: FastifyRequest) => `help:${r.user.id}` } } };

  app.get('/support', async (request): Promise<Page<Ticket>> =>
    page<Ticket>(admin.from('support_tickets').select(TICKET).eq('user_id', request.user.id), 'updated_at', PAGE, beforeOf(request)));
  app.get('/support/:id', (request) => mine(idOf(request), request.user.id));
  app.post('/support', few, async ({ user, body }, reply) => {
    const { topic, subject, body: text } = askSchema.parse(body);
    if (!(await settings.get()).support_open) throw new AppError(503, 'support_closed');
    const { data, error } = await admin.rpc('ask_support', { p_user: user.id, p_ticket: null, p_topic: topic, p_subject: subject, p_body: text });
    if (error?.hint === 'support_many') throw new AppError(409, 'support_many');
    return reply.status(201).send(await mine(ok({ data, error }) as string, user.id));
  });
  app.post('/support/:id/messages', few, async (request) => {
    const { body } = replySchema.parse(request.body);
    ok(await admin.rpc('ask_support', { p_user: request.user.id, p_ticket: idOf(request), p_topic: null, p_subject: null, p_body: body }));
    return mine(idOf(request), request.user.id);
  });
  app.post('/support/:id/close', async (request) => {
    ok(await admin.rpc('close_support', { p_user: request.user.id, p_ticket: idOf(request) }));
    return mine(idOf(request), request.user.id);
  });

  const staff = { preHandler: async (request: FastifyRequest) => { if (!may(request.user.role, 'support')) throw new AppError(403, 'forbidden'); } };
  app.get('/admin/support', staff, async (request): Promise<Page<AdminTicket>> => {
    const { status } = z.object({ status: z.enum(TICKET_STATES).optional() }).parse(request.query);
    let select = admin.from('support_tickets').select(`${TICKET}, user_id`);
    if (status) select = select.eq('status', status);
    const found = await page<AdminTicket>(select, 'updated_at', PAGE, beforeOf(request));
    const people = [...new Set(found.items.map((t) => t.user_id))];
    const names = new Map(people.length ? ok(await admin.from('profiles').select('id, display_name').in('id', people)).map((p) => [p.id as string, p.display_name as string]) : []);
    return { ...found, items: found.items.map((t) => ({ ...t, name: names.get(t.user_id) || null })) };
  });
  app.get('/admin/support/:id', staff, (request) => read(idOf(request)));
  app.post('/admin/support/:id', staff, async (request) => {
    const { body, close } = answerSchema.parse(request.body);
    ok(await admin.rpc('admin_answer_support', { p_actor: request.user.id, p_ticket: idOf(request), p_body: body, p_close: close, p_ip: request.ip }));
    return read(idOf(request));
  });
}

export async function platformRoutes(app: FastifyInstance) {
  const { admin, ai, config, payments, settings } = app.services;
  const allow = (what: Permission) => ({ preHandler: async (request: FastifyRequest) => { if (!may(request.user.role, what)) throw new AppError(403, 'forbidden'); } });
  const by = (request: FastifyRequest) => ({ p_actor: request.user.id, p_ip: request.ip });
  const change = async (result: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>) => { ok(await result); settings.forget(); };

  app.get('/admin/analytics', allow('analytics'), async ({ user, query }) => {
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(90).default(14) }).parse(query);
    return ok(await admin.rpc('admin_analytics', { p_actor: user.id, p_days: days })) as Analytics;
  });
  app.get('/admin/storage', allow('storage'), async ({ user }) => ok(await admin.rpc('admin_storage', { p_actor: user.id })) as StorageReport);
  app.get('/admin/faults', allow('faults'), async ({ user }): Promise<Faults> => ({
    ...ok(await admin.rpc('admin_faults', { p_actor: user.id })) as Omit<Faults, 'system'>,
    system: { uptime_s: Math.round(process.uptime()), memory_mb: Math.round(process.memoryUsage().rss / 1048576), node: process.version, ffmpeg: hasFfmpeg(), simulator: ai.isMock, worker: config.REMINDER_WORKER },
  }));
  app.get('/admin/security', allow('security'), async ({ user }): Promise<SecurityReport> => ({
    ...ok(await admin.rpc('admin_security', { p_actor: user.id })) as Omit<SecurityReport, 'server'>,
    server: { proxy: config.TRUST_PROXY > 0, origins: config.CORS_ORIGINS.length > 0 && !config.CORS_ORIGINS.includes('*'), github: !!config.GITHUB_APP_CLIENT_ID, payments: !!payments, push: !!config.EXPO_ACCESS_TOKEN },
  }));

  const texts = async () => ok(await admin.from('text_overrides').select('key, locale, text').order('key').order('locale').limit(1000)) as TextOverride[];
  app.get('/admin/texts', allow('content'), texts);
  app.post('/admin/texts', allow('content'), async (request) => {
    const { key, locale, text } = textSchema.parse(request.body);
    await change(admin.rpc('admin_set_text', { ...by(request), p_key: key, p_locale: locale, p_text: text }));
    return texts();
  });

  const announcements = async () => ok(await admin.from('announcements').select('id, title, body, tone, link, starts_at, ends_at, enabled').order('created_at', { ascending: false }).limit(100)) as Announcement[];
  app.get('/admin/announcements', allow('content'), announcements);
  app.post('/admin/announcements', allow('content'), async (request) => {
    await change(admin.rpc('admin_save_announcement', { ...by(request), p_id: null, p_data: announcementSchema.parse(request.body) }));
    return announcements();
  });
  app.post('/admin/announcements/:id', allow('content'), async (request) => {
    const id = idOf(request);
    if (!ok(await admin.from('announcements').select('id').eq('id', id)).length) throw notFound();
    await change(admin.rpc('admin_save_announcement', { ...by(request), p_id: id, p_data: announcementSchema.parse(request.body) }));
    return announcements();
  });
  app.delete('/admin/announcements/:id', allow('content'), async (request) => {
    await change(admin.rpc('admin_delete_announcement', { ...by(request), p_id: idOf(request) }));
    return announcements();
  });

  const campaigns = async () => ok(await admin.from('campaigns').select('id, kind, audience, plan_id, title, body, link, recipients, created_at').order('created_at', { ascending: false }).limit(100)) as Campaign[];
  app.get('/admin/campaigns', allow('content'), campaigns);
  /** How many people it would reach, after everyone who said no is left out. */
  app.post('/admin/campaigns/reach', allow('content'), async (request) => {
    const { users, ...data } = campaignSchema.parse(request.body);
    return { people: ok(await admin.rpc('admin_campaign_reach', { p_actor: request.user.id, p_data: data, p_users: users })) as number };
  });
  app.post('/admin/campaigns', { ...allow('content'), config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (request) => {
    const { users, ...data } = campaignSchema.parse(request.body);
    ok(await admin.rpc('admin_send_campaign', { ...by(request), p_data: data, p_users: users }));
    return campaigns();
  });

  /** The mark as it would be drawn, on a picture that goes from dark to light. */
  app.post('/admin/watermark/preview', allow('settings'), async (request) => {
    const look = lookSchema.parse(request.body);
    const picture = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480"><defs><linearGradient id="g" x2="1" y2=".4"><stop stop-color="#0b1026"/><stop offset=".55" stop-color="#7c6cf2"/><stop offset="1" stop-color="#f4efe2"/></linearGradient></defs><rect width="720" height="480" fill="url(#g)"/></svg>')).png().toBuffer();
    const { data, mime } = await exportImage(picture, { ai: false, look });
    return { url: `data:${mime};base64,${data.toString('base64')}` };
  });
}
