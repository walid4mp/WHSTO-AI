'use client';
import { Check, Minus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import {
  ApiError, errorKey, formatBytes, formatDate, formatMoment, formatNumber, formatPrice, offerText, textIn, USAGE_KINDS, type Billing, type Plan, type Purchase,
} from '@whsto/core';
import { useBilling, useCheckout, useCreditHistory, useCreditSwitch, useEndPlan, usePaymentCheck, usePayments, useQuote, useRedeem } from '@whsto/core/react';
import { Button, Confirm, Dialog, Empty, ErrorState, Field, Meter, PageHeader, QueryView, Segmented, Skeleton, Switch, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

const PROVIDERS: Record<string, string> = { chargily: 'Chargily Pay' };

export default function PlansPage() {
  const { t } = usePreferences();
  const returned = useSearchParams().get('payment');
  return (
    <div className="content content-wide plans">
      <PageHeader title={t('plans.title')} body={t('plans.body')} />
      {returned ? <Returned id={returned} /> : null}
      <QueryView query={useBilling()} rows={8}>{(billing) => <Center billing={billing} />}</QueryView>
    </div>
  );
}

/** After the payment page. Only the server knows how it went, so this waits for its answer. */
function Returned({ id }: { id: string }) {
  const { t } = usePreferences();
  const router = useRouter();
  const { data, error } = usePaymentCheck(id);
  if (error) return <ErrorState error={error} />;
  const text = !data ? 'payments.checking' : data.status === 'paid' ? 'payments.done' : data.status === 'pending' ? 'payments.still' : data.status === 'review' ? 'payments.review' : 'payments.not_done';
  return (
    <div className="surface row" role="status" data-tone={data?.status === 'paid' ? 'ok' : undefined}>
      {!data || data.status === 'pending' ? <span className="spinner" aria-hidden="true" /> : null}
      <p className="grow">{t(text)}</p>
      {data && data.status !== 'pending' ? <Button variant="plain" onClick={() => router.replace('/plans', { scroll: false })}>{t('common.close')}</Button> : null}
    </div>
  );
}

function Center({ billing }: { billing: Billing }) {
  const { t, locale } = usePreferences();
  const [ending, setEnding] = useState<string | null>(null);
  const [buying, setBuying] = useState<Purchase | null>(null);
  const toast = useToast();
  const end = useEndPlan();
  const redeem = useRedeem();
  const auto = useCreditSwitch();
  const [code, setCode] = useState('');
  const n = (x: number) => formatNumber(x, locale);
  const nameOf = (id: string) => textIn(billing.plans.find((p) => p.id === id)?.name ?? { en: id }, locale);
  const take = (what: { code: string } | { offer_id: string }) => redeem.mutate(what, {
    onSuccess: (r) => { toast.ok(r.kind === 'plan' ? t('plans.got_plan', { name: nameOf(r.plan_id!), days: r.days! }) : t('plans.got_credits', { n: n(r.credits!) })); setCode(''); },
    onError: toast.error,
  });
  const now = billing.subscriptions.filter((s) => new Date(s.starts_at) <= new Date());
  const later = billing.subscriptions.filter((s) => new Date(s.starts_at) > new Date());
  return (
    <>
      <section className="plan-now">
        <div>
          <p className="muted">{t('plans.yours')}</p>
          <h2><bdi>{nameOf(billing.plan_id)}</bdi></h2>
          {now.map((s) => (
            <p key={s.id} className="row">
              <span>{now.length > 1 ? `${nameOf(s.plan_id)}: ` : ''}{s.ends_at ? t('plans.until', { time: formatDate(s.ends_at, locale) }) : t('plans.no_end')}</span>
              <Button variant="plain" onClick={() => setEnding(s.id)} aria-label={`${t('plans.end')}: ${nameOf(s.plan_id)}`}>{t('plans.end')}</Button>
            </p>
          ))}
          {later.map((s) => <p key={s.id} className="muted">{nameOf(s.plan_id)}: {t('plans.from', { time: formatDate(s.starts_at, locale) })}{s.ends_at ? `, ${t('plans.until', { time: formatDate(s.ends_at, locale) }).toLocaleLowerCase(locale)}` : ''}</p>)}
        </div>
        <div>
          <p className="muted">{t('credits.title')}</p>
          <h2>{t('credits.balance', { n: n(billing.credits.balance) })}</h2>
          <p className="muted">{t('credits.body')}</p>
        </div>
        <div>
          <p className="muted">{t('plans.storage')}</p>
          <h2>{t('plans.storage_of', { used: billing.storage.used ? formatBytes(billing.storage.used, locale) : n(0), limit: formatBytes(billing.storage.limit, locale) })}</h2>
          <Meter label={t('plans.storage')} used={billing.storage.used} limit={billing.storage.limit} />
        </div>
      </section>

      {billing.offers.length ? (
        <section>
          <h2>{t('plans.offers')}</h2>
          <ul className="list">
            {billing.offers.map((o) => (
              <li key={o.id}>
                <span className="grow"><b>{offerText(o, nameOf, t)}</b>{o.ends_at ? <small className="muted"> {t('plans.until', { time: formatMoment(o.ends_at, locale) })}</small> : null}</span>
                {o.kind === 'discount' ? <span className="tag">{t('plans.at_checkout')}</span> : <Button variant="primary" busy={redeem.isPending} onClick={() => take({ offer_id: o.id })}>{t('plans.take')}</Button>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Compare billing={billing} nameOf={nameOf} onBuy={(plan_id) => setBuying({ plan_id })} />

      <section className="halves">
        <form className="form" onSubmit={(e) => { e.preventDefault(); take({ code }); }}>
          <h2>{t('plans.have_code')}</h2>
          <Field label={t('plans.code')} hint={t('plans.code_hint')}><input className="input" dir="ltr" autoComplete="off" autoCapitalize="characters" maxLength={60} required value={code} onChange={(e) => setCode(e.target.value)} /></Field>
          <div><Button type="submit" variant={code.trim() ? 'primary' : 'quiet'} disabled={!code.trim()} busy={redeem.isPending}>{t('plans.redeem')}</Button></div>
        </form>
        <div className="form">
          <h2>{t('credits.prices')}</h2>
          <dl className="pairs">{USAGE_KINDS.map((k) => (billing.credits.prices[k] ? <div key={k}><dt>{t(`usage.${k}`)}</dt><dd>{n(billing.credits.prices[k]!)}</dd></div> : null))}</dl>
          <Switch label={t('credits.auto')} checked={billing.credits.auto_use} disabled={auto.isPending} onChange={(v) => auto.mutate(v, { onError: toast.error })} />
        </div>
      </section>

      {billing.payments && billing.packs.length ? (
        <section>
          <h2>{t('credits.packs')}</h2>
          <ul className="list">
            {billing.packs.map((p) => (
              <li key={p.id}><b className="grow">{t('credits.balance', { n: n(p.credits) })}</b><span>{formatPrice(p.price, billing.currency, locale)}</span>
                <Button aria-label={t('plans.buy', { name: t('credits.balance', { n: n(p.credits) }) })} onClick={() => setBuying({ pack_id: p.id })}>{t('plans.checkout')}</Button></li>
            ))}
          </ul>
        </section>
      ) : null}

      <History nameOf={nameOf} />
      {ending ? <Confirm title={t('plans.end')} body={t('plans.end_confirm')} action={t('plans.end')} busy={end.isPending} onClose={() => setEnding(null)}
        onConfirm={() => end.mutate(ending, { onSuccess: () => { toast.ok(t('plans.ended')); setEnding(null); }, onError: toast.error })} /> : null}
      {buying ? <Checkout purchase={buying} billing={billing} nameOf={nameOf} onClose={() => setBuying(null)} /> : null}
    </>
  );
}

function Compare({ billing, nameOf, onBuy }: { billing: Billing; nameOf: (id: string) => string; onBuy: (plan: string) => void }) {
  const { t, locale } = usePreferences();
  const { plans } = billing;
  // Narrow screens show one plan at a time.
  const [shown, setShown] = useState(plans.find((p) => p.id !== 'free' && p.id !== billing.plan_id)?.id ?? billing.plan_id);
  const n = (x: number) => formatNumber(x, locale);
  const cell = (p: Plan) => ({ 'data-shown': p.id === shown || undefined, 'data-mine': p.id === billing.plan_id || undefined });
  const mine = billing.subscriptions.find((s) => s.plan_id === billing.plan_id);
  return (
    <section>
      <h2>{t('plans.all')}</h2>
      <div className="narrow-only"><Segmented label={t('plans.all')} value={shown} onChange={setShown} options={plans.map((p) => ({ value: p.id, label: nameOf(p.id) }))} /></div>
      <table className="compare">
        <caption className="sr-only">{t('plans.compare')}</caption>
        <thead>
          <tr>
            <td />
            {plans.map((p) => (
              <th key={p.id} scope="col" {...cell(p)}>
                <span className="compare-name"><bdi>{nameOf(p.id)}</bdi>{p.id === billing.plan_id ? <span className="tag tag-now">{t('plans.current')}</span> : null}</span>
                <small>{textIn(p.description, locale)}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {USAGE_KINDS.map((kind) => (
            <tr key={kind}>
              <th scope="row">{t(`usage.${kind}`)}</th>
              {plans.map((p) => {
                const l = p.limits.find((x) => x.kind === kind)!;
                return <td key={p.id} {...cell(p)}>{t('plans.per_day', { n: n(l.daily) })}<small>{t('plans.per_month', { n: n(l.monthly) })}</small></td>;
              })}
            </tr>
          ))}
          <tr><th scope="row">{t('plans.storage')}</th>{plans.map((p) => <td key={p.id} {...cell(p)}>{formatBytes(p.storage_mb * 1024 * 1024, locale)}</td>)}</tr>
          <tr><th scope="row">{t('plans.queue')}</th>{plans.map((p) => <td key={p.id} {...cell(p)}>{p.rank > 0 ? <Check size={18} aria-label={t('common.yes')} /> : <Minus size={18} className="muted" aria-label={t('common.no')} />}</td>)}</tr>
        </tbody>
        {billing.payments ? (
          <tfoot><tr><td />{plans.map((p) => (
            <td key={p.id} {...cell(p)}>
              {p.id === 'free' ? null : p.price ? <><p>{t('plans.price', { price: formatPrice(p.price, billing.currency, locale), days: p.days })}</p>
                {p.id === billing.plan_id && !mine?.ends_at ? null : <Button variant="primary" onClick={() => onBuy(p.id)}>{p.id === billing.plan_id ? t('plans.buy_more', { days: p.days }) : t('plans.buy', { name: nameOf(p.id) })}</Button>}</>
                : <span className="muted">{t('plans.not_sold')}</span>}
            </td>
          ))}</tr></tfoot>
        ) : null}
      </table>
      <p className="muted">{billing.payments ? (billing.payments.test ? t('plans.test') : t('plans.no_renewal')) : t('plans.closed')}</p>
      <p className="muted">{t('plans.watermark')} {t('plans.shared')}</p>
    </section>
  );
}

function Checkout({ purchase, billing, nameOf, onClose }: { purchase: Purchase; billing: Billing; nameOf: (id: string) => string; onClose: () => void }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [code, setCode] = useState('');
  const wanted = useDeferredValue(code);
  const quote = useQuote({ ...purchase, code: wanted });
  const pay = useCheckout();
  const { data } = quote;
  const price = (x: number) => formatPrice(x, billing.currency, locale);
  const plan = billing.plans.find((p) => p.id === purchase.plan_id);
  const current = billing.plans.find((p) => p.id === billing.plan_id);
  const wrong = code && quote.error ? t(quote.error instanceof ApiError ? errorKey(quote.error) : 'plans.code_wrong') : null;
  const provider = PROVIDERS[billing.payments!.provider] ?? billing.payments!.provider;
  return (
    <Dialog title={plan ? nameOf(plan.id) : t('credits.title')} onClose={onClose}>
      {data ? (
        <>
          <p className="price"><b>{price(data.amount)}</b>{data.percent ? <><s>{price(data.list_price)}</s><span className="tag tag-ok">{t('plans.discount', { percent: data.percent })}</span></> : null}</p>
          <p>{plan ? t('plans.price', { price: price(data.amount), days: data.days! }) : t('credits.balance', { n: formatNumber(data.credits!, locale) })}</p>
        </>
      ) : quote.error && !code ? <ErrorState error={quote.error} /> : <Skeleton rows={2} />}
      {plan && current && current.rank > 0 && current.id !== plan.id ? <p className="muted">{t('plans.beside', { name: nameOf(current.id) })}</p> : null}
      <form className="row end" onSubmit={(e) => { e.preventDefault(); setCode(typed.trim()); }}>
        <Field label={t('plans.code_optional')} error={wrong}><input className="input" dir="ltr" autoComplete="off" maxLength={60} value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
        <Button type="submit" busy={quote.isFetching}>{t('plans.apply')}</Button>
      </form>
      <p className="muted">{t('plans.pay_where', { provider })} {plan ? t('plans.no_renewal') : ''}</p>
      <footer className="dialog-actions">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" busy={pay.isPending} disabled={!data || !!quote.error || quote.isFetching} onClick={() => pay.mutate({ ...purchase, code }, { onSuccess: ({ url }) => location.assign(url), onError: toast.error })}>
          {t('plans.pay', { price: data ? price(data.amount) : '' })}
        </Button>
      </footer>
    </Dialog>
  );
}

function History({ nameOf }: { nameOf: (id: string) => string }) {
  const { t, locale } = usePreferences();
  const credits = useCreditHistory();
  const payments = usePayments();
  const signed = (x: number) => `\u2066${x > 0 ? '+' : '−'}${formatNumber(Math.abs(x), locale)}\u2069`;
  const what = (p: (typeof payments.items)[number]) => (p.plan_id ? nameOf(p.plan_id) : t('credits.balance', { n: formatNumber(p.credits!, locale) }));
  return (
    <section className="halves">
      <div>
        <h2>{t('credits.history')}</h2>
        {credits.error && !credits.items.length ? <ErrorState error={credits.error} retry={() => void credits.refetch()} /> : credits.isPending ? <Skeleton rows={3} /> : credits.items.length ? (
          <ul className="list">
            {credits.items.map((e) => (
              <li key={e.id}><span className="grow">{t(`credits.${e.reason}`)}{e.kind ? `: ${t(`usage.${e.kind}`)}` : ''}{e.note ? <small className="muted"> <bdi>{e.note}</bdi></small> : null}<br /><time className="tag" dateTime={e.created_at}>{formatMoment(e.created_at, locale)}</time></span><b>{signed(e.amount)}</b></li>
            ))}
          </ul>
        ) : <Empty title={t('credits.empty')} />}
        {credits.hasNextPage ? <Button busy={credits.isFetchingNextPage} onClick={() => void credits.fetchNextPage()}>{t('common.load_more')}</Button> : null}
      </div>
      {payments.items.length ? (
        <div>
          <h2>{t('payments.title')}</h2>
          <ul className="list">
            {payments.items.map((p) => (
              <li key={p.id}><span className="grow">{what(p)}{p.invoice ? <small className="muted"> {t('payments.invoice', { n: String(p.invoice).padStart(6, '0') })}</small> : null}<br /><time className="tag" dateTime={p.created_at}>{formatMoment(p.created_at, locale)}</time></span>
                {p.live ? null : <span className="tag">{t('payments.test')}</span>}<span className={p.status === 'paid' ? 'tag tag-ok' : 'tag'}>{t(`payments.${p.status}`)}</span><b>{formatPrice(p.amount, p.currency, locale)}</b></li>
            ))}
          </ul>
          {payments.hasNextPage ? <Button busy={payments.isFetchingNextPage} onClick={() => void payments.fetchNextPage()}>{t('common.load_more')}</Button> : null}
        </div>
      ) : null}
    </section>
  );
}
