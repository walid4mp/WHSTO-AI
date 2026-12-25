'use client';
import { formatMoment, formatNumber, type Usage, type UsageRow } from '@whsto/core';
import Link from 'next/link';
import { useUsage } from '@whsto/core/react';
import { Meter, PageHeader, QueryView } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

export default function UsagePage() {
  const { t, locale } = usePreferences();
  const usage = useUsage();
  const cell = (row: UsageRow, period: 'day' | 'month') => {
    const { used, limit } = row[period];
    return (
      <div>
        <span className="limit-when muted">{t(period === 'day' ? 'usage.today' : 'usage.month')}</span>
        <Meter label={`${t(`usage.${row.kind}`)}, ${t(period === 'day' ? 'usage.today' : 'usage.month')}`} used={used} limit={limit} />
        <span className="row" style={{ justifyContent: 'space-between' }}><span>{t('usage.of', { used, limit })}</span><span className="muted">{t('usage.left', { n: Math.max(0, limit - used) })}</span></span>
      </div>
    );
  };
  return (
    <div className="content">
      <PageHeader title={t('usage.title')} body={t('usage.body')}><Link className="button button-quiet" href="/plans">{t('nav.plans')}</Link></PageHeader>
      <QueryView query={usage} rows={5}>
        {(data) => (
          <section>
            <div className="limit limit-head" aria-hidden="true">
              <span /><span>{t('usage.today')}</span><span>{t('usage.month')}</span>
            </div>
            {data.rows.map((row) => <div key={row.kind} className="limit"><h3>{t(`usage.${row.kind}`)}</h3>{cell(row, 'day')}{cell(row, 'month')}</div>)}
            <h2 style={{ paddingBlock: '24px 8px', fontSize: 'var(--type-lead)' }}>{t('usage.totals')}</h2>
            <dl className="pairs">{(Object.keys(data.totals) as (keyof Usage['totals'])[]).map((k) => <div key={k}><dt>{t(`usage.${k}`)}</dt><dd>{formatNumber(data.totals[k], locale)}</dd></div>)}</dl>
            <p className="muted" style={{ paddingBlockStart: 16 }}>{t('usage.today')}: {t('usage.resets', { time: formatMoment(data.day_resets_at, locale) })}</p>
            <p className="muted">{t('usage.month')}: {t('usage.resets', { time: formatMoment(data.month_resets_at, locale) })}</p>
          </section>
        )}
      </QueryView>
    </div>
  );
}
