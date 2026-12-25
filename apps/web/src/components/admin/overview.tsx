'use client';
import { formatDate, formatNumber, formatUsd } from '@whsto/core';
import { useAdminOverview } from '@whsto/core/react';
import { QueryView } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

export function Overview() {
  const { t, locale } = usePreferences();
  const n = (value: number) => formatNumber(value, locale);
  return (
    <QueryView query={useAdminOverview()} rows={6}>
      {(o) => {
        const top = Math.max(1, ...o.days.map((d) => d.messages));
        return (
          <>
            <dl className="stats">
              <div><dt>{t('admin.stat.messages')}</dt><dd>{n(o.messages_today)}</dd></div>
              <div><dt>{t('admin.stat.cost')}</dt><dd>{formatUsd(o.cost_today_usd, locale)} <small>{t('admin.stat.of_budget', { budget: formatUsd(o.budget_usd, locale) })}</small></dd></div>
              <div><dt>{t('admin.stat.active')}</dt><dd>{n(o.active_users_7d)}</dd></div>
              <div><dt>{t('admin.stat.new')}</dt><dd>{n(o.new_users_7d)}</dd></div>
              <div><dt>{t('admin.stat.users')}</dt><dd>{n(o.users)}</dd></div>
              <div><dt>{t('admin.stat.suspended')}</dt><dd>{n(o.suspended)}</dd></div>
            </dl>
            <section>
              <h2>{t('admin.days')}</h2>
              <ol className="bars">
                {o.days.map((d) => {
                  const day = formatDate(`${d.day}T12:00:00Z`, locale);
                  return (
                    <li key={d.day} title={`${day}: ${n(d.messages)}, ${formatUsd(d.cost_usd, locale)}`}>
                      <span>{d.messages ? n(d.messages) : ''}</span>
                      <i style={{ blockSize: `${(d.messages / top) * 100}%` }} />
                      <span className="sr-only">{`${day}: ${n(d.messages)}`}</span>
                      <time aria-hidden="true" dateTime={d.day}>{Number(d.day.slice(8))}</time>
                    </li>
                  );
                })}
              </ol>
            </section>
            <section>
              <h2>{t('admin.models_week')}</h2>
              {o.models.length ? (
                <ul className="list">
                  {o.models.map((m) => (
                    <li key={`${m.provider}/${m.model}`}>
                      <div className="grow"><h3><bdi>{m.model}</bdi></h3><p className="muted"><bdi>{m.provider}</bdi></p></div>
                      <div className="row facts">
                        <span>{t('admin.calls', { n: n(m.calls) })}</span>
                        {m.errors ? <span className="tag-high">{t('admin.failed', { n: n(m.errors) })}</span> : null}
                        <span>{(m.median_ms / 1000).toFixed(1)} s</span>
                        <span>{formatUsd(m.cost_usd, locale)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">{t('admin.models_none')}</p>}
            </section>
          </>
        );
      }}
    </QueryView>
  );
}
