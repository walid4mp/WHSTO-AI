'use client';
import { useState } from 'react';
import { formatMoment, may, type AuditEntry, type MessageKey } from '@whsto/core';
import { useAdminSettings, useAudit, useChangeLimit, useChangeSetting, useProfile } from '@whsto/core/react';
import { Button, Empty, ErrorState, Field, QueryView, Skeleton, Switch, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';
import { LimitRow } from './people';

export function Limits() {
  const { t } = usePreferences();
  const toast = useToast();
  const boss = may(useProfile().data?.role, 'settings');
  const setting = useChangeSetting();
  const limit = useChangeLimit();
  const after = { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error };
  return (
    <QueryView query={useAdminSettings()}>
      {(s) => (
        <>
          {boss ? (
            <section className="form">
              <Budget key={s.daily_budget_usd} value={s.daily_budget_usd} busy={setting.isPending} onSave={(value) => setting.mutate({ key: 'daily_budget_usd', value }, after)} />
              <div><Switch label={t('admin.paid_models')} checked={s.paid_models} disabled={setting.isPending} onChange={(value) => setting.mutate({ key: 'paid_models', value }, after)} />
                <p className="field-hint">{t('admin.paid_models_hint')}</p></div>
            </section>
          ) : null}
          <section>
            <h2>{t('admin.limits_title')}</h2>
            {s.limits.map((l) => <LimitRow key={`${l.kind}${l.daily}${l.monthly}`} limit={l} edit={({ daily, monthly }) => { if (daily !== null && monthly !== null) limit.mutate({ kind: l.kind, daily, monthly }, after); }} />)}
          </section>
        </>
      )}
    </QueryView>
  );
}
function Budget({ value, busy, onSave }: { value: number; busy: boolean; onSave: (value: number) => void }) {
  const { t } = usePreferences();
  const [text, setText] = useState(String(value));
  return (
    <form className="row end" onSubmit={(e) => { e.preventDefault(); onSave(Number(text)); }}>
      <Field label={t('admin.budget')} hint={t('admin.budget_hint')}><input className="input" type="number" min={0} max={100_000} step="any" required value={text} onChange={(e) => setText(e.target.value)} /></Field>
      {text !== String(value) ? <Button type="submit" variant="primary" busy={busy}>{t('common.save')}</Button> : null}
    </form>
  );
}

/** What changed, as short technical facts: field names and values are the same in every language. */
const facts = (e: AuditEntry) => Object.entries(e.detail).filter(([k, v]) => k !== 'before' && v !== null && v !== '')
  .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(', ');

export function Trail() {
  const { t, locale } = usePreferences();
  const trail = useAudit();
  if (trail.error && !trail.items.length) return <ErrorState error={trail.error} retry={() => void trail.refetch()} />;
  if (trail.isPending) return <Skeleton rows={8} />;
  if (!trail.items.length) return <Empty title={t('admin.audit_empty')} />;
  return (
    <>
      <ul className="list">
        {trail.items.map((e) => (
          <li key={e.id}>
            <div className="grow">
              <h3>{t(`audit.${e.action}` as MessageKey)}</h3>
              <p className="facts-line"><bdi>{e.target_id}</bdi></p>
              <p className="facts-line muted"><bdi>{facts(e)}</bdi></p>
              <p className="tag"><bdi>{e.actor ?? (e.actor_id ? e.actor_id.slice(0, 8) : t('admin.audit_operator'))}</bdi> <time dateTime={e.created_at}>{formatMoment(e.created_at, locale)}</time></p>
            </div>
          </li>
        ))}
      </ul>
      {trail.hasNextPage ? <Button busy={trail.isFetchingNextPage} onClick={() => void trail.fetchNextPage()}>{t('common.load_more')}</Button> : null}
    </>
  );
}
