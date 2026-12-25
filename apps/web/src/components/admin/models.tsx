'use client';
import { useDeferredValue, useState } from 'react';
import { formatNumber, formatUsd, may, STRENGTHS, type AdminModel, type AdminProvider } from '@whsto/core';
import { useAdminModels, useChangeModel, useChangeProvider, useDiscoverModels, useProfile, useTestModel } from '@whsto/core/react';
import { Button, Dialog, Empty, Field, QueryView, Segmented, Switch, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

const SHOWN = 60;
type Filter = 'on' | 'waiting' | 'off';
const group = (m: AdminModel): Filter => (m.enabled ? 'on' : m.approved_at ? 'off' : 'waiting');

export function Models() {
  const { t } = usePreferences();
  const query = useAdminModels();
  const [filter, setFilter] = useState<Filter>('on');
  const [text, setText] = useState('');
  const search = useDeferredValue(text.trim().toLowerCase());
  const [open, setOpen] = useState<number | null>(null);
  return (
    <QueryView query={query} rows={8}>
      {({ providers, models }) => {
        const found = models.filter((m) => group(m) === filter && `${m.model} ${m.display_name ?? ''} ${m.provider_id}`.toLowerCase().includes(search));
        const chosen = models.find((m) => m.id === open);
        return (
          <>
            <ul className="list">{providers.map((p) => <Provider key={p.id} provider={p} />)}</ul>
            <div className="row">
              <Segmented label={t('admin.models')} value={filter} onChange={setFilter} options={[{ value: 'on', label: t('admin.filter_on') }, { value: 'waiting', label: t('admin.filter_waiting') }, { value: 'off', label: t('admin.filter_off') }]} />
              <input type="search" className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('admin.model_search')} aria-label={t('admin.model_search')} />
            </div>
            {found.length ? (
              <ul className="list">
                {found.slice(0, SHOWN).map((m) => (
                  <li key={m.id}>
                    <button type="button" className="row-button grow" onClick={() => setOpen(m.id)}>
                      <span className="grow"><b><bdi>{m.display_name || m.model}</bdi></b><small className="muted"><bdi>{m.provider_id}, {m.capability}{m.capability === 'text' ? `, ${m.tier}` : ''}</bdi></small></span>
                      {!m.ready ? <span className="tag">{t('admin.no_key')}</span> : m.resting ? <span className="tag tag-high">{t('admin.resting')}</span> : null}
                      <span className={m.billing === 'free' ? 'tag tag-ok' : 'tag tag-now'}>{t(m.billing === 'free' ? 'admin.free' : 'admin.paid')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <Empty title={t('common.no_results')} />}
            {chosen ? <Dialog wide title={chosen.display_name || chosen.model} onClose={() => setOpen(null)}><Model key={chosen.id} model={chosen} provider={providers.find((p) => p.id === chosen.provider_id)!} /></Dialog> : null}
          </>
        );
      }}
    </QueryView>
  );
}

function Provider({ provider: p }: { provider: AdminProvider }) {
  const { t } = usePreferences();
  const toast = useToast();
  const role = useProfile().data?.role;
  const change = useChangeProvider();
  const discover = useDiscoverModels();
  return (
    <li className="wrap">
      <div className="grow"><h3><bdi>{p.display_name}</bdi></h3><p className={p.connected ? 'tag tag-ok' : 'tag'}>{t(p.connected ? 'admin.connected' : 'admin.no_key')}</p></div>
      {p.can_list ? <Button busy={discover.isPending} onClick={() => discover.mutate(p.id, { onSuccess: (r) => toast.ok(t('admin.discovered', { n: r.added })), onError: toast.error })}>{t('admin.discover')}</Button> : null}
      {may(role, 'settings') ? <Switch label={t('admin.enabled')} checked={p.enabled} disabled={change.isPending} onChange={(enabled) => change.mutate({ id: p.id, enabled }, { onError: toast.error })} /> : null}
    </li>
  );
}

function Model({ model: m, provider }: { model: AdminModel; provider: AdminProvider }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const role = useProfile().data?.role;
  const change = useChangeModel();
  const test = useTestModel();
  const text = (key: 'licence' | 'free_quota' | 'notes') => m[key] ?? '';
  const [form, setForm] = useState({ priority: String(m.priority), quality: String(m.quality ?? ''), licence: text('licence'), free_quota: text('free_quota'), notes: text('notes'), strengths: m.strengths,
    input_usd_per_mtok: String(m.input_usd_per_mtok), output_usd_per_mtok: String(m.output_usd_per_mtok), unit_usd: String(m.unit_usd) });
  const save = (body: Omit<Parameters<typeof change.mutate>[0], 'id'>) => change.mutate({ id: m.id, ...body }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error });
  const boss = may(role, 'approve');
  return (
    <>
      <p className="muted"><bdi>{m.provider_id}/{m.model}</bdi><br />
        {m.capability === 'text' ? <>{t('admin.price', { input: formatUsd(m.input_usd_per_mtok, locale), output: formatUsd(m.output_usd_per_mtok, locale) })}<br /></> : null}
        {m.context_tokens ? <>{t('admin.context', { n: formatNumber(m.context_tokens, locale) })}<br /></> : null}
        {provider.terms_url ? <a href={provider.terms_url} target="_blank" rel="noreferrer">{t('admin.terms')}</a> : null}
      </p>
      {m.approved_at ? (
        <Switch label={t('admin.enabled')} checked={m.enabled} disabled={change.isPending || (!m.enabled && m.billing === 'paid' && !boss)} onChange={(enabled) => save({ enabled })} />
      ) : (
        <div><p>{t('admin.approve_body')}</p>{boss ? <Button variant="primary" busy={change.isPending} onClick={() => save({ approved: true })}>{t('admin.approve')}</Button> : null}</div>
      )}
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        save({ priority: Number(form.priority), quality: form.quality ? Number(form.quality) : null, licence: form.licence || null, free_quota: form.free_quota || null, notes: form.notes || null, strengths: form.strengths,
          input_usd_per_mtok: Number(form.input_usd_per_mtok), output_usd_per_mtok: Number(form.output_usd_per_mtok), unit_usd: Number(form.unit_usd) });
      }}>
        <div className="row two">
          <Field label={t('admin.priority')}><input className="input" type="number" min={0} max={1000} required value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} /></Field>
          <Field label={t('admin.quality')}><input className="input" type="number" min={1} max={5} value={form.quality} onChange={(e) => setForm({ ...form, quality: e.target.value })} /></Field>
        </div>
        {m.billing === 'paid' ? (
          <div><div className="row two">
            {([['input_usd_per_mtok', 'admin.input_price'], ['output_usd_per_mtok', 'admin.output_price'], ['unit_usd', 'admin.unit_price']] as const).map(([k, label]) => (
              <Field key={k} label={t(label)}><input className="input" type="number" min={0} step="any" required value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></Field>
            ))}
          </div><p className="field-hint">{t('admin.price_hint')}</p></div>
        ) : null}
        {m.capability === 'text' ? (
          <fieldset className="checks"><legend>{t('admin.strengths')}</legend>
            {STRENGTHS.map((s) => <label key={s}><input type="checkbox" checked={form.strengths.includes(s)} onChange={(e) => setForm({ ...form, strengths: e.target.checked ? [...form.strengths, s] : form.strengths.filter((x) => x !== s) })} /> {t(s === 'voice' ? 'admin.strength_voice' : `mode.${s}`)}</label>)}
          </fieldset>
        ) : null}
        <Field label={t('admin.licence')}><input className="input" maxLength={200} value={form.licence} onChange={(e) => setForm({ ...form, licence: e.target.value })} /></Field>
        <Field label={t('admin.free_quota')}><input className="input" maxLength={200} value={form.free_quota} onChange={(e) => setForm({ ...form, free_quota: e.target.value })} /></Field>
        <Field label={t('admin.notes')}><textarea className="input" rows={3} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <footer className="dialog-actions">
          {m.approved_at && boss ? <Button variant="plain" onClick={() => save({ approved: false })}>{t('admin.withdraw')}</Button> : null}
          {m.capability === 'text' && provider.connected && (m.billing === 'free' || boss) ? (
            <Button busy={test.isPending} onClick={() => test.mutate(m.id, {
              onSuccess: (r) => (r.ok ? toast.ok(t('admin.test_ok', { time: (r.latency_ms / 1000).toFixed(1) })) : toast.notice(t('admin.test_failed', { error: r.error ?? '' }))), onError: toast.error,
            })}>{t('admin.test')}</Button>
          ) : null}
          <Button type="submit" variant="primary" busy={change.isPending}>{t('common.save')}</Button>
        </footer>
      </form>
    </>
  );
}
