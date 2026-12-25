import { useState } from 'react';
import { may, NEEDS, ROLES, USAGE_KINDS, type AdminUserDetail, type Permission, type Role } from './admin.ts';
import { AUDIENCES, offerText, textIn, type AdminBilling, type OfferInput } from './billing.ts';
import { FAMILY_IDS, memberName, OUTFIT_IDS, OUTFITS, RELATIVES } from './character.ts';
import { formatBytes, formatDate, formatMoment, formatNumber, formatPrice, formatUsd } from './format.ts';
import { dictionaries, type MessageKey, type Translate } from './i18n/index.ts';
import { CORNERS, DEFAULT_LOOK, TICKET_STATES, type Analytics, type Announcement, type Feature, type MarkLook } from './platform.ts';
import {
  useAdminAnalytics, useAdminAnnouncements, useAdminBilling, useAdminCampaigns, useAdminFaults, useAdminModels, useAdminPayments, useAdminSecurity, useAdminSettings, useAdminStorage, useAdminTexts, useAdminTickets,
  useCampaignReach, useChangeBilling, useChangeProvider, useChangeSetting, useChangeText, useChangeUser, useDiscoverModels, useMarkPreview, useRefund, useRemoveAnnouncement, useSaveAnnouncement, useSendCampaign, type PlanInput,
} from './react.ts';
import { CAMPAIGN_AUDIENCES, type CampaignInput } from './notices.ts';
import type { Locale } from './types.ts';

/**
 * The administration's sections as data. The web and the phone each draw them their own way,
 * so a section is written once and can never differ between the two.
 */
export type Values = Record<string, string | boolean>;
export interface FormField {
  key: string; label: string; hint?: string; type: 'text' | 'long' | 'number' | 'switch' | 'choice' | 'date';
  options?: { value: string; label: string }[]; optional?: boolean; max?: number; /** May be below zero. */ signed?: boolean;
  /** Shown only while this holds. */
  when?: (values: Values) => boolean;
}
export interface AdminForm { title: string; fields: FormField[]; values: Values; submit?: string; send: (values: Values) => Promise<unknown>; /** Asked before it is sent, for what cannot be taken back. */ confirm?: (values: Values) => Promise<string> }
export interface AdminRow {
  id: string; title: string; text?: string | undefined; meta?: string | undefined; tag?: { text: string; tone?: 'ok' | 'bad' | 'now' } | undefined;
  form?: AdminForm | undefined;
  toggle?: { label: string; on: boolean; change: (on: boolean) => Promise<unknown> } | undefined;
  act?: { label: string; danger?: boolean; confirm?: string; run: () => Promise<unknown> } | undefined;
  /** Opens a conversation with a person who asked for help. */
  ticket?: string;
}
export interface AdminBlock {
  id: string; title?: string; hint?: string | undefined; empty?: string;
  stats?: { label: string; value: string }[]; rows?: AdminRow[]; add?: { label: string; form: AdminForm }; form?: AdminForm;
  bars?: { id: string; label: string; short: string; value: number }[]; image?: { url: string; alt: string };
  search?: { label: string; value: string; set: (value: string) => void }; choice?: { label: string; value: string; options: { value: string; label: string }[]; set: (value: string) => void };
  more?: { busy: boolean; load: () => void } | undefined;
}
export interface AdminView { query: { data: unknown; error: unknown; refetch: () => unknown }; blocks: AdminBlock[] }
export interface ViewContext { t: Translate; locale: Locale; role: Role }

const LANGUAGES = ['ar', 'en', 'fr'] as const;
const text = (v: Values, key: string) => String(v[key] ?? '').trim();
const number = (v: Values, key: string) => (text(v, key) === '' ? null : Number(text(v, key).replace(',', '.')));
const every = (v: Values, key: string) => Object.fromEntries(LANGUAGES.map((l) => [l, text(v, `${key}_${l}`)])) as Record<Locale, string>;
const spread = (key: string, words: Partial<Record<Locale, string>> = {}) => Object.fromEntries(LANGUAGES.map((l) => [`${key}_${l}`, words[l] ?? '']));
const inEvery = (t: Translate, key: string, label: MessageKey, field: Partial<FormField> = {}): FormField[] =>
  LANGUAGES.map((l) => ({ key: `${key}_${l}`, label: t('admin.in_language', { what: t(label), language: t(`admin.lang_${l}`) }), type: 'text', ...field }));

// ───────── Money ─────────
function usePlansView({ t, locale }: ViewContext): AdminView {
  const query = useAdminBilling();
  const change = useChangeBilling();
  const n = (x: number) => formatNumber(x, locale);
  const form = (plan?: AdminBilling['plans'][number]): AdminForm => ({
    title: plan ? textIn(plan.name, locale) : t('admin.plan_new'),
    values: {
      id: '', ...spread('name', plan?.name), ...spread('description', plan?.description), rank: String(plan?.rank ?? 15), price: plan?.price ? String(plan.price) : '', days: String(plan?.days ?? 30),
      storage: String(plan?.storage_mb ?? 500), enabled: plan?.enabled ?? false,
      ...Object.fromEntries(USAGE_KINDS.flatMap((k) => { const l = plan?.limits.find((x) => x.kind === k); return [[`${k}_d`, String(l?.daily ?? '')], [`${k}_m`, String(l?.monthly ?? '')]]; })),
    },
    fields: [
      ...(plan ? [] : [{ key: 'id', label: t('admin.plan_id'), hint: t('admin.plan_id_hint'), type: 'text' as const, max: 30 }]),
      ...inEvery(t, 'name', 'admin.name', { max: 40 }), ...inEvery(t, 'description', 'admin.description', { max: 300, optional: true }),
      ...(plan?.id === 'free' ? [] : [
        { key: 'price', label: t('admin.price_in', { currency: query.data?.payments.currency ?? '' }), hint: t('admin.price_empty'), type: 'number' as const, optional: true },
        { key: 'days', label: t('admin.plan_days'), type: 'number' as const },
        { key: 'rank', label: t('admin.plan_rank'), hint: t('admin.plan_rank_hint'), type: 'number' as const },
        { key: 'enabled', label: t('admin.plan_shown'), type: 'switch' as const }]),
      { key: 'storage', label: t('admin.plan_storage'), type: 'number' },
      ...USAGE_KINDS.flatMap((k): FormField[] => [{ key: `${k}_d`, label: `${t(`usage.${k}`)}: ${t('admin.daily')}`, type: 'number' }, { key: `${k}_m`, label: `${t(`usage.${k}`)}: ${t('admin.monthly')}`, type: 'number' }]),
    ],
    send: (v) => {
      const body: PlanInput = {
        rank: number(v, 'rank')!, name: every(v, 'name'), description: every(v, 'description'), price: number(v, 'price'), days: number(v, 'days')!, storage_mb: number(v, 'storage')!, enabled: v.enabled === true,
        limits: USAGE_KINDS.map((kind) => ({ kind, daily: number(v, `${kind}_d`)!, monthly: number(v, `${kind}_m`)! })),
      };
      return change.mutateAsync({ plan: { id: plan?.id ?? text(v, 'id'), ...body } });
    },
  });
  return { query, blocks: query.data ? [{
    id: 'plans', hint: t('admin.plans_hint'), add: { label: t('admin.plan_new'), form: form() },
    rows: query.data.plans.map((p) => ({
      id: p.id, title: textIn(p.name, locale), form: form(p),
      text: p.id === 'free' ? t('admin.plan_free') : p.price ? t('plans.price', { price: formatPrice(p.price, query.data.payments.currency, locale), days: p.days }) : t('plans.not_sold'),
      meta: t(p.id === 'free' ? 'admin.plan_facts_free' : 'admin.plan_facts', { people: n(p.people), messages: n(p.limits.find((l) => l.kind === 'message')!.daily), storage: formatBytes(p.storage_mb * 1048576, locale) }),
      tag: p.enabled ? undefined : { text: t('admin.hidden') },
    })),
  }] : [] };
}

function usePaymentsView({ t, locale }: ViewContext): AdminView {
  const query = useAdminBilling();
  const payments = useAdminPayments();
  const setting = useChangeSetting();
  const refund = useRefund();
  if (!query.data) return { query, blocks: [] };
  const { payments: state, plans } = query.data;
  return { query, blocks: [
    { id: 'state', hint: t('admin.pay_hint'), rows: [
      { id: 'provider', title: t('admin.pay_provider'), text: state.provider ?? t('admin.pay_none'), tag: state.provider ? (state.live ? { text: t('admin.pay_live'), tone: 'ok' } : { text: t('admin.pay_test'), tone: 'now' }) : undefined },
      { id: 'tested', title: t('admin.pay_tested'), tag: state.tested ? { text: t('common.yes'), tone: 'ok' } : { text: t('common.no') } },
      { id: 'open', title: t('admin.pay_open'), text: t(state.live && state.tested ? 'admin.pay_open_hint' : 'admin.pay_locked'),
        toggle: state.enabled || (state.live && state.tested) ? { label: t('admin.pay_open'), on: state.enabled, change: (value) => setting.mutateAsync({ key: 'payments_enabled', value }) } : undefined },
    ] },
    { id: 'list', title: t('payments.title'), empty: t('admin.pay_empty'), more: payments.hasNextPage ? { busy: payments.isFetchingNextPage, load: () => void payments.fetchNextPage() } : undefined,
      rows: payments.items.map((p) => ({
        id: p.id, title: `${p.name ?? t('admin.gone')}: ${p.plan_id ? textIn(plans.find((x) => x.id === p.plan_id)?.name ?? { en: p.plan_id }, locale) : t('credits.balance', { n: formatNumber(p.credits!, locale) })}`,
        text: `${formatPrice(p.amount, p.currency, locale)}${p.live ? '' : ` (${t('payments.test')})`}`, meta: formatMoment(p.created_at, locale),
        tag: { text: t(`payments.${p.status}`), ...(p.status === 'paid' ? { tone: 'ok' as const } : p.status === 'review' ? { tone: 'bad' as const } : {}) },
        act: p.status === 'paid' ? { label: t('admin.refund'), danger: true, confirm: t('admin.refund_body'), run: () => refund.mutateAsync(p.id) } : undefined,
      })) },
  ] };
}

function useCreditsView({ t, locale }: ViewContext): AdminView {
  const query = useAdminBilling();
  const change = useChangeBilling();
  if (!query.data) return { query, blocks: [] };
  const { packs, credit_prices, payments: { currency } } = query.data;
  const pack = (p?: AdminBilling['packs'][number]): AdminForm => ({
    title: p ? t('credits.balance', { n: formatNumber(p.credits, locale) }) : t('admin.pack_new'),
    values: { credits: String(p?.credits ?? ''), price: String(p?.price ?? ''), enabled: p?.enabled ?? true },
    fields: [{ key: 'credits', label: t('credits.title'), type: 'number' }, { key: 'price', label: t('admin.price_in', { currency }), type: 'number' }, { key: 'enabled', label: t('admin.for_sale'), type: 'switch' }],
    send: (v) => change.mutateAsync({ pack: { id: p?.id ?? null, credits: number(v, 'credits')!, price: number(v, 'price')!, enabled: v.enabled === true } }),
  });
  return { query, blocks: [
    { id: 'prices', title: t('credits.prices'), hint: t('admin.credit_hint'), rows: credit_prices.map(({ kind, credits }) => ({
      id: kind, title: t(`usage.${kind}`), tag: { text: formatNumber(credits, locale) },
      form: { title: t(`usage.${kind}`), values: { credits: String(credits) }, fields: [{ key: 'credits', label: t('credits.title'), type: 'number' }], send: (v) => change.mutateAsync({ price: { kind, credits: number(v, 'credits')! } }) },
    })) },
    { id: 'packs', title: t('credits.packs'), empty: t('admin.packs_empty'), add: { label: t('admin.pack_new'), form: pack() }, rows: packs.map((p) => ({
      id: p.id, title: t('credits.balance', { n: formatNumber(p.credits, locale) }), text: formatPrice(p.price, currency, locale), tag: p.enabled ? undefined : { text: t('admin.hidden') }, form: pack(p),
    })) },
  ] };
}

function usePromotionsView({ t, locale }: ViewContext): AdminView {
  const query = useAdminBilling();
  const change = useChangeBilling();
  if (!query.data) return { query, blocks: [] };
  const { offers, plans } = query.data;
  const nameOf = (id: string) => textIn(plans.find((p) => p.id === id)?.name ?? { en: id }, locale);
  const paid = plans.filter((p) => p.id !== 'free').map((p) => ({ value: p.id, label: nameOf(p.id) }));
  const add: AdminForm = {
    title: t('admin.offer_new'), submit: t('admin.create'),
    values: { kind: 'plan', title: '', plan: paid[0]?.value ?? '', any_plan: '', days: '7', credits: '50', percent: '20', code: '', audience: 'all', user: '', starts: '', ends: '', max: '' },
    fields: [
      { key: 'kind', label: t('admin.offer_kind'), type: 'choice', options: (['plan', 'credits', 'discount'] as const).map((value) => ({ value, label: t(`admin.offer_${value}`) })) },
      { key: 'title', label: t('admin.offer_title'), hint: t('admin.offer_title_hint'), type: 'text', max: 120 },
      { key: 'plan', label: t('admin.plan'), type: 'choice', options: paid, when: (v) => v.kind === 'plan' },
      { key: 'days', label: t('admin.plan_days'), type: 'number', when: (v) => v.kind === 'plan' },
      { key: 'credits', label: t('credits.title'), type: 'number', when: (v) => v.kind === 'credits' },
      { key: 'percent', label: t('admin.offer_percent'), type: 'number', when: (v) => v.kind === 'discount' },
      { key: 'any_plan', label: t('admin.offer_for'), type: 'choice', options: [{ value: '', label: t('plans.everything') }, ...paid], when: (v) => v.kind === 'discount' },
      { key: 'code', label: t('plans.code'), hint: t('admin.offer_code_hint'), type: 'text', max: 40, optional: true },
      { key: 'audience', label: t('admin.offer_audience'), type: 'choice', options: AUDIENCES.map((value) => ({ value, label: t(`admin.audience_${value}`) })) },
      { key: 'user', label: t('admin.offer_user'), hint: t('admin.offer_user_hint'), type: 'text', optional: true },
      { key: 'starts', label: t('admin.starts'), type: 'date', optional: true }, { key: 'ends', label: t('admin.ends'), type: 'date', optional: true },
      { key: 'max', label: t('admin.offer_max'), hint: t('admin.offer_max_hint'), type: 'number', optional: true },
    ],
    send: (v) => {
      const about = { title: text(v, 'title'), code: text(v, 'code') || null, audience: v.audience, user_id: text(v, 'user') || null, starts_at: text(v, 'starts') || null, ends_at: text(v, 'ends') || null, max_uses: number(v, 'max') };
      const what = v.kind === 'plan' ? { plan_id: v.plan, days: number(v, 'days') } : v.kind === 'credits' ? { credits: number(v, 'credits') } : { percent: number(v, 'percent'), plan_id: text(v, 'any_plan') || null };
      return change.mutateAsync({ offer: { kind: v.kind, ...what, ...about } as unknown as OfferInput });
    },
  };
  return { query, blocks: [{ id: 'offers', title: t('admin.offers'), hint: t('admin.offers_hint'), empty: t('admin.offers_empty'), add: { label: t('admin.offer_new'), form: add }, rows: offers.map((o) => ({
    id: o.id, title: o.title, text: `${offerText(o, nameOf, t)}${o.code ? ` \u2068${o.code}\u2069` : ''}`,
    meta: [t(`admin.audience_${o.user_id ? 'one' : o.audience}`), o.max_uses ? t('admin.offer_used_of', { n: o.uses, max: o.max_uses }) : t('admin.offer_used', { n: o.uses }), ...(o.ends_at ? [t('plans.until', { time: formatMoment(o.ends_at, locale) })] : [])].join(locale === 'ar' ? '، ' : ', '),
    toggle: { label: o.title, on: o.enabled, change: (enabled) => change.mutateAsync({ offerSwitch: { id: o.id, enabled } }) },
  })) }] };
}

/** What a person has, and giving them more. Part of that person's page. */
export function usePersonBlock({ t, locale, role }: ViewContext, { user, plan_id, subscriptions, credits }: AdminUserDetail): AdminBlock {
  const change = useChangeUser();
  const plans = useAdminBilling(may(role, 'grants')).data?.plans ?? [];
  const nameOf = (id: string) => textIn(plans.find((p) => p.id === id)?.name ?? { en: id.toUpperCase() }, locale);
  const give = may(role, 'grants');
  const paid = plans.filter((p) => p.id !== 'free').map((p) => ({ value: p.id, label: nameOf(p.id) }));
  const note: FormField = { key: 'note', label: t('admin.give_note'), type: 'text', max: 200, optional: true };
  return { id: 'has', rows: [
    { id: 'plan', title: `${t('admin.plan')}: ${nameOf(plan_id)}`, form: give && paid.length ? {
      title: t('admin.give_plan'), values: { plan: paid[0]!.value, days: '30', note: '' },
      fields: [{ key: 'plan', label: t('admin.plan'), type: 'choice', options: paid }, { key: 'days', label: t('admin.plan_days'), type: 'number' }, note],
      send: (v) => change.mutateAsync({ id: user.id, action: 'plan', plan_id: String(v.plan), days: number(v, 'days'), note: text(v, 'note') }),
    } : undefined },
    ...subscriptions.map((s): AdminRow => ({ id: s.id, title: nameOf(s.plan_id), text: s.ends_at ? t('plans.until', { time: formatMoment(s.ends_at, locale) }) : undefined,
      act: give ? { label: t('admin.end_plan'), danger: true, confirm: t('admin.end_plan_body'), run: () => change.mutateAsync({ id: user.id, action: 'end', subscription_id: s.id }) } : undefined })),
    { id: 'credits', title: t('credits.balance', { n: formatNumber(credits, locale) }), form: give ? {
      title: t('admin.give_credits'), values: { amount: '', note: '' }, fields: [{ key: 'amount', label: t('credits.title'), hint: t('admin.give_credits_hint'), type: 'number', signed: true }, note],
      send: (v) => change.mutateAsync({ id: user.id, action: 'credits', amount: number(v, 'amount')!, note: text(v, 'note') }),
    } : undefined },
  ] };
}

// ───────── The AI side ─────────
function useProvidersView({ t, role }: ViewContext): AdminView {
  const query = useAdminModels();
  const change = useChangeProvider();
  const discover = useDiscoverModels();
  return { query, blocks: query.data ? [{ id: 'providers', hint: t('admin.providers_hint'), rows: query.data.providers.map((p) => ({
    id: p.id, title: p.display_name, text: `${t(`admin.${p.billing}`)}. ${t('admin.provider_models', { n: query.data.models.filter((m) => m.provider_id === p.id && m.enabled).length })}`,
    tag: p.connected ? { text: t('admin.connected'), tone: 'ok' } : { text: t('admin.no_key') },
    toggle: may(role, 'settings') ? { label: p.display_name, on: p.enabled, change: (enabled) => change.mutateAsync({ id: p.id, enabled }) } : undefined,
    act: p.can_list ? { label: t('admin.discover'), run: () => discover.mutateAsync(p.id) } : undefined,
  })) }] : [] };
}

const AREAS = {
  chat: { features: ['chat', 'studio', 'files', 'search', 'github'], capabilities: ['text', 'search'], kind: null },
  images: { features: ['images'], capabilities: ['image'], kind: 'image' },
  videos: { features: ['videos'], capabilities: ['video'], kind: 'video' },
  audio: { features: ['audio', 'voice'], capabilities: ['tts', 'stt'], kind: 'audio' },
} as const satisfies Record<string, { features: readonly Feature[]; capabilities: readonly string[]; kind: string | null }>;
const AUDIO_TASKS = ['speak', 'transcribe', 'audio'];
const areaOf = (task: string) => (AUDIO_TASKS.includes(task) ? 'audio' : task === 'image' ? 'images' : task === 'video' ? 'videos' : task === 'family' ? 'family' : 'chat');

function useFeatureRows({ t, role }: ViewContext, names: readonly Feature[]) {
  const query = useAdminSettings();
  const setting = useChangeSetting();
  const features = query.data?.features ?? {};
  const rows = names.map((f): AdminRow => ({
    id: f, title: t(`feature.${f}`), tag: features[f] === false ? { text: t('admin.off'), tone: 'bad' } : { text: t('admin.on'), tone: 'ok' },
    toggle: may(role, 'settings') ? { label: t(`feature.${f}`), on: features[f] !== false, change: (on) => setting.mutateAsync({ key: 'features', value: { ...features, [f]: on } }) } : undefined,
  }));
  return { query, rows };
}

/** One studio: its switches, how it has been used, and the models behind it. */
const area = (id: keyof typeof AREAS) => function useAreaView(context: ViewContext): AdminView {
  const { t, locale } = context;
  const { features, capabilities, kind } = AREAS[id];
  const switches = useFeatureRows(context, features);
  const query = useAdminAnalytics(7);
  const models = useAdminModels().data?.models.filter((m) => (capabilities as readonly string[]).includes(m.capability) && m.enabled) ?? [];
  if (!query.data || !switches.query.data) return { query: query.data ? switches.query : query, blocks: [] };
  const n = (x: number) => formatNumber(x, locale);
  const tasks = query.data.tasks.filter((x) => areaOf(x.task) === id && x.task !== 'model_test');
  const made = query.data.creations.filter((c) => c.kind === kind);
  const sum = <T,>(list: T[], of: (x: T) => number) => list.reduce((s, x) => s + of(x), 0);
  return { query, blocks: [
    { id: 'switch', rows: switches.rows },
    { id: 'use', title: t('admin.week'), stats: [
      ...(kind ? [{ label: t('admin.made'), value: n(sum(made, (c) => c.total)) }, { label: t('admin.failures'), value: n(sum(made, (c) => c.failed)) }] : []),
      { label: t('admin.requests'), value: n(sum(tasks, (x) => x.calls)) }, ...(kind ? [] : [{ label: t('admin.failures'), value: n(sum(tasks, (x) => x.failed)) }]),
      ...(id === 'videos' || id === 'audio' ? [{ label: t('admin.minutes'), value: n(Math.round(sum(made, (c) => Number(c.seconds)) / 6) / 10) }] : []),
      { label: t('admin.cost'), value: formatUsd(sum(tasks, (x) => Number(x.cost_usd)), locale) },
    ] },
    ...(made.length ? [{ id: 'tools', title: t('admin.by_tool'), rows: made.map((c) => ({ id: c.tool, title: t(`create.${c.tool}` as MessageKey) ?? c.tool, text: t('admin.tool_facts', { n: n(c.total), people: n(c.people) }), tag: c.failed ? { text: t('admin.failed', { n: n(c.failed) }), tone: 'bad' as const } : undefined })) }] : []),
    { id: 'models', title: t('admin.models_behind'), empty: t(kind === 'image' || kind === 'video' ? 'admin.models_none_tools' : 'admin.models_none_here'), rows: models.map((m) => ({
      id: String(m.id), title: m.display_name ?? m.model, text: `${m.provider_id}. ${t(`admin.${m.billing}`)}`, tag: m.ready ? { text: t('admin.ready'), tone: 'ok' } : { text: t('admin.no_key') } })) },
  ] };
};

function useCharacterView({ t, locale, role }: ViewContext): AdminView {
  const query = useAdminSettings();
  const stats = useAdminAnalytics(7).data;
  const setting = useChangeSetting();
  const off = query.data?.wardrobe_off ?? [];
  return { query, blocks: query.data ? [{ id: 'outfits', title: t('admin.wardrobe'), hint: t('admin.wardrobe_hint'), rows: OUTFIT_IDS.map((id) => ({
    id, title: OUTFITS[id].name[locale], text: stats ? t('admin.worn_by', { n: formatNumber(stats.outfits[id] ?? 0, locale) }) : undefined,
    tag: id === 'classic' ? { text: t('admin.always') } : undefined,
    toggle: id === 'classic' || !may(role, 'settings') ? undefined : { label: OUTFITS[id].name[locale], on: !off.includes(id), change: (on) => setting.mutateAsync({ key: 'wardrobe_off', value: on ? off.filter((x) => x !== id) : [...off, id] }) },
  })) }] : [] };
}

function useFamilyView(context: ViewContext): AdminView {
  const { t, locale } = context;
  const { query, rows } = useFeatureRows(context, ['family']);
  const stats = useAdminAnalytics(7).data;
  const talk = stats?.tasks.find((x) => x.task === 'family');
  return { query, blocks: query.data ? [
    { id: 'switch', hint: t('admin.family_hint'), rows },
    { id: 'use', title: t('admin.week'), stats: [{ label: t('admin.family_on'), value: formatNumber(stats?.family_on ?? 0, locale) }, { label: t('admin.family_talks'), value: formatNumber(talk?.calls ?? 0, locale) }, { label: t('admin.failures'), value: formatNumber(talk?.failed ?? 0, locale) }] },
    { id: 'members', title: t('admin.members'), rows: FAMILY_IDS.map((id) => ({ id, title: memberName(id, locale), text: id === 'whsto' ? undefined : `${RELATIVES[id].role[locale]}. ${RELATIVES[id].about[locale]}` })) },
  ] : [] };
}

// ───────── The product ─────────
function useWatermarkView({ t }: ViewContext): AdminView {
  const query = useAdminSettings();
  const setting = useChangeSetting();
  const look = query.data?.watermark ?? DEFAULT_LOOK;
  const preview = useMarkPreview(look);
  const read = (v: Values): MarkLook => ({ corner: v.corner as MarkLook['corner'], size: Number(v.size), opacity: Number(v.opacity) });
  const steps = (values: number[]) => values.map((x) => ({ value: String(x), label: `${Math.round(x * 100)}%` }));
  return { query, blocks: query.data ? [{
    id: 'look', hint: t('admin.mark_hint'), ...(preview.data ? { image: { url: preview.data.url, alt: t('admin.mark_preview') } } : {}),
    form: { title: t('admin.section.watermark'), values: { corner: look.corner, size: String(look.size), opacity: String(look.opacity) }, fields: [
      { key: 'corner', label: t('admin.mark_corner'), type: 'choice', options: CORNERS.map((value) => ({ value, label: t(`admin.corner_${value}`) })) },
      { key: 'size', label: t('admin.mark_size'), type: 'choice', options: steps([0.8, 1, 1.2, 1.4, 1.6]) }, { key: 'opacity', label: t('admin.mark_opacity'), type: 'choice', options: steps([0.7, 0.8, 0.9, 1]) },
    ], send: (v) => setting.mutateAsync({ key: 'watermark', value: read(v) }) },
  }] : [] };
}

function useStorageView({ t, locale }: ViewContext): AdminView {
  const query = useAdminStorage();
  const n = (x: number) => formatNumber(x, locale);
  const bytes = (x: number) => (x ? formatBytes(x, locale) : n(0));
  return { query, blocks: query.data ? [
    { id: 'total', hint: t('admin.storage_hint'), stats: [{ label: t('admin.storage_total'), value: bytes(query.data.buckets.reduce((s, b) => s + Number(b.bytes), 0)) }] },
    { id: 'kinds', title: t('admin.storage_kinds'), rows: query.data.kinds.map((k) => ({ id: k.kind, title: t(`admin.kind_${k.kind}`), text: t('admin.items', { n: n(k.items) }), tag: { text: bytes(Number(k.bytes)) } })) },
    { id: 'buckets', title: t('admin.storage_places'), hint: t('admin.storage_places_hint'), rows: query.data.buckets.map((b) => ({ id: b.bucket, title: b.bucket, text: t('admin.items', { n: n(b.items) }), tag: { text: bytes(Number(b.bytes)) } })) },
    { id: 'people', title: t('admin.storage_people'), empty: t('admin.nothing'), rows: query.data.people.map((p) => ({ id: p.id, title: p.name || p.id.slice(0, 8), tag: { text: bytes(Number(p.bytes)) } })) },
  ] : [] };
}

/** Rows for changing the app's own words, from the keys that match. */
function useWords({ t, locale }: ViewContext, keys: readonly MessageKey[], limit: number) {
  const query = useAdminTexts();
  const change = useChangeText();
  const [search, set] = useState('');
  const own = (key: string, l: Locale) => query.data?.find((o) => o.key === key && o.locale === l)?.text;
  const wanted = search.trim().toLowerCase();
  const found = keys.filter((k) => !wanted || k.includes(wanted) || LANGUAGES.some((l) => (own(k, l) ?? dictionaries[l][k]).toLowerCase().includes(wanted)));
  const changed = (k: string) => !!query.data?.some((o) => o.key === k);
  const rows = found.sort((a, b) => Number(changed(b)) - Number(changed(a))).slice(0, limit).map((key): AdminRow => ({
    id: key, title: own(key, locale) ?? dictionaries[locale][key], meta: `\u2066${key}\u2069`, tag: changed(key) ? { text: t('admin.changed'), tone: 'now' } : undefined,
    form: {
      title: key, values: Object.fromEntries(LANGUAGES.map((l) => [l, own(key, l) ?? dictionaries[l][key]])),
      fields: LANGUAGES.map((l) => ({ key: l, label: t(`admin.lang_${l}`), hint: t('admin.text_original', { text: dictionaries[l][key] }), type: 'long', max: 1000, optional: true })),
      send: async (v) => {
        for (const l of LANGUAGES) {
          const next = text(v, l);
          const value = !next || next === dictionaries[l][key] ? null : next;
          if (value !== (own(key, l) ?? null)) await change.mutateAsync({ key, locale: l, text: value });
        }
      },
    },
  }));
  return { query, block: { id: 'words', search: { label: t('admin.text_search'), value: search, set }, empty: t('common.no_results'), rows, hint: found.length > limit ? t('admin.text_more', { n: found.length - limit }) : undefined } satisfies AdminBlock };
}
const KEYS = Object.keys(dictionaries.en) as MessageKey[];
const FRONT = KEYS.filter((k) => /^(app\.tagline$|welcome\.|auth\.|home\.)/.test(k) && !k.startsWith('auth.error'));

function useContentView(context: ViewContext): AdminView {
  const { t, locale } = context;
  const query = useAdminAnnouncements();
  const save = useSaveAnnouncement();
  const remove = useRemoveAnnouncement();
  const words = useWords(context, FRONT, 20);
  const form = (a?: Announcement): AdminForm => ({
    title: a ? textIn(a.title, locale) : t('admin.news_new'),
    values: { ...spread('title', a?.title), ...spread('body', a?.body), tone: a?.tone ?? 'info', link: a?.link ?? '', starts: a?.starts_at ?? '', ends: a?.ends_at ?? '', enabled: a?.enabled ?? true },
    fields: [...inEvery(t, 'title', 'admin.news_title', { max: 120 }), ...inEvery(t, 'body', 'admin.news_body', { type: 'long', max: 500, optional: true }),
      { key: 'tone', label: t('admin.news_tone'), type: 'choice', options: [{ value: 'info', label: t('admin.tone_info') }, { value: 'warning', label: t('admin.tone_warning') }] },
      { key: 'link', label: t('admin.link'), hint: t('admin.link_hint'), type: 'text', max: 500, optional: true },
      { key: 'starts', label: t('admin.starts'), type: 'date', optional: true }, { key: 'ends', label: t('admin.ends'), type: 'date', optional: true }, { key: 'enabled', label: t('admin.shown'), type: 'switch' }],
    send: (v) => save.mutateAsync({ id: a?.id ?? null, title: every(v, 'title'), body: every(v, 'body'), tone: v.tone as 'info' | 'warning', link: text(v, 'link') || null, starts_at: text(v, 'starts') || null, ends_at: text(v, 'ends') || null, enabled: v.enabled === true }),
  });
  return { query: query.data ? words.query : query, blocks: query.data && words.query.data ? [
    { id: 'news', title: t('admin.news'), hint: t('admin.news_hint'), empty: t('admin.news_empty'), add: { label: t('admin.news_new'), form: form() }, rows: query.data.map((a) => {
      const over = !!a.ends_at && new Date(a.ends_at) < new Date();
      const later = new Date(a.starts_at) > new Date();
      return { id: a.id, title: textIn(a.title, locale), text: textIn(a.body, locale), meta: `${formatMoment(a.starts_at, locale)}${a.ends_at ? ` – ${formatMoment(a.ends_at, locale)}` : ''}`,
        tag: !a.enabled ? { text: t('admin.hidden') } : over ? { text: t('admin.over') } : later ? { text: t('admin.later'), tone: 'now' } : { text: t('admin.shown'), tone: 'ok' }, form: form(a),
        act: { label: t('common.delete'), danger: true, confirm: t('admin.news_delete'), run: () => remove.mutateAsync(a.id) } };
    }) },
    { ...words.block, title: t('admin.front_words') },
  ] : [] };
}
function useTextsView(context: ViewContext): AdminView {
  const { query, block } = useWords(context, KEYS, 40);
  return { query, blocks: query.data ? [{ ...block, hint: `${context.t('admin.texts_hint')}${block.hint ? ` ${block.hint}` : ''}` }] : [] };
}

function useCampaignsView({ t, locale }: ViewContext): AdminView {
  const query = useAdminCampaigns();
  const send = useSendCampaign();
  const reach = useCampaignReach();
  const plans = useAdminBilling().data?.plans ?? [];
  const nameOf = (id: string) => textIn(plans.find((p) => p.id === id)?.name ?? { en: id }, locale);
  const n = (x: number) => formatNumber(x, locale);
  const read = (v: Values): CampaignInput => ({
    kind: v.kind as 'news', audience: v.audience as 'all', plan_id: v.audience === 'plan' ? String(v.plan) : null, users: v.audience === 'selected' ? text(v, 'users').split(/[\s,،]+/).filter(Boolean) : [],
    title: every(v, 'title'), body: every(v, 'body'), link: text(v, 'link') || null,
  });
  const add: AdminForm = {
    title: t('admin.campaign_new'), submit: t('common.send'),
    values: { kind: 'news', audience: 'all', plan: plans[0]?.id ?? 'free', users: '', ...spread('title'), ...spread('body'), link: '' },
    fields: [
      { key: 'kind', label: t('admin.news_tone'), hint: t('admin.campaign_kind_hint'), type: 'choice', options: [{ value: 'news', label: t('admin.campaign_news') }, { value: 'promo', label: t('admin.campaign_promo') }] },
      { key: 'audience', label: t('admin.offer_audience'), type: 'choice', options: CAMPAIGN_AUDIENCES.map((value) => ({ value, label: t(`admin.audience_${value}`) })) },
      { key: 'plan', label: t('admin.plan'), type: 'choice', options: plans.map((p) => ({ value: p.id, label: nameOf(p.id) })), when: (v) => v.audience === 'plan' },
      { key: 'users', label: t('admin.campaign_users'), hint: t('admin.offer_user_hint'), type: 'long', max: 20_000, when: (v) => v.audience === 'selected' },
      ...inEvery(t, 'title', 'admin.news_title', { max: 120 }), ...inEvery(t, 'body', 'admin.news_body', { type: 'long', max: 500, optional: true }),
      { key: 'link', label: t('admin.link'), hint: t('admin.link_hint'), type: 'text', max: 500, optional: true },
    ],
    confirm: async (v) => {
      const { people } = await reach(read(v));
      return people ? t('admin.campaign_confirm', { n: n(people) }) : t('admin.campaign_nobody');
    },
    send: (v) => send.mutateAsync(read(v)),
  };
  return { query, blocks: query.data ? [{ id: 'campaigns', hint: t('admin.campaigns_hint'), empty: t('admin.campaigns_empty'), add: { label: t('admin.campaign_new'), form: add }, rows: query.data.map((c) => ({
    id: c.id, title: textIn(c.title, locale), text: textIn(c.body, locale), meta: `${t(c.kind === 'promo' ? 'admin.campaign_promo' : 'admin.campaign_news')}. ${c.plan_id ? nameOf(c.plan_id) : t(`admin.audience_${c.audience}`)}. ${formatMoment(c.created_at, locale)}`,
    tag: { text: t('admin.campaign_reached', { n: n(c.recipients) }) } })) }] : [] };
}

function useSettingsView(context: ViewContext): AdminView {
  const { t } = context;
  const query = useAdminSettings();
  const setting = useChangeSetting();
  return { query, blocks: query.data ? [{ id: 'app', rows: [
    { id: 'maintenance', title: t('admin.maintenance'), text: t('admin.maintenance_hint'), toggle: { label: t('admin.maintenance'), on: query.data.maintenance, change: (value) => setting.mutateAsync({ key: 'maintenance', value }) } },
    { id: 'support', title: t('admin.support_open'), text: t('admin.support_open_hint'), toggle: { label: t('admin.support_open'), on: query.data.support_open, change: (value) => setting.mutateAsync({ key: 'support_open', value }) } },
  ] }] : [] };
}

// ───────── Watching over it ─────────
function useAnalyticsView({ t, locale }: ViewContext): AdminView {
  const [days, set] = useState('14');
  const query = useAdminAnalytics(Number(days));
  const n = (x: number) => formatNumber(x, locale);
  if (!query.data) return { query, blocks: [] };
  const a = query.data;
  const bars = (id: 'active' | 'signups' | 'messages' | 'creations'): AdminBlock => ({ id, title: t(`admin.chart_${id}`), bars: a.days.map((d) => ({ id: d.day, label: `${formatDate(`${d.day}T12:00:00Z`, locale)}: ${n(d[id])}`, short: String(Number(d.day.slice(8))), value: d[id] })) });
  const share = (counts: Record<string, number>, name: (key: string) => string): AdminRow[] => Object.entries(counts).sort((x, y) => y[1] - x[1]).map(([id, count]) => ({ id, title: name(id), tag: { text: n(count) } }));
  const work = a.tasks.filter((x) => x.task !== 'model_test');
  return { query, blocks: [
    { id: 'range', choice: { label: t('admin.range'), value: days, set, options: ['7', '14', '30', '90'].map((value) => ({ value, label: t('admin.last_days', { n: value }) })) } },
    bars('active'), bars('messages'), bars('creations'), bars('signups'),
    { id: 'work', title: t('admin.work'), empty: t('admin.nothing'), rows: work.map((x) => ({ id: x.task, title: taskName(t, x.task), text: t('admin.work_facts', { n: n(x.calls), people: n(x.people), time: (x.median_ms / 1000).toFixed(1) }), meta: formatUsd(Number(x.cost_usd), locale), tag: x.failed ? { text: t('admin.failed', { n: n(x.failed) }), tone: 'bad' } : undefined })) },
    { id: 'languages', title: t('admin.languages'), rows: share(a.locales, (l) => t(`admin.lang_${l}` as MessageKey)) },
    { id: 'plans', title: t('admin.on_plans'), empty: t('admin.nothing'), rows: share(a.plans, (p) => p.toUpperCase()) },
  ] };
}
/** The server's names for its work. One it has no words for is shown as it is. */
const taskName = (t: Translate, task: string) => (`task.${task}` in dictionaries.en ? t(`task.${task}` as MessageKey) : task);

function useLogsView({ t, locale }: ViewContext): AdminView {
  const query = useAdminFaults();
  if (!query.data) return { query, blocks: [] };
  const { server, models, creations, system } = query.data;
  const n = (x: number) => formatNumber(x, locale);
  const hours = system.uptime_s / 3600;
  const times = (x: number) => ({ text: t('admin.times', { n: n(x) }), tone: 'bad' as const });
  return { query, blocks: [
    { id: 'system', title: t('admin.system'), stats: [{ label: t('admin.uptime'), value: t('admin.hours', { n: n(Math.round(hours * 10) / 10) }) }, { label: t('admin.memory'), value: formatBytes(system.memory_mb * 1048576, locale) }], rows: [
      { id: 'node', title: 'Node.js', tag: { text: system.node } }, { id: 'ffmpeg', title: 'FFmpeg', tag: system.ffmpeg ? { text: t('admin.ready'), tone: 'ok' } : { text: t('admin.missing'), tone: 'bad' } },
      { id: 'worker', title: t('admin.worker'), tag: system.worker ? { text: t('admin.on'), tone: 'ok' } : { text: t('admin.off') } },
      ...(system.simulator ? [{ id: 'mock', title: t('app.mock'), tag: { text: t('admin.on'), tone: 'bad' as const } }] : []) ] },
    { id: 'server', title: t('admin.faults_server'), hint: t('admin.faults_hint'), empty: t('admin.faults_none'), rows: server.map((f) => ({ id: String(f.id), title: `\u2066${f.method} ${f.route}\u2069`, text: `\u2066${f.name}: ${f.message}\u2069`, meta: `${formatMoment(f.last_at, locale)}${f.place ? ` \u2066${f.place}\u2069` : ''}`, tag: times(f.times) })) },
    { id: 'models', title: t('admin.faults_models'), empty: t('admin.faults_none'), rows: models.map((f) => ({ id: `${f.model}${f.task}${f.code}`, title: `\u2066${f.model}\u2069`, text: `${taskName(t, f.task)}: \u2066${f.code}\u2069`, meta: formatMoment(f.last_at, locale), tag: times(f.times) })) },
    { id: 'creations', title: t('admin.faults_creations'), empty: t('admin.faults_none'), rows: creations.map((f) => ({ id: `${f.tool}${f.code}`, title: t(`create.${f.tool}` as MessageKey), text: `\u2066${f.code}\u2069`, meta: formatMoment(f.last_at, locale), tag: times(f.times) })) },
  ] };
}

function useSecurityView({ t, locale }: ViewContext): AdminView {
  const query = useAdminSecurity();
  if (!query.data) return { query, blocks: [] };
  const { staff, suspended, server, ...counts } = query.data;
  const n = (x: number) => formatNumber(x, locale);
  const check = (id: string, title: MessageKey, good: boolean, hint?: MessageKey): AdminRow => ({ id, title: t(title), text: !good && hint ? t(hint) : undefined, tag: good ? { text: t('admin.good'), tone: 'ok' } : { text: t('admin.not_set') } });
  return { query, blocks: [
    { id: 'counts', stats: [{ label: t('admin.sessions'), value: n(counts.sessions) }, { label: t('admin.unconfirmed'), value: n(counts.unconfirmed) }, { label: t('admin.staff'), value: n(staff.length) }, { label: t('admin.suspended'), value: n(suspended.length) }] },
    { id: 'checks', title: t('admin.checks'), hint: t('admin.checks_hint'), rows: [
      { id: 'rls', title: t('admin.check_rls'), tag: counts.open_tables ? { text: n(counts.open_tables), tone: 'bad' } : { text: t('admin.good'), tone: 'ok' } },
      check('origins', 'admin.check_origins', server.origins), check('proxy', 'admin.check_proxy', server.proxy, 'admin.check_proxy_hint'),
      check('github', 'admin.check_github', server.github), check('payments', 'admin.check_payments', server.payments), check('push', 'admin.check_push', server.push, 'admin.check_push_hint') ] },
    { id: 'suspended', title: t('admin.stat.suspended'), empty: t('admin.nothing'), rows: suspended.map((u) => ({ id: u.id, title: u.display_name || u.email, text: u.reason ?? undefined, meta: `${u.email}, ${formatMoment(u.suspended_at, locale)}` })) },
  ] };
}

function useRolesView({ t, locale }: ViewContext): AdminView {
  const query = useAdminSecurity();
  const permissions = Object.keys(NEEDS) as Permission[];
  return { query, blocks: query.data ? [
    { id: 'staff', title: t('admin.staff'), hint: t('admin.staff_hint'), rows: query.data.staff.map((u) => ({ id: u.id, title: u.display_name || u.email, text: u.email, meta: u.last_sign_in_at ? t('admin.last_seen', { time: formatMoment(u.last_sign_in_at, locale) }) : t('admin.never'), tag: { text: t(`role.${u.role}`), tone: 'now' } })) },
    { id: 'roles', title: t('admin.role_powers'), hint: t('admin.role_powers_hint'), rows: [...ROLES].reverse().map((r) => ({ id: r, title: t(`role.${r}`),
      text: r === 'platform_owner' ? t('admin.owner_powers') : permissions.filter((p) => NEEDS[p] === r).map((p) => t(`power.${p}`)).join(locale === 'ar' ? '، ' : ', ') || t(r === 'user' ? 'admin.no_powers' : 'admin.same_powers') })) },
  ] : [] };
}

function useSupportView({ t, locale }: ViewContext): AdminView {
  const [status, set] = useState<string>('open');
  const list = useAdminTickets(status as (typeof TICKET_STATES)[number]);
  return { query: { data: list.isPending ? undefined : list.items, error: list.error, refetch: list.refetch }, blocks: [
    { id: 'list', choice: { label: t('admin.support_state'), value: status, set, options: TICKET_STATES.map((value) => ({ value, label: t(`support.${value}`) })) }, empty: t('admin.support_empty'),
      rows: list.items.map((x) => ({ id: x.id, title: x.subject, text: `${x.name ?? t('admin.gone')}. ${t(`topic.${x.topic}`)}`, meta: formatMoment(x.updated_at, locale), ticket: x.id })),
      more: list.hasNextPage ? { busy: list.isFetchingNextPage, load: () => void list.fetchNextPage() } : undefined },
  ] };
}

/** Sections drawn from the data above. `null` ones have their own screens. */
export const ADMIN_SECTIONS = [
  { group: 'people', items: [
    { id: 'overview', needs: 'overview', view: null }, { id: 'people', needs: 'users', view: null }, { id: 'support', needs: 'support', view: useSupportView }, { id: 'roles', needs: 'security', view: useRolesView } ] },
  { group: 'money', items: [
    { id: 'plans', needs: 'billing', view: usePlansView }, { id: 'payments', needs: 'billing', view: usePaymentsView }, { id: 'credits', needs: 'billing', view: useCreditsView }, { id: 'promotions', needs: 'billing', view: usePromotionsView } ] },
  { group: 'ai', items: [
    { id: 'models', needs: 'models', view: null }, { id: 'providers', needs: 'models', view: useProvidersView }, { id: 'chat', needs: 'models', view: area('chat') }, { id: 'images', needs: 'models', view: area('images') },
    { id: 'videos', needs: 'models', view: area('videos') }, { id: 'audio', needs: 'models', view: area('audio') }, { id: 'character', needs: 'models', view: useCharacterView }, { id: 'family', needs: 'models', view: useFamilyView } ] },
  { group: 'product', items: [
    { id: 'content', needs: 'content', view: useContentView }, { id: 'campaigns', needs: 'content', view: useCampaignsView }, { id: 'texts', needs: 'content', view: useTextsView }, { id: 'watermark', needs: 'settings', view: useWatermarkView }, { id: 'settings', needs: 'settings', view: useSettingsView },
    { id: 'limits', needs: 'limits', view: null }, { id: 'storage', needs: 'storage', view: useStorageView } ] },
  { group: 'watch', items: [
    { id: 'analytics', needs: 'analytics', view: useAnalyticsView }, { id: 'logs', needs: 'faults', view: useLogsView }, { id: 'security', needs: 'security', view: useSecurityView }, { id: 'trail', needs: 'audit', view: null } ] },
] as const satisfies readonly { group: string; items: readonly { id: string; needs: Permission; view: ((context: ViewContext) => AdminView) | null }[] }[];
export type AdminSection = (typeof ADMIN_SECTIONS)[number]['items'][number];
export type OwnScreen = Extract<AdminSection, { view: null }>['id'];
/** What this role may open. The server decides again on every request. */
export const sectionsFor = (role: Role) => ADMIN_SECTIONS.map(({ group, items }) => ({ group, items: (items as readonly AdminSection[]).filter((s) => may(role, s.needs)) })).filter((g) => g.items.length);

/** What is wrong with a form before it is sent: the key of the first field that needs attention. */
export function formProblem({ fields }: AdminForm, values: Values): string | null {
  for (const f of fields) {
    if (f.when && !f.when(values)) continue;
    const value = String(values[f.key] ?? '').trim();
    if (f.type === 'switch' || f.type === 'choice') continue;
    if (!value ? !f.optional : f.type === 'number' && !(f.signed ? /^-?\d+$/ : /^\d+([.,]\d{1,2})?$/).test(value)) return f.key;
  }
  return null;
}
export type { Analytics };
