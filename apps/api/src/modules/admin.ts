import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  limitSchema, may, modelUpdateSchema, roleChangeSchema, ROLES, settingSchema, suspensionSchema, userLimitSchema,
  type AdminLimit, type AdminModel, type AdminModels, type AdminOverview, type AdminProvider, type AdminSettings, type AdminUser, type AdminUserDetail,
  type AuditEntry, type ModelTest, type Page, type Permission,
} from '@whsto/core';
import type { Route } from '../ai/types.ts';
import { forgetUser } from '../auth.ts';
import { callContext } from '../context.ts';
import { ok } from '../db.ts';
import { AppError, notFound } from '../errors.ts';

const PAGE = 40;
const userId = (request: FastifyRequest) => z.object({ id: z.uuid() }).parse(request.params).id;
const modelId = (request: FastifyRequest) => z.object({ id: z.coerce.number().int().positive() }).parse(request.params).id;

/**
 * Everything here is checked twice: by `allow`, so nothing runs for the wrong person, and again inside each
 * database function, which reads the role itself and writes the audit entry together with the change.
 */
export async function adminRoutes(app: FastifyInstance) {
  const { admin, ai } = app.services;
  const allow = (what: Permission) => ({
    preHandler: async (request: FastifyRequest) => { if (!may(request.user.role, what)) throw new AppError(403, 'forbidden'); },
  });
  const by = (request: FastifyRequest) => ({ p_actor: request.user.id, p_ip: request.ip });
  const done = async (result: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>) => { ok(await result); };

  app.get('/admin/overview', allow('overview'), async ({ user }) =>
    ok(await admin.rpc('admin_overview', { p_actor: user.id })) as AdminOverview);

  // ───────── People ─────────
  app.get('/admin/users', allow('users'), async ({ user, query }): Promise<Page<AdminUser>> => {
    const { q, role, before } = z.object({
      q: z.string().trim().max(200).default(''), role: z.enum(ROLES).optional(), before: z.iso.datetime({ offset: true }).optional(),
    }).parse(query);
    const items = ok(await admin.rpc('admin_list_users', {
      p_actor: user.id, p_query: q, p_role: role ?? null, p_before: before ?? null, p_limit: PAGE,
    })) as AdminUser[];
    return { items, next: items.length === PAGE ? items.at(-1)!.created_at : null };
  });

  async function detail(request: FastifyRequest): Promise<AdminUserDetail> {
    const id = userId(request);
    const today = new Date().toISOString().slice(0, 10);
    const [users, limits, own, counters] = await Promise.all([
      admin.rpc('admin_list_users', { p_actor: request.user.id, p_query: id, p_role: null, p_before: null, p_limit: 1 }),
      admin.from('usage_limits').select('kind, daily, monthly').order('kind'),
      admin.from('user_usage_limits').select('kind, daily, monthly').eq('user_id', id),
      admin.from('usage_counters').select('kind, period, period_start, used').eq('user_id', id).gte('period_start', `${today.slice(0, 7)}-01`),
    ]);
    const user = (ok(users) as AdminUser[]).find((u) => u.id === id);
    if (!user) throw notFound();
    const used = (kind: string, period: 'day' | 'month') => (ok(counters).find((c) =>
      c.kind === kind && c.period === period && (period === 'month' || c.period_start === today))?.used ?? 0) as number;
    return {
      user,
      limits: (ok(limits) as AdminLimit[]).map((l) => {
        const mine = ok(own).find((o) => o.kind === l.kind);
        return {
          kind: l.kind, daily: mine?.daily ?? l.daily, monthly: mine?.monthly ?? l.monthly, own: !!mine,
          used_today: used(l.kind, 'day'), used_month: used(l.kind, 'month'),
        };
      }),
    };
  }
  app.get('/admin/users/:id', allow('users'), detail);

  app.post('/admin/users/:id/role', allow('roles'), async (request) => {
    const { role } = roleChangeSchema.parse(request.body);
    await done(admin.rpc('admin_set_role', { ...by(request), p_target: userId(request), p_role: role }));
    forgetUser(userId(request));
    return detail(request);
  });

  app.post('/admin/users/:id/suspension', allow('suspend'), async (request) => {
    const { suspended, reason } = suspensionSchema.parse(request.body);
    await done(admin.rpc('admin_set_suspension', { ...by(request), p_target: userId(request), p_suspended: suspended, p_reason: reason }));
    forgetUser(userId(request));
    // Also stops new sign-ins. The API refuses the account either way.
    const { error } = await admin.auth.admin.updateUserById(userId(request), { ban_duration: suspended ? '876000h' : 'none' });
    if (error) request.log.error({ err: error }, 'could not change sign-in for a suspended account');
    return detail(request);
  });

  app.post('/admin/users/:id/limits', allow('limits'), async (request) => {
    const { kind, daily, monthly } = userLimitSchema.parse(request.body);
    await done(admin.rpc('admin_set_limit', { ...by(request), p_target: userId(request), p_kind: kind, p_daily: daily, p_monthly: monthly }));
    return detail(request);
  });

  // ───────── Models ─────────
  async function hub(): Promise<AdminModels> {
    const [providers, models] = await Promise.all([
      admin.from('ai_providers').select('id, display_name, enabled, billing, terms_url').order('id'),
      admin.from('ai_model_catalog').select('*').order('enabled', { ascending: false }).order('capability').order('priority').order('model').limit(1000),
    ]);
    const list = ok(providers).map((p): AdminProvider => {
      const adapter = ai.adapter(p.id);
      return { ...p, connected: !!adapter, can_list: !!adapter?.listModels };
    });
    const ready = new Set(list.filter((p) => p.connected && p.enabled).map((p) => p.id));
    const price = ['input_usd_per_mtok', 'output_usd_per_mtok', 'cached_usd_per_mtok', 'unit_usd'];
    return {
      providers: list,
      models: ok(models).map(({ approved_by: _by, ...m }) => ({
        ...m, ...Object.fromEntries(price.map((k) => [k, Number(m[k])])),
        ready: ready.has(m.provider_id), resting: ai.isResting({ provider: m.provider_id, model: m.model }),
      }) as AdminModel),
    };
  }
  app.get('/admin/models', allow('models'), hub);

  app.patch('/admin/models/:id', allow('models'), async (request) => {
    await done(admin.rpc('admin_update_model', { ...by(request), p_id: modelId(request), p_patch: modelUpdateSchema.parse(request.body) }));
    ai.forgetCatalog();
    return hub();
  });

  app.post('/admin/models/:id/test', { ...allow('models'), config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply): Promise<ModelTest> => {
    const m = ok(await admin.from('ai_model_catalog').select('*').eq('id', modelId(request)).single());
    if (m.capability !== 'text' || !ai.adapter(m.provider_id)?.streamText) throw new AppError(503, 'ai_unavailable');
    if (m.billing === 'paid' && !may(request.user.role, 'approve')) throw new AppError(403, 'forbidden');
    const route: Route = {
      provider: m.provider_id, model: m.model, capability: 'text', tier: m.tier, vision: m.vision, priority: m.priority,
      inputUsd: Number(m.input_usd_per_mtok), outputUsd: Number(m.output_usd_per_mtok), cachedUsd: Number(m.cached_usd_per_mtok), unitUsd: 0,
      billing: m.billing, strengths: m.strengths,
    };
    return ai.test(route, callContext(request, reply, 'model_test'));
  });

  app.post('/admin/providers/:id/models', { ...allow('models'), config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request) => {
    const { id } = z.object({ id: z.string().max(40) }).parse(request.params);
    const adapter = ai.adapter(id);
    if (!adapter?.listModels) throw new AppError(503, 'ai_unavailable');
    let found;
    try {
      found = await adapter.listModels(AbortSignal.timeout(20_000));
    } catch (error) {
      request.log.warn({ err: error, provider: id }, 'could not list models');
      throw new AppError(502, 'ai_failed');
    }
    const added = Number((await admin.rpc('admin_add_models', { ...by(request), p_provider: id, p_models: found }).throwOnError()).data);
    return { added, ...await hub() };
  });

  app.patch('/admin/providers/:id', allow('settings'), async (request) => {
    const { id } = z.object({ id: z.string().max(40) }).parse(request.params);
    const { enabled } = z.strictObject({ enabled: z.boolean() }).parse(request.body);
    await done(admin.rpc('admin_set_provider', { ...by(request), p_id: id, p_enabled: enabled }));
    ai.forgetCatalog();
    return hub();
  });

  // ───────── Limits and settings ─────────
  async function settings(): Promise<AdminSettings> {
    const [rows, limits] = await Promise.all([
      admin.from('app_settings').select('key, value').in('key', ['daily_budget_usd', 'paid_models']),
      admin.from('usage_limits').select('kind, daily, monthly').order('kind'),
    ]);
    const value = (key: string) => ok(rows).find((r) => r.key === key)?.value;
    return { daily_budget_usd: Number(value('daily_budget_usd')), paid_models: value('paid_models') !== false, limits: ok(limits) as AdminLimit[] };
  }
  app.get('/admin/settings', allow('limits'), settings);
  app.post('/admin/settings', allow('settings'), async (request) => {
    const { key, value } = settingSchema.parse(request.body);
    await done(admin.rpc('admin_set_setting', { ...by(request), p_key: key, p_value: value }));
    return settings();
  });
  app.post('/admin/limits', allow('limits'), async (request) => {
    const { kind, daily, monthly } = limitSchema.parse(request.body);
    await done(admin.rpc('admin_set_limit', { ...by(request), p_target: null, p_kind: kind, p_daily: daily, p_monthly: monthly }));
    return settings();
  });

  app.get('/admin/audit', allow('audit'), async ({ query }): Promise<Page<AuditEntry>> => {
    const { before } = z.object({ before: z.coerce.number().int().positive().optional() }).parse(query);
    let select = admin.from('audit_logs').select('*').order('id', { ascending: false }).limit(PAGE);
    if (before) select = select.lt('id', before);
    const rows = ok(await select);
    const people = [...new Set(rows.flatMap((r) => (r.actor_id ? [r.actor_id as string] : [])))];
    const names = new Map(people.length ? ok(await admin.from('profiles').select('id, display_name').in('id', people)).map((p) => [p.id, p.display_name]) : []);
    return {
      items: rows.map((r) => ({ ...r, actor: names.get(r.actor_id) || null }) as AuditEntry),
      next: rows.length === PAGE ? String(rows.at(-1)!.id) : null,
    };
  });
}
