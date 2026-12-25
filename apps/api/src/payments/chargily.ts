import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { PaymentProvider, PaymentState } from './types.ts';

const checkoutSchema = z.object({
  id: z.string().min(1).max(100), livemode: z.boolean(), amount: z.number(), currency: z.string(), status: z.string(), checkout_url: z.string().optional(),
});
const eventSchema = z.object({ type: z.string(), data: z.object({ id: z.string().min(1).max(100) }) });
/** Anything else, "processing" for example, is not decided yet. */
const STATUS: Record<string, PaymentState['status']> = { paid: 'paid', failed: 'failed', canceled: 'canceled', expired: 'canceled' };

/**
 * Chargily Pay, for EDAHABIA and CIB cards in Algeria. Prices are whole dinars.
 * It has no subscriptions and no refunds in its API: each period is paid for once, and money is given back in its dashboard.
 */
export function createChargily(key: string, call: typeof fetch = fetch): PaymentProvider {
  const live = !key.startsWith('test_');
  const base = `https://pay.chargily.net/${live ? '' : 'test/'}api/v2`;
  async function request(path: string, body?: object) {
    const response = await call(`${base}/${path}`, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(20_000), redirect: 'error',
      headers: { authorization: `Bearer ${key}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`Chargily answered ${response.status}`);
    return checkoutSchema.parse(await response.json());
  }
  return {
    id: 'chargily', live, currencies: ['DZD'],
    async create(order) {
      const checkout = await request('checkouts', {
        amount: order.amount, currency: order.currency.toLowerCase(), success_url: order.successUrl, failure_url: order.failureUrl,
        ...(order.webhookUrl ? { webhook_endpoint: order.webhookUrl } : {}),
        description: order.description, locale: order.locale, metadata: { payment: order.id },
      });
      // People are sent there, so it has to be the provider's own page.
      const url = new URL(checkout.checkout_url ?? '');
      if (url.protocol !== 'https:' || !/(^|\.)chargily\.(net|com|dz)$/.test(url.hostname)) throw new Error('unexpected payment page');
      return { ref: checkout.id, url: url.href };
    },
    async fetch(ref) {
      const checkout = await request(`checkouts/${encodeURIComponent(ref)}`);
      if (checkout.id !== ref) throw new Error('another payment was returned');
      return { status: STATUS[checkout.status] ?? 'pending', amount: checkout.amount, currency: checkout.currency.toUpperCase(), live: checkout.livemode };
    },
    verify(raw, headers) {
      const given = Buffer.from(String(headers.signature ?? ''), 'utf8');
      const wanted = Buffer.from(createHmac('sha256', key).update(raw).digest('hex'), 'utf8');
      if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return { valid: false, ref: null };
      let body: unknown = null;
      try {
        body = JSON.parse(raw.toString('utf8'));
      } catch { /* signed, but nothing we know */ }
      const event = eventSchema.safeParse(body);
      return { valid: true, ref: event.success && event.data.type.startsWith('checkout.') ? event.data.data.id : null };
    },
  };
}
