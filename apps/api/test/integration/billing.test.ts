import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { USAGE_KINDS, type AdminBilling, type AdminUserDetail, type Billing, type CreditEntry, type Offer, type Payment, type Role } from '@whsto/core';
import { createMock } from '../../src/ai/providers/mock.ts';
import type { PaymentProvider, PaymentState } from '../../src/payments/types.ts';
import { admin, anon, createUser, startApi, type TestUser } from './setup.ts';

const sql = (query: string) => execFileSync('docker', ['exec', '-i', 'supabase_db_whsto-ai', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtAc', query], { encoding: 'utf8' }).trim();

/** Stands in for a payment provider: it never moves money, and says what the test tells it to. */
const states = new Map<string, PaymentState>();
let live = true;
const SECRET = 'fake-secret';
const provider: PaymentProvider = {
  id: 'fake', get live() { return live; }, currencies: ['DZD'],
  create: async (order) => {
    const ref = `ref-${order.id}`;
    states.set(ref, { status: 'pending', amount: order.amount, currency: order.currency, live });
    return { ref, url: `https://pay.example/${ref}?back=${encodeURIComponent(order.successUrl)}` };
  },
  fetch: async (ref) => states.get(ref)!,
  verify: (raw, headers) => ({ valid: headers.signature === createHmac('sha256', SECRET).update(raw).digest('hex'), ref: (JSON.parse(raw.toString()) as { ref: string }).ref }),
};

let api: { app: FastifyInstance; url: string };
let closed: { app: FastifyInstance; url: string };
let boss: TestUser;
let helper: TestUser;
let user: TestUser;
const pack = randomUUID();
const tag = randomUUID().slice(0, 8).toUpperCase();
const setRole = (u: TestUser, role: Role) => sql(`insert into public.user_access (user_id, role) values ('${u.id}', '${role}') on conflict (user_id) do update set role = excluded.role`);
const balance = async (u: TestUser) => ((await u.json('GET', '/v1/billing')).body as Billing).credits.balance;
const give = (u: TestUser, amount: number) => sql(`select public.move_credits('${u.id}', ${amount}, 'grant', null, null, '')`);
const used = (u: TestUser, kind: string) => Number(sql(`select coalesce(max(used), 0) from public.usage_counters where user_id = '${u.id}' and kind = '${kind}' and period = 'day'`));
const limit = (u: TestUser, kind: string, daily: number) => sql(`insert into public.user_usage_limits values ('${u.id}', '${kind}', ${daily}, 1000) on conflict (user_id, kind) do update set daily = excluded.daily`);
const offer = async (body: object) => {
  const r = await boss.json('POST', '/v1/admin/offers', { title: `t-${tag}`, code: null, audience: 'all', ...body });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return (r.body as AdminBilling).offers[0]!;
};
const report = (ref: string, secret = SECRET) => {
  const raw = JSON.stringify({ ref });
  return fetch(`${api.url}/v1/payments/fake`, { method: 'POST', body: raw, headers: { 'content-type': 'application/json', signature: createHmac('sha256', secret).update(raw).digest('hex') } });
};
const buy = async (u: TestUser, body: object) => {
  const r = await u.json('POST', '/v1/billing/checkout', body);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return { ...r.body as { id: string; url: string }, ref: `ref-${r.body.id as string}` };
};
const payOnServer = (ref: string, change: Partial<PaymentState> = {}) => states.set(ref, { ...states.get(ref)!, status: 'paid', ...change });

beforeAll(async () => {
  [api, closed] = await Promise.all([startApi(createMock(), { payments: provider }), startApi()]);
  [boss, helper, user] = await Promise.all([1, 2, 3].map(() => createUser(api.url))) as [TestUser, TestUser, TestUser];
  setRole(boss, 'super_admin');
  setRole(helper, 'support');
  sql(`update public.app_settings set value = 'false' where key = 'payments_enabled'; delete from public.offers; insert into public.credit_packs values ('${pack}', 100, 500, true)`);
  sql(`update public.plans set price = 900 where id = 'plus'`);
});
afterAll(async () => {
  sql(`update public.plans set price = null; update public.app_settings set value = 'false' where key = 'payments_enabled'; delete from public.offers; delete from public.credit_packs where id = '${pack}'; delete from public.payments where provider = 'fake'`);
  await Promise.all([api.app.close(), closed.app.close()]);
});

describe('plans', () => {
  it('starts everybody on the free plan, and shows no price to buy while payments are closed', async () => {
    const { body } = await user.json('GET', '/v1/billing') as { body: Billing };
    expect(body).toMatchObject({ plan_id: 'free', subscriptions: [], credits: { balance: 0, auto_use: true }, payments: null });
    expect(body.plans.map((p) => p.id)).toEqual(['free', 'plus', 'pro', 'vip']);
    expect(body.plans[0]!.limits.find((l) => l.kind === 'message')).toEqual({ kind: 'message', daily: 60, monthly: 1000 });
    expect((await user.json('POST', '/v1/billing/checkout', { plan_id: 'plus' })).body.error.code).toBe('payments_closed');
  });
  it('gives the limits of a plan while it runs, adds time after time, and records who gave it', async () => {
    const u = await createUser(api.url);
    const grant = (days: number | null) => boss.json('POST', `/v1/admin/users/${u.id}/plan`, { plan_id: 'pro', days, note: 'hello' });
    await grant(10);
    const second = (await grant(5)).body as AdminUserDetail;
    expect(second.plan_id).toBe('pro');
    expect(second.subscriptions).toHaveLength(2);
    expect(second.subscriptions[1]!.starts_at).toBe(second.subscriptions[0]!.ends_at);
    expect(second.limits.find((l) => l.kind === 'message')).toMatchObject({ daily: 400, source: 'plan' });
    const usage = (await u.json('GET', '/v1/usage')).body;
    expect(usage.rows.find((r: { kind: string }) => r.kind === 'video').day.limit).toBe(180);
    // A person's own limit wins over the plan.
    limit(u, 'message', 3);
    expect((await u.json('GET', '/v1/usage')).body.rows[0].day.limit).toBe(3);
    expect(sql(`select count(*) from public.audit_logs where action = 'grant.plan' and target_id = '${u.id}' and actor_id = '${boss.id}'`)).toBe('2');
    // A plan that is over gives nothing.
    sql(`update public.subscriptions set starts_at = now() - interval '9 days', ends_at = now() - interval '1 day' where user_id = '${u.id}'`);
    expect(((await u.json('GET', '/v1/billing')).body as Billing).plan_id).toBe('free');
  });
  it('lets a person stop their own plan, and nobody else’s', async () => {
    const u = await createUser(api.url);
    const { body } = await boss.json('POST', `/v1/admin/users/${u.id}/plan`, { plan_id: 'vip', days: null }) as { body: AdminUserDetail };
    const id = body.subscriptions[0]!.id;
    expect((await boss.json('POST', `/v1/admin/users/${u.id}/plan`, { plan_id: 'vip', days: 3 })).status).toBe(409);
    expect((await user.json('POST', `/v1/billing/subscriptions/${id}/end`)).status).toBe(404);
    expect((await u.json('POST', `/v1/billing/subscriptions/${id}/end`)).body.plan_id).toBe('free');
  });
  it('keeps a model for the plans it is meant for', async () => {
    const u = await createUser(api.url);
    const { ai } = api.app.services;
    const all = await ai.routes('text');
    const kept = all.map((r) => ({ ...r, minRank: 20 }));
    const real = ai.routes.bind(ai);
    ai.routes = async (c, n) => (c === 'text' ? kept : real(c, n));
    try {
      const ctx = { userId: u.id, task: 't', signal: new AbortController().signal };
      const ask = () => ai.text({ system: '', messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }], maxTokens: 50, effort: 'low' }, ctx);
      await expect(ask()).rejects.toMatchObject({ code: 'plan_needed', status: 403 });
      await boss.json('POST', `/v1/admin/users/${u.id}/plan`, { plan_id: 'pro', days: 1 });
      expect(await ask()).toBeTruthy();
    } finally {
      ai.routes = real;
    }
  });
  it('stops new files when the space is full, and keeps the old ones', async () => {
    const u = await createUser(api.url);
    const first = await u.upload('a.txt', 'hello there');
    expect(first.status).toBe(201);
    sql(`update public.attachments set size_bytes = 210000000 where id = '${first.body.id}'`);
    expect((await u.upload('b.txt', 'more')).body.error).toMatchObject({ code: 'storage_full' });
    expect(used(u, 'file')).toBe(1);
    expect((await u.json('GET', '/v1/files')).body.items).toHaveLength(1);
  });
});

describe('credits', () => {
  it('pay past the limit, give back what failed, and never go below zero, even all at once', async () => {
    const u = await createUser(api.url);
    limit(u, 'search', 2);
    give(u, 7);
    const answers = await Promise.all(Array.from({ length: 12 }, () => admin.rpc('consume_usage', { p_user: u.id, p_kind: 'search', p_amount: 1 })));
    // Two from the allowance and three from seven credits at two each.
    expect(answers.filter((a) => a.data.allowed)).toHaveLength(5);
    expect(answers.filter((a) => a.data.credits === 2)).toHaveLength(3);
    expect(await balance(u)).toBe(1);
    await admin.rpc('release_usage', { p_user: u.id, p_kind: 'search', p_amount: 1, p_credits: 2 });
    expect(await balance(u)).toBe(3);
    expect(used(u, 'search')).toBe(2);
    const history = (await u.json('GET', '/v1/billing/credits')).body.items as CreditEntry[];
    expect(history[0]).toMatchObject({ amount: 2, balance: 3, reason: 'return', kind: 'search' });
    expect(history.reduce((sum, e) => sum + e.amount, 0)).toBe(3);
  });
  it('are given back when an answer fails', async () => {
    const u = await createUser(api.url);
    limit(u, 'message', 0);
    give(u, 2);
    expect((await u.chat('simulate-failure')).some((e) => e.type === 'error')).toBe(true);
    expect(await balance(u)).toBe(2);
    expect((await u.chat('Hello')).some((e) => e.type === 'delta')).toBe(true);
    expect(await balance(u)).toBe(1);
  });
  it('are not touched when their owner says so', async () => {
    const u = await createUser(api.url);
    limit(u, 'message', 0);
    give(u, 5);
    expect((await u.json('PATCH', '/v1/billing/credits', { auto_use: false })).body.credits).toMatchObject({ balance: 5, auto_use: false });
    await expect(u.chat('Hello')).rejects.toMatchObject({ status: 429 });
    expect(await balance(u)).toBe(5);
  });
  it('are given and taken by administrators only within what is there', async () => {
    const u = await createUser(api.url);
    const change = (amount: number, by = boss, on = u) => by.json('POST', `/v1/admin/users/${on.id}/credits`, { amount, note: '' });
    expect((await change(50)).body.credits).toBe(50);
    expect((await change(-60)).status).toBe(400);
    expect((await change(-20)).body.credits).toBe(30);
    // Not to themselves, and not by support.
    expect((await change(50, boss, boss)).status).toBe(403);
    expect((await change(50, helper)).status).toBe(403);
  });
});

describe('offers', () => {
  it('open a trial once, only for the people it is for', async () => {
    const [u, other] = await Promise.all([createUser(api.url), createUser(api.url)]);
    const trial = await offer({ kind: 'plan', plan_id: 'plus', days: 7, audience: 'free', user_id: u.id });
    const seen = async (who: TestUser) => ((await who.json('GET', '/v1/billing')).body as Billing).offers.map((o: Offer) => o.id);
    expect(await seen(u)).toContain(trial.id);
    expect(await seen(other)).not.toContain(trial.id);
    expect((await other.json('POST', '/v1/billing/redeem', { offer_id: trial.id })).body.error.code).toBe('offer_unknown');
    const taken = await Promise.all([1, 2, 3].map(() => u.json('POST', '/v1/billing/redeem', { offer_id: trial.id })));
    expect(taken.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(taken.find((r) => r.status === 200)!.body).toMatchObject({ kind: 'plan', plan_id: 'plus', days: 7, billing: { plan_id: 'plus' } });
    expect(await seen(u)).not.toContain(trial.id);
  });
  it('honour a gift code as often as it says, and stop at their end or when switched off', async () => {
    const people = await Promise.all([1, 2, 3].map(() => createUser(api.url)));
    const gift = await offer({ kind: 'credits', credits: 25, code: `gift-${tag}`, max_uses: 2 });
    const results = await Promise.all(people.map((p) => p.json('POST', '/v1/billing/redeem', { code: ` GIFT-${tag.toLowerCase()} ` })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 409]);
    expect(results.find((r) => r.status === 409)!.body.error.code).toBe('offer_ended');
    const one = await offer({ kind: 'credits', credits: 25, code: `off-${tag}` });
    expect((await boss.json('PATCH', `/v1/admin/offers/${one.id}`, { enabled: false })).status).toBe(200);
    expect((await people[0]!.json('POST', '/v1/billing/redeem', { code: `off-${tag}` })).body.error.code).toBe('offer_unknown');
    // A code is not found through its id, which would show that it exists.
    expect((await people[1]!.json('POST', '/v1/billing/redeem', { offer_id: gift.id })).body.error.code).toBe('offer_unknown');
    expect((await boss.json('POST', '/v1/admin/offers', { title: 'again', code: `gift-${tag}`, audience: 'all', kind: 'credits', credits: 1 })).status).toBe(409);
  });
});

describe('payments (simulated provider)', () => {
  it('open only after one was tested, with real keys', async () => {
    const open = (value: boolean) => boss.json('POST', '/v1/admin/settings', { key: 'payments_enabled', value });
    expect((await open(true)).body.error.code).toBe('payments_untested');
    expect(() => sql(`update public.app_settings set value = 'true' where key = 'payments_enabled'`)).toThrow(/no payment was tested/);
    // An administrator may pay while they are closed.
    const trial = await buy(boss, { pack_id: pack });
    expect(trial.url).toContain(encodeURIComponent(`/plans?payment=${trial.id}`));
    payOnServer(trial.ref);
    expect((await report(trial.ref)).status).toBe(200);
    expect(await balance(boss)).toBe(100);
    live = false;
    expect((await open(true)).status).toBe(409);
    live = true;
    expect((await open(true)).status).toBe(200);
    expect(((await user.json('GET', '/v1/billing')).body as Billing).payments).toEqual({ provider: 'fake', test: false });
    // With test keys nobody else can buy, whatever the switch says.
    live = false;
    expect(((await user.json('GET', '/v1/billing')).body as Billing).payments).toBeNull();
    live = true;
  });
  it('give a plan only when the provider itself says it was paid, and only once', async () => {
    const u = await createUser(api.url);
    const { id, ref } = await buy(u, { plan_id: 'plus' });
    const check = async () => (await u.json('POST', `/v1/billing/payments/${id}/check`)).body as Payment;
    // Coming back to the page proves nothing, and neither does a message without the right signature.
    expect((await check()).status).toBe('pending');
    expect((await report(ref, 'wrong')).status).toBe(403);
    expect((await report(ref)).status).toBe(200);
    expect(((await u.json('GET', '/v1/billing')).body as Billing).plan_id).toBe('free');
    payOnServer(ref);
    await Promise.all([report(ref), report(ref), check(), report(ref)]);
    const { body } = await u.json('GET', '/v1/billing') as { body: Billing };
    expect(body.plan_id).toBe('plus');
    expect(body.subscriptions).toHaveLength(1);
    const paid = await check();
    expect(paid).toMatchObject({ status: 'paid', amount: 900, currency: 'DZD' });
    expect(paid.invoice).toBeGreaterThan(0);
    // Later messages change nothing.
    states.set(ref, { ...states.get(ref)!, status: 'failed' });
    await report(ref);
    expect((await check()).status).toBe('paid');
    // Other people cannot see or check it.
    expect((await user.json('POST', `/v1/billing/payments/${id}/check`)).status).toBe(404);
    // Paying again adds the next period after this one.
    const next = await buy(u, { plan_id: 'plus' });
    payOnServer(next.ref);
    await report(next.ref);
    const after = ((await u.json('GET', '/v1/billing')).body as Billing).subscriptions;
    expect(after[1]!.starts_at).toBe(after[0]!.ends_at);
  });
  it('give nothing when the amount, the currency or the kind of keys is not what was ordered', async () => {
    const u = await createUser(api.url);
    for (const change of [{ amount: 1 }, { currency: 'USD' }, { live: false }]) {
      const { id, ref } = await buy(u, { pack_id: pack });
      payOnServer(ref, change);
      await report(ref);
      expect((await u.json('POST', `/v1/billing/payments/${id}/check`)).body.status).toBe('review');
    }
    expect(await balance(u)).toBe(0);
  });
  it('take a discount from the server’s own prices, once', async () => {
    const u = await createUser(api.url);
    await offer({ kind: 'discount', percent: 25, plan_id: 'plus', code: `sale-${tag}` });
    const quote = (body: object) => u.json('POST', '/v1/billing/quote', body);
    expect((await quote({ plan_id: 'plus' })).body).toMatchObject({ list_price: 900, amount: 900, percent: 0 });
    expect((await quote({ plan_id: 'plus', code: `sale-${tag}` })).body).toMatchObject({ list_price: 900, amount: 675, percent: 25 });
    expect((await quote({ pack_id: pack, code: `sale-${tag}` })).body.error.code).toBe('offer_not_for_you');
    expect((await quote({ plan_id: 'plus', amount: 1 })).status).toBe(400);
    expect((await quote({ plan_id: 'pro' })).status).toBe(404);
    expect((await u.json('POST', '/v1/billing/redeem', { code: `sale-${tag}` })).body.error.code).toBe('offer_at_checkout');
    const { ref } = await buy(u, { plan_id: 'plus', code: `sale-${tag}` });
    expect(states.get(ref)!.amount).toBe(675);
    payOnServer(ref);
    await report(ref);
    expect((await quote({ plan_id: 'plus', code: `sale-${tag}` })).body.error.code).toBe('offer_used');
  });
  it('take back what was bought when a refund is recorded', async () => {
    const u = await createUser(api.url);
    const { id, ref } = await buy(u, { pack_id: pack });
    expect((await boss.json('POST', `/v1/admin/payments/${id}/refund`)).status).toBe(400);
    payOnServer(ref);
    await report(ref);
    sql(`select public.move_credits('${u.id}', -30, 'use', 'message', null, '')`);
    expect((await boss.json('POST', `/v1/admin/payments/${id}/refund`)).status).toBe(200);
    expect(await balance(u)).toBe(0);
    expect((await boss.json('POST', `/v1/admin/payments/${id}/refund`)).status).toBe(400);
    const row = ((await boss.json('GET', '/v1/admin/payments')).body.items as (Payment & { name: string })[]).find((p) => p.id === id);
    expect(row).toMatchObject({ status: 'refunded', name: 'Test', amount: 500 });
  });
  it('does not exist on a server without a provider', async () => {
    expect((await fetch(`${closed.url}/v1/payments/chargily`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status).toBe(404);
  });
});

describe('what administrators set', () => {
  it('changes a plan with its limits, and the free plan for everybody', async () => {
    const plans = ((await boss.json('GET', '/v1/admin/billing')).body as AdminBilling).plans;
    const { id: _id, people: _p, ...pro } = plans.find((p) => p.id === 'pro')!;
    const limits = USAGE_KINDS.map((kind) => ({ kind, daily: 7, monthly: 70 }));
    const made = await boss.json('POST', `/v1/admin/plans/t_${tag.toLowerCase()}`, { ...pro, rank: 25, price: 1500, limits });
    expect((made.body as AdminBilling).plans.find((p) => p.id === `t_${tag.toLowerCase()}`)).toMatchObject({ rank: 25, price: 1500, limits: expect.arrayContaining([{ kind: 'voice', daily: 7, monthly: 70 }]) });
    sql(`delete from public.plans where id = 't_${tag.toLowerCase()}'`);
    const { id: _f, people: _q, ...free } = plans[0]!;
    expect((await boss.json('POST', '/v1/admin/plans/free', { ...free, price: 5 })).status).toBe(400);
    expect((await boss.json('POST', '/v1/admin/plans/free', { ...free, enabled: false })).status).toBe(400);
    expect((await boss.json('POST', '/v1/admin/plans/free', free)).status).toBe(200);
  });
  it('is closed to people without the rights', async () => {
    for (const by of [user, helper]) {
      for (const [method, path] of [['GET', 'billing'], ['POST', 'plans/pro'], ['POST', 'packs'], ['POST', 'credit-prices'], ['POST', 'offers'], ['PATCH', `offers/${pack}`], ['GET', 'payments'],
        ['POST', `payments/${pack}/refund`], ['POST', `users/${user.id}/plan`], ['POST', `users/${user.id}/credits`], ['POST', `users/${user.id}/end`]] as const) {
        expect((await by.json(method, `/v1/admin/${path}`, method === 'GET' ? undefined : {})).status, `${method} ${path}`).toBe(403);
      }
    }
    // The database says no as well, if the API ever had a hole.
    expect((await admin.rpc('admin_grant_credits', { p_actor: helper.id, p_target: user.id, p_amount: 5, p_note: '', p_ip: null })).error?.code).toBe('42501');
  });
  it('cannot be reached from a client with its own session', async () => {
    const db = anon();
    await db.auth.setSession({ access_token: user.token, refresh_token: 'x' }).catch(() => undefined);
    for (const table of ['plans', 'plan_limits', 'subscriptions', 'credit_wallets', 'credit_entries', 'payments', 'offers', 'offer_uses', 'credit_packs', 'credit_prices']) {
      expect((await user.db.from(table).select('*').limit(1)).error?.code, table).toBe('42501');
    }
    for (const [name, args] of [['move_credits', { p_user: user.id, p_amount: 5, p_reason: 'grant', p_kind: null, p_payment: null, p_note: '' }], ['redeem_offer', { p_user: user.id, p_code: 'X', p_offer: null }],
      ['settle_payment', { p_provider: 'fake', p_ref: 'x', p_status: 'paid', p_amount: 1, p_currency: 'DZD', p_live: true }]] as const) {
      expect((await user.db.rpc(name, args)).error, name).not.toBeNull();
    }
    // Not even the server's own key can write a balance or a plan directly.
    expect((await admin.from('credit_wallets').insert({ user_id: user.id, balance: 5 })).error?.code).toBe('42501');
    expect((await admin.from('subscriptions').insert({ user_id: user.id, plan_id: 'vip', source: 'grant' })).error?.code).toBe('42501');
    expect((await admin.rpc('move_credits', { p_user: user.id, p_amount: 5, p_reason: 'grant', p_kind: null, p_payment: null, p_note: '' })).error?.code).toBe('42501');
  });
});
