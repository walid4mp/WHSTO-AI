import { z } from 'zod';
import { USAGE_KINDS } from './admin.ts';
import type { Locale, Usage, UsageKind } from './types.ts';

/** One text in every language of the app. */
const words = (max: number) => z.strictObject({ en: z.string().trim().max(max), ar: z.string().trim().max(max), fr: z.string().trim().max(max) });
export type Words = Record<Locale, string>;
export const textIn = (text: Partial<Words>, locale: Locale) => text[locale] || text.en || '';

const count = z.number().int().min(0).max(10_000_000);
const price = z.number().min(0.01).max(10_000_000).refine((n) => Number.isInteger(Math.round(n * 1e6) / 1e4), 'two decimals at most');
const days = z.number().int().min(1).max(366);
const credits = z.number().int().min(1).max(1_000_000);
const note = z.string().trim().max(300).default('');

export const planSchema = z.strictObject({
  rank: z.number().int().min(0).max(100), name: words(40).refine((n) => n.en.length > 0), description: words(300),
  price: price.nullable(), days, storage_mb: z.number().int().min(1).max(1_000_000), enabled: z.boolean(),
  limits: z.array(z.strictObject({ kind: z.enum(USAGE_KINDS), daily: count, monthly: count })).length(USAGE_KINDS.length)
    .refine((l) => new Set(l.map((x) => x.kind)).size === USAGE_KINDS.length),
});
export const planIdSchema = z.string().regex(/^[a-z][a-z0-9_]{1,29}$/);
export const packSchema = z.strictObject({ credits, price, enabled: z.boolean() });
export const AUDIENCES = ['all', 'new', 'free'] as const;
const offer = {
  title: z.string().trim().min(1).max(120),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{3,39}$/).nullable(),
  audience: z.enum(AUDIENCES), user_id: z.uuid().nullable().default(null),
  starts_at: z.iso.datetime({ offset: true }).nullable().default(null), ends_at: z.iso.datetime({ offset: true }).nullable().default(null),
  max_uses: z.number().int().min(1).max(1_000_000).nullable().default(null),
};
export const offerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('plan'), plan_id: planIdSchema.refine((p) => p !== 'free'), days, ...offer }),
  z.strictObject({ kind: z.literal('credits'), credits, ...offer }),
  z.strictObject({ kind: z.literal('discount'), percent: z.number().int().min(1).max(90), plan_id: planIdSchema.nullable().default(null), ...offer }),
]);
export type OfferInput = z.input<typeof offerSchema>;
export const grantPlanSchema = z.strictObject({ plan_id: planIdSchema, days: days.nullable(), note });
export const grantCreditsSchema = z.strictObject({ amount: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0), note });
export const creditPriceSchema = z.strictObject({ kind: z.enum(USAGE_KINDS), credits: z.number().int().min(1).max(10_000) });

const code = z.string().trim().max(60);
export const redeemSchema = z.union([z.strictObject({ code: code.min(1) }), z.strictObject({ offer_id: z.uuid() })]);
export const purchaseSchema = z.strictObject({ plan_id: planIdSchema.optional(), pack_id: z.uuid().optional(), code: code.default('') })
  .refine((p) => !p.plan_id !== !p.pack_id, 'one thing at a time');
export type Purchase = z.input<typeof purchaseSchema>;

export interface PlanLimit { kind: UsageKind; daily: number; monthly: number }
export interface Plan { id: string; rank: number; name: Words; description: Words; price: number | null; days: number; storage_mb: number; limits: PlanLimit[] }
export interface Subscription { id: string; plan_id: string; source: 'grant' | 'offer' | 'payment'; starts_at: string; ends_at: string | null }
export interface CreditPack { id: string; credits: number; price: number }
export interface Offer {
  id: string; kind: 'plan' | 'credits' | 'discount'; plan_id: string | null; days: number | null; credits: number | null; percent: number | null; ends_at: string | null;
}
export interface Billing {
  plan_id: string;
  subscriptions: Subscription[];
  credits: { balance: number; auto_use: boolean; prices: Partial<Record<UsageKind, number>> };
  storage: { used: number; limit: number };
  plans: Plan[];
  packs: CreditPack[];
  offers: Offer[];
  /** `null` while nothing can be bought. `test` is for administrators trying the provider out. */
  payments: { provider: string; test: boolean } | null;
  currency: string;
}
export interface Quote { list_price: number; amount: number; percent: number; currency: string; days: number | null; credits: number | null }
export interface CreditEntry { id: number; amount: number; balance: number; reason: 'grant' | 'offer' | 'payment' | 'use' | 'return' | 'refund'; kind: UsageKind | null; note: string; created_at: string }
export interface Payment {
  id: string; plan_id: string | null; days: number | null; credits: number | null; amount: number; list_price: number; currency: string; live: boolean;
  status: 'pending' | 'paid' | 'failed' | 'canceled' | 'refunded' | 'review'; invoice: number | null; created_at: string; paid_at: string | null;
}
export interface Redeemed { kind: 'plan' | 'credits'; plan_id: string | null; days: number | null; credits: number | null }

export interface AdminPayment extends Payment { provider: string; user_id: string | null; name: string | null }
export interface AdminOffer extends Offer {
  title: string; code: string | null; audience: (typeof AUDIENCES)[number]; user_id: string | null; starts_at: string; max_uses: number | null; uses: number; enabled: boolean;
}
export interface AdminBilling {
  plans: (Plan & { enabled: boolean; people: number })[];
  packs: (CreditPack & { enabled: boolean })[];
  offers: AdminOffer[];
  credit_prices: { kind: UsageKind; credits: number }[];
  payments: { provider: string | null; live: boolean; enabled: boolean; tested: boolean; currency: string };
}

/** The words for an offer, from whichever of its numbers count. */
export function offerText(o: Pick<Offer, 'kind' | 'plan_id' | 'days' | 'credits' | 'percent'>, nameOf: (id: string) => string, t: T, everything = t('plans.everything')): string {
  if (o.kind === 'plan') return t('plans.offer_plan', { name: nameOf(o.plan_id!), days: o.days! });
  if (o.kind === 'credits') return t('plans.offer_credits', { n: o.credits! });
  return t('plans.offer_discount', { percent: o.percent!, name: o.plan_id ? nameOf(o.plan_id) : everything });
}
type T = (key: 'plans.everything' | 'plans.offer_plan' | 'plans.offer_credits' | 'plans.offer_discount', vars?: Record<string, string | number>) => string;

export type Estimate = { from: 'plan'; left: number } | { from: 'credits'; credits: number; left: number } | { from: 'none' };
/**
 * What something will use, before it is started: a part of the allowance, credits, or nothing that is left.
 * The server decides again when it starts.
 */
export function estimate(usage: Usage, billing: Billing, kind: UsageKind, amount: number): Estimate {
  const row = usage.rows.find((r) => r.kind === kind);
  const left = row ? Math.min(row.day.limit - row.day.used, row.month.limit - row.month.used) : 0;
  if (left >= amount) return { from: 'plan', left };
  const cost = (billing.credits.prices[kind] ?? Infinity) * amount;
  return billing.credits.auto_use && billing.credits.balance >= cost ? { from: 'credits', credits: cost, left: billing.credits.balance } : { from: 'none' };
}
