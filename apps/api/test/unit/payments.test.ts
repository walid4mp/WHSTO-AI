import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { estimate, offerSchema, planSchema, purchaseSchema, USAGE_KINDS, type Billing, type Usage } from '@whsto/core';
import { createQueue } from '../../src/media/queue.ts';
import { createChargily } from '../../src/payments/chargily.ts';

const KEY = 'test_sk_unit';
const checkout = { id: '01abc', livemode: false, amount: 900, currency: 'dzd', status: 'pending', checkout_url: 'https://pay.chargily.dz/test/checkouts/01abc/pay' };
/** The provider's answers are made up here; nothing is sent. */
function fake(answer: object, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const call = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return new Response(JSON.stringify(answer), { status });
  }) as typeof fetch;
  return { calls, call };
}
const order = { id: 'p1', amount: 900, currency: 'DZD', description: 'WHSTO AI: Plus', locale: 'ar', successUrl: 'https://w.example/plans', failureUrl: 'https://w.example/plans' } as const;

describe('Chargily Pay (simulated answers)', () => {
  it('uses the test address for a test key and the live one otherwise', async () => {
    for (const [key, base, live] of [[KEY, 'https://pay.chargily.net/test/api/v2/checkouts', false], ['live_sk', 'https://pay.chargily.net/api/v2/checkouts', true]] as const) {
      const { calls, call } = fake(checkout);
      const provider = createChargily(key, call);
      expect(provider.live).toBe(live);
      expect(await provider.create(order)).toEqual({ ref: '01abc', url: checkout.checkout_url });
      expect(calls[0]!.url).toBe(base);
      expect(calls[0]!.init.headers).toMatchObject({ authorization: `Bearer ${key}` });
      expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({ amount: 900, currency: 'dzd', locale: 'ar', metadata: { payment: 'p1' } });
    }
  });
  it('sends nobody to a page that is not the provider’s', async () => {
    for (const checkout_url of ['https://pay.chargily.dz.evil.example/x', 'http://pay.chargily.dz/x', undefined]) {
      await expect(createChargily(KEY, fake({ ...checkout, checkout_url }).call).create(order)).rejects.toThrow();
    }
  });
  it('reads what the provider says, and takes nothing unknown for paid', async () => {
    const say = (status: string, more = {}) => createChargily(KEY, fake({ ...checkout, status, ...more }).call).fetch('01abc');
    expect(await say('paid')).toEqual({ status: 'paid', amount: 900, currency: 'DZD', live: false });
    expect((await say('processing')).status).toBe('pending');
    expect((await say('something')).status).toBe('pending');
    expect((await say('expired')).status).toBe('canceled');
    await expect(say('paid', { id: 'other' })).rejects.toThrow();
    await expect(createChargily(KEY, fake({}, 500).call).fetch('01abc')).rejects.toThrow('500');
  });
  it('believes only messages signed with the key', () => {
    const provider = createChargily(KEY, fake({}).call);
    const raw = Buffer.from(JSON.stringify({ type: 'checkout.paid', data: { id: '01abc' } }));
    const sign = (body: Buffer, key = KEY) => createHmac('sha256', key).update(body).digest('hex');
    expect(provider.verify(raw, { signature: sign(raw) })).toEqual({ valid: true, ref: '01abc' });
    expect(provider.verify(raw, { signature: sign(raw, 'other') }).valid).toBe(false);
    expect(provider.verify(Buffer.from(`${raw.toString()} `), { signature: sign(raw) }).valid).toBe(false);
    expect(provider.verify(raw, {}).valid).toBe(false);
    const other = Buffer.from('{"type":"balance.changed","data":{"id":"x"}}');
    expect(provider.verify(other, { signature: sign(other) })).toEqual({ valid: true, ref: null });
    const broken = Buffer.from('not json');
    expect(provider.verify(broken, { signature: sign(broken) })).toEqual({ valid: true, ref: null });
  });
});

describe('plans in the shared rules', () => {
  const usage = { rows: [{ kind: 'video', day: { used: 20, limit: 24 }, month: { used: 20, limit: 240 } }] } as unknown as Usage;
  const billing = (balance: number, auto_use = true) => ({ credits: { balance, auto_use, prices: { video: 5 } } }) as unknown as Billing;
  it('says beforehand what something will use', () => {
    expect(estimate(usage, billing(0), 'video', 4)).toEqual({ from: 'plan', left: 4 });
    expect(estimate(usage, billing(40), 'video', 8)).toEqual({ from: 'credits', credits: 40, left: 40 });
    expect(estimate(usage, billing(39), 'video', 8)).toEqual({ from: 'none' });
    expect(estimate(usage, billing(40, false), 'video', 8)).toEqual({ from: 'none' });
  });
  it('checks plans, offers and purchases', () => {
    const plan = { rank: 5, name: { en: 'A', ar: '', fr: '' }, description: { en: '', ar: '', fr: '' }, price: 9.99, days: 30, storage_mb: 10, enabled: true, limits: USAGE_KINDS.map((kind) => ({ kind, daily: 1, monthly: 1 })) };
    expect(planSchema.safeParse(plan).success).toBe(true);
    expect(planSchema.safeParse({ ...plan, price: 9.999 }).success).toBe(false);
    expect(planSchema.safeParse({ ...plan, limits: plan.limits.slice(1) }).success).toBe(false);
    const offer = { title: 'x', code: 'gift-1', audience: 'all' as const };
    expect(offerSchema.parse({ kind: 'credits', credits: 5, ...offer })).toMatchObject({ code: 'GIFT-1' });
    expect(offerSchema.safeParse({ kind: 'plan', plan_id: 'free', days: 3, ...offer }).success).toBe(false);
    expect(offerSchema.safeParse({ kind: 'discount', percent: 100, ...offer }).success).toBe(false);
    expect(purchaseSchema.safeParse({ plan_id: 'plus', pack_id: crypto.randomUUID() }).success).toBe(false);
    expect(purchaseSchema.safeParse({}).success).toBe(false);
  });
  it('lets higher plans go first when work is waiting', async () => {
    const run = createQueue(1);
    const done: string[] = [];
    let open!: () => void;
    const jobs = [run(() => new Promise<void>((r) => { open = r; })), ...([['a', 0], ['b', 0], ['pro', 20], ['vip', 30], ['c', 0]] as const).map(([name, rank]) => run(async () => { done.push(name); }, rank))];
    open();
    await Promise.all(jobs);
    expect(done).toEqual(['vip', 'pro', 'a', 'b', 'c']);
  });
});
