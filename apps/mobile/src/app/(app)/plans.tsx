import { useState } from 'react';
import { View } from 'react-native';
import { formatBytes, formatDate, formatMoment, formatNumber, formatPrice, offerText, textIn, USAGE_KINDS, type Billing } from '@whsto/core';
import { useBilling, useCreditHistory, useCreditSwitch, useEndPlan, usePayments, useRedeem } from '@whsto/core/react';
import { Btn, Choice, Confirm, Input, Item, Meter, QueryView, Screen, Surface, Toggle, Txt, useToast } from '@/components/ui';
import { useUi } from '@/lib/preferences';

export default function Plans() {
  const { t } = useUi();
  return <Screen back title={t('plans.title')} body={t('plans.body')}><QueryView query={useBilling()} rows={8}>{(billing) => <Center billing={billing} />}</QueryView></Screen>;
}

/** The stores sell digital things only through their own payments, so the app shows and uses plans and leaves buying to the website. */
function Center({ billing }: { billing: Billing }) {
  const { t, locale } = useUi();
  const toast = useToast();
  const redeem = useRedeem();
  const auto = useCreditSwitch();
  const end = useEndPlan();
  const credits = useCreditHistory();
  const payments = usePayments();
  const [code, setCode] = useState('');
  const [ending, setEnding] = useState<string | null>(null);
  const [shown, setShown] = useState(billing.plan_id);
  const n = (x: number) => formatNumber(x, locale);
  const nameOf = (id: string) => textIn(billing.plans.find((p) => p.id === id)?.name ?? { en: id }, locale);
  const take = (what: { code: string } | { offer_id: string }) => redeem.mutate(what, {
    onSuccess: (r) => { toast.ok(r.kind === 'plan' ? t('plans.got_plan', { name: nameOf(r.plan_id!), days: r.days! }) : t('plans.got_credits', { n: n(r.credits!) })); setCode(''); },
    onError: toast.error,
  });
  const plan = billing.plans.find((p) => p.id === shown) ?? billing.plans[0]!;
  const head = (title: string) => <Txt v="lead" w={600} accessibilityRole="header">{title}</Txt>;
  const fact = (label: string, value: string, more?: string) => (
    <View key={label} style={{ flexDirection: 'row', gap: 12, alignItems: 'baseline' }}><Txt c="muted" style={{ flex: 1 }}>{label}</Txt><View style={{ alignItems: 'flex-end' }}><Txt>{value}</Txt>{more ? <Txt v="caption" c="muted">{more}</Txt> : null}</View></View>
  );
  return (
    <>
      <Surface>
        <View style={{ gap: 4 }}>
          <Txt c="muted">{t('plans.yours')}</Txt><Txt v="title">{nameOf(billing.plan_id)}</Txt>
          {billing.subscriptions.map((s) => {
            const started = new Date(s.starts_at) <= new Date();
            return (
              <View key={s.id} style={{ gap: 2 }}>
                <Txt c={started ? 'text' : 'muted'}>{`${nameOf(s.plan_id)}: ${!started ? t('plans.from', { time: formatDate(s.starts_at, locale) }) : s.ends_at ? t('plans.until', { time: formatDate(s.ends_at, locale) }) : t('plans.no_end')}`}</Txt>
                {started ? <View style={{ alignSelf: 'flex-start', marginStart: -12 }}><Btn variant="plain" title={t('plans.end')} onPress={() => setEnding(s.id)} /></View> : null}
              </View>
            );
          })}
        </View>
        <View style={{ gap: 4 }}><Txt c="muted">{t('credits.title')}</Txt><Txt v="title">{t('credits.balance', { n: n(billing.credits.balance) })}</Txt><Txt v="caption" c="muted">{t('credits.body')}</Txt></View>
        <View style={{ gap: 6 }}><Txt c="muted">{t('plans.storage')}</Txt><Txt>{t('plans.storage_of', { used: billing.storage.used ? formatBytes(billing.storage.used, locale) : n(0), limit: formatBytes(billing.storage.limit, locale) })}</Txt>
          <Meter label={t('plans.storage')} used={billing.storage.used} limit={billing.storage.limit} /></View>
      </Surface>

      {billing.offers.length ? (
        <View>{head(t('plans.offers'))}
          {billing.offers.map((o, i) => (
            <Item key={o.id} last={i === billing.offers.length - 1}>
              <View style={{ flex: 1 }}><Txt w={500}>{offerText(o, nameOf, t)}</Txt>{o.ends_at ? <Txt v="caption" c="muted">{t('plans.until', { time: formatMoment(o.ends_at, locale) })}</Txt> : null}</View>
              {o.kind === 'discount' ? null : <Btn variant="primary" title={t('plans.take')} busy={redeem.isPending} onPress={() => take({ offer_id: o.id })} />}
            </Item>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 14 }}>
        {head(t('plans.all'))}
        <Choice value={plan.id} onChange={setShown} options={billing.plans.map((p) => ({ value: p.id, label: nameOf(p.id) }))} />
        <Txt>{textIn(plan.description, locale)}</Txt>
        <View style={{ gap: 10 }}>
          {USAGE_KINDS.map((kind) => {
            const l = plan.limits.find((x) => x.kind === kind)!;
            return fact(t(`usage.${kind}`), t('plans.per_day', { n: n(l.daily) }), t('plans.per_month', { n: n(l.monthly) }));
          })}
          {fact(t('plans.storage'), formatBytes(plan.storage_mb * 1024 * 1024, locale))}
          {plan.rank > 0 ? <Txt>{t('plans.queue')}</Txt> : null}
        </View>
        <Txt v="caption" c="muted">{t(billing.payments && !billing.payments.test ? 'plans.web_only' : 'plans.closed')}</Txt>
        <Txt v="caption" c="muted">{`${t('plans.watermark')} ${t('plans.shared')}`}</Txt>
      </View>

      <View style={{ gap: 12 }}>
        {head(t('plans.have_code'))}
        <Input label={t('plans.code')} hint={t('plans.code_hint')} autoCapitalize="characters" autoCorrect={false} maxLength={60} value={code} onChangeText={setCode} />
        <Btn title={t('plans.redeem')} disabled={!code.trim()} busy={redeem.isPending} onPress={() => take({ code: code.trim() })} />
      </View>

      <View style={{ gap: 10 }}>
        {head(t('credits.prices'))}
        {USAGE_KINDS.map((k) => (billing.credits.prices[k] ? fact(t(`usage.${k}`), n(billing.credits.prices[k]!)) : null))}
        <Toggle label={t('credits.auto')} value={billing.credits.auto_use} disabled={auto.isPending} onChange={(v) => auto.mutate(v, { onError: toast.error })} />
      </View>

      <View>
        {head(t('credits.history'))}
        {credits.items.length ? credits.items.map((e, i) => (
          <Item key={e.id} last={i === credits.items.length - 1}>
            <View style={{ flex: 1 }}><Txt>{`${t(`credits.${e.reason}`)}${e.kind ? `: ${t(`usage.${e.kind}`)}` : ''}`}</Txt>{e.note ? <Txt v="caption" c="muted">{e.note}</Txt> : null}<Txt v="caption" c="muted">{formatMoment(e.created_at, locale)}</Txt></View>
            <Txt w={600}>{`\u2066${e.amount > 0 ? '+' : '−'}${n(Math.abs(e.amount))}\u2069`}</Txt>
          </Item>
        )) : <Txt c="muted">{t('credits.empty')}</Txt>}
        {credits.hasNextPage ? <Btn title={t('common.load_more')} busy={credits.isFetchingNextPage} onPress={() => void credits.fetchNextPage()} /> : null}
      </View>

      {payments.items.length ? (
        <View>{head(t('payments.title'))}
          {payments.items.map((p, i) => (
            <Item key={p.id} last={i === payments.items.length - 1}>
              <View style={{ flex: 1 }}><Txt>{p.plan_id ? nameOf(p.plan_id) : t('credits.balance', { n: n(p.credits!) })}</Txt><Txt v="caption" c="muted">{`${formatMoment(p.created_at, locale)}${p.invoice ? `, ${t('payments.invoice', { n: String(p.invoice).padStart(6, '0') })}` : ''}`}</Txt></View>
              <View style={{ alignItems: 'flex-end' }}><Txt w={600}>{formatPrice(p.amount, p.currency, locale)}</Txt><Txt v="caption" c="muted">{t(`payments.${p.status}`)}</Txt></View>
            </Item>
          ))}
        </View>
      ) : null}
      {ending ? <Confirm title={t('plans.end')} body={t('plans.end_confirm')} action={t('plans.end')} busy={end.isPending} onClose={() => setEnding(null)}
        onConfirm={() => end.mutate(ending, { onSuccess: () => { toast.ok(t('plans.ended')); setEnding(null); }, onError: toast.error })} /> : null}
    </>
  );
}
