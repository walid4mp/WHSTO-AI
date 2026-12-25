import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  may, purchaseSchema, redeemSchema, textIn, type Billing, type CreditEntry, type CreditPack, type Locale, type Offer, type Payment, type Plan, type PlanLimit,
  type Purchase, type Quote, type Redeemed, type Subscription,
} from '@whsto/core';
import { strictRateLimit, type User } from '../context.ts';
import { ok, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { page } from '../paging.ts';

export const SUBSCRIPTION = 'id, plan_id, source, starts_at, ends_at';
export const PAYMENT = 'id, plan_id, days, credits, amount, list_price, currency, live, status, invoice, created_at, paid_at';
const params = z.object({ id: z.uuid() });
const money = <T extends object>(row: T, ...keys: (keyof T)[]): T => ({ ...row, ...Object.fromEntries(keys.map((k) => [k, row[k] === null ? null : Number(row[k])])) });
export const readPayment = <T extends Payment>(row: T) => money(row, 'amount', 'list_price');

/** Every plan with its limits. The free plan has everybody's. */
export async function loadPlans(admin: Db): Promise<(Plan & { enabled: boolean })[]> {
  const [plans, limits, everyone] = await Promise.all([
    admin.from('plans').select('id, rank, name, description, price, days, storage_mb, enabled').order('rank').order('id'),
    admin.from('plan_limits').select('plan_id, kind, daily, monthly'),
    admin.from('usage_limits').select('kind, daily, monthly'),
  ]);
  return ok(plans).map((p) => ({
    ...money(p, 'price') as Omit<Plan, 'limits'> & { enabled: boolean },
    limits: (ok(everyone) as PlanLimit[]).map((base) => {
      const own = ok(limits).find((l) => l.plan_id === p.id && l.kind === base.kind);
      return { kind: base.kind, daily: own?.daily ?? base.daily, monthly: own?.monthly ?? base.monthly };
    }),
  }));
}
/** Plans somebody has now or will have after them. */
export const liveSubscriptions = async (admin: Db, userId: string) => ok(await admin.from('subscriptions').select(SUBSCRIPTION).eq('user_id', userId)
  .is('ended_at', null).or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`).order('starts_at')) as Subscription[];

export async function billingRoutes(app: FastifyInstance) {
  const { admin, payments, config } = app.services;

  /** Everybody can pay once an administrator opened payments with real keys. Before that, only administrators, to test. */
  async function selling(user: User): Promise<Billing['payments']> {
    if (!payments) return null;
    const enabled = ok(await admin.from('app_settings').select('value').eq('key', 'payments_enabled').single()).value === true;
    const open = enabled && payments.live;
    return open || may(user.role, 'billing') ? { provider: payments.id, test: !open } : null;
  }

  async function billing(user: User): Promise<Billing> {
    const [plans, plan, subscriptions, wallet, prices, used, packs, offers, currency, sale] = await Promise.all([
      loadPlans(admin), admin.rpc('current_plan', { p_user: user.id }), liveSubscriptions(admin, user.id),
      admin.from('credit_wallets').select('balance, auto_use').eq('user_id', user.id).maybeSingle(),
      admin.from('credit_prices').select('kind, credits'), admin.rpc('storage_used', { p_user: user.id }),
      admin.from('credit_packs').select('id, credits, price').eq('enabled', true).order('credits'),
      admin.rpc('offers_for', { p_user: user.id }), admin.from('app_settings').select('value').eq('key', 'currency').single(), selling(user),
    ]);
    const now = ok(plan) as { id: string; storage_mb: number };
    const mine = new Set([now.id, ...subscriptions.map((s) => s.plan_id)]);
    return {
      plan_id: now.id, subscriptions,
      credits: {
        balance: wallet.data?.balance ?? 0, auto_use: wallet.data?.auto_use ?? true,
        prices: Object.fromEntries(ok(prices).map((p) => [p.kind, p.credits])),
      },
      storage: { used: Number(ok(used)), limit: now.storage_mb * 1024 * 1024 },
      plans: plans.filter((p) => p.enabled || mine.has(p.id)).map(({ enabled, ...p }) => ({ ...p, price: enabled ? p.price : null })),
      packs: ok(packs).map((p) => money(p, 'price') as CreditPack),
      offers: (ok(offers) as Offer[]).map(({ id, kind, plan_id, days, credits, percent, ends_at }) => ({ id, kind, plan_id, days, credits, percent, ends_at })),
      payments: sale, currency: ok(currency).value as string,
    };
  }
  app.get('/billing', async ({ user }) => billing(user));

  app.patch('/billing/credits', async ({ user, body }) => {
    const { auto_use } = z.strictObject({ auto_use: z.boolean() }).parse(body);
    await admin.rpc('set_credit_use', { p_user: user.id, p_auto: auto_use }).throwOnError();
    return billing(user);
  });
  app.get('/billing/credits', async ({ user, query }) => {
    const { before } = z.object({ before: z.iso.datetime({ offset: true }).optional() }).parse(query);
    return page<CreditEntry>(admin.from('credit_entries').select('id, amount, balance, reason, kind, note, created_at').eq('user_id', user.id), 'created_at', 30, before);
  });
  app.get('/billing/payments', async ({ user, query }) => {
    const { before } = z.object({ before: z.iso.datetime({ offset: true }).optional() }).parse(query);
    const found = await page<Payment>(admin.from('payments').select(PAYMENT).eq('user_id', user.id), 'created_at', 30, before);
    return { ...found, items: found.items.map(readPayment) };
  });

  /** Slow on purpose, so codes cannot be guessed. */
  app.post('/billing/redeem', strictRateLimit, async ({ user, body }): Promise<Redeemed & { billing: Billing }> => {
    const wanted = redeemSchema.parse(body);
    const done = ok(await admin.rpc('redeem_offer', {
      p_user: user.id, p_code: 'code' in wanted ? wanted.code : null, p_offer: 'offer_id' in wanted ? wanted.offer_id : null,
    })) as Redeemed & { problem?: string };
    if (done.problem) throw new AppError(409, done.problem);
    return { ...done, billing: await billing(user) };
  });

  app.post('/billing/subscriptions/:id/end', async ({ user, params: p }) => {
    ok(await admin.rpc('end_subscription', { p_user: user.id, p_id: params.parse(p).id }));
    return billing(user);
  });

  // ───────── Buying ─────────
  const item = (p: Purchase) => ({ p_plan: p.plan_id ?? null, p_pack: p.pack_id ?? null, p_code: p.code ?? '' });
  app.post('/billing/quote', { config: { rateLimit: { max: 20, timeWindow: '5 minutes' } } }, async ({ user, body }): Promise<Quote> => {
    if (!await selling(user)) throw new AppError(503, 'payments_closed');
    const quote = ok(await admin.rpc('quote', { p_user: user.id, ...item(purchaseSchema.parse(body)) })) as Quote & { problem?: string };
    if (quote.problem) throw new AppError(409, quote.problem);
    return { list_price: Number(quote.list_price), amount: Number(quote.amount), percent: quote.percent, currency: quote.currency, days: quote.days, credits: quote.credits };
  });

  app.post('/billing/checkout', strictRateLimit, async ({ user, body, log }): Promise<{ id: string; url: string }> => {
    const purchase = purchaseSchema.parse(body);
    if (!payments || !await selling(user)) throw new AppError(503, 'payments_closed');
    const row = ok(await admin.rpc('create_payment', { p_user: user.id, p_provider: payments.id, p_live: payments.live, ...item(purchase) })) as Payment & { problem?: string };
    if (row.problem) throw new AppError(409, row.problem);
    try {
      if (!payments.currencies.includes(row.currency)) throw new Error(`${payments.id} does not take ${row.currency}`);
      const locale = ok(await admin.from('profiles').select('locale').eq('id', user.id).single()).locale as Locale;
      const plan = row.plan_id ? ok(await admin.from('plans').select('name').eq('id', row.plan_id).single()) : null;
      const back = `${config.WEB_URL ?? config.CORS_ORIGINS[0]}/plans?payment=${row.id}`;
      const { ref, url } = await payments.create({
        id: row.id, amount: Number(row.amount), currency: row.currency, locale, successUrl: back, failureUrl: back,
        description: `WHSTO AI: ${plan ? textIn(plan.name, locale) : row.credits}`,
        ...(config.API_URL ? { webhookUrl: `${config.API_URL}/v1/payments/${payments.id}` } : {}),
      });
      await admin.rpc('set_payment_ref', { p_id: row.id, p_ref: ref }).throwOnError();
      return { id: row.id, url };
    } catch (error) {
      log.error({ err: error, payment: row.id }, 'could not start a payment');
      throw new AppError(502, 'payment_failed');
    }
  });

  /** After the person comes back, or if a message from the provider was lost: asks the provider again. */
  app.post('/billing/payments/:id/check', { config: { rateLimit: { max: 30, timeWindow: '5 minutes' } } }, async ({ user, params: p }): Promise<Payment> => {
    const { id } = params.parse(p);
    const mine = async () => ok(await admin.from('payments').select(`${PAYMENT}, provider, provider_ref`).eq('id', id).eq('user_id', user.id).single());
    let row = await mine();
    if (row.status === 'pending' && row.provider_ref && payments?.id === row.provider) {
      await settle(app, row.provider_ref);
      row = await mine();
    }
    const { provider: _p, provider_ref: _r, ...payment } = row;
    return readPayment(payment as Payment);
  });
}

/** The one way anything bought is given: what the provider itself answers, checked against what was ordered. */
export async function settle(app: FastifyInstance, ref: string) {
  const { admin, payments } = app.services;
  if (!payments) throw notFound();
  const state = await payments.fetch(ref);
  const status = ok(await admin.rpc('settle_payment', {
    p_provider: payments.id, p_ref: ref, p_status: state.status, p_amount: state.amount, p_currency: state.currency, p_live: state.live,
  })) as Payment['status'];
  if (status === 'review') app.log.error({ ref, state }, 'a payment does not match its order');
  return status;
}

/** Messages from the payment provider. No session: the signature says who it is, and the provider is asked again anyway. */
export async function paymentHook(app: FastifyInstance) {
  app.removeAllContentTypeParsers();
  // The signature covers the exact bytes.
  app.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 64 * 1024 }, (_request, body, done) => done(null, body));
  app.post('/payments/:provider', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { payments } = app.services;
    const { provider } = z.object({ provider: z.string().max(40) }).parse(request.params);
    if (!payments || payments.id !== provider) throw notFound();
    const { valid, ref } = payments.verify(Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0), request.headers);
    if (!valid) throw new AppError(403, 'forbidden');
    if (ref) await settle(app, ref);
    return reply.status(200).send({ received: true });
  });
}
