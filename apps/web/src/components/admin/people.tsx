'use client';
import { useDeferredValue, useState } from 'react';
import { usePersonBlock } from '@whsto/core/admin';
import { formatMoment, may, outranks, ROLES, type AdminUser, type AdminUserDetail, type Role } from '@whsto/core';
import { useAdminUser, useAdminUsers, useChangeUser, useProfile } from '@whsto/core/react';
import { Button, Confirm, Dialog, Empty, ErrorState, Field, QueryView, Skeleton, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';
import { Block } from './view';

export const nameOf = (u: AdminUser) => u.display_name || u.email;

export function People() {
  const { t, locale } = usePreferences();
  const [text, setText] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const users = useAdminUsers(useDeferredValue(text.trim()), role || null);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <div className="row">
        <input type="search" className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('admin.user_search')} aria-label={t('admin.user_search')} />
        <select className="input" aria-label={t('admin.role')} value={role} onChange={(e) => setRole(e.target.value as Role | '')}>
          <option value="">{t('admin.role_all')}</option>
          {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
        </select>
      </div>
      {users.error && !users.items.length ? <ErrorState error={users.error} retry={() => void users.refetch()} /> : users.isPending ? <Skeleton rows={6} /> : users.items.length ? (
        <ul className="list">
          {users.items.map((u) => (
            <li key={u.id}>
              <button type="button" className="row-button grow" onClick={() => setOpen(u.id)}>
                <span className="grow"><b><bdi>{nameOf(u)}</bdi></b><small className="muted"><bdi>{u.email}</bdi></small></span>
                {u.suspended_at ? <span className="tag tag-high">{t('admin.suspended')}</span> : !u.confirmed ? <span className="tag">{t('admin.unconfirmed')}</span> : null}
                {u.role !== 'user' ? <span className="tag tag-now">{t(`role.${u.role}`)}</span> : null}
                <time className="tag hide-small" dateTime={u.created_at}>{formatMoment(u.created_at, locale)}</time>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title={t('common.no_results')} />}
      {users.hasNextPage ? <Button busy={users.isFetchingNextPage} onClick={() => void users.fetchNextPage()}>{t('common.load_more')}</Button> : null}
      {open ? <Person id={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Person({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = usePreferences();
  const query = useAdminUser(id);
  return <Dialog wide title={query.data ? nameOf(query.data.user) : t('common.loading')} onClose={onClose}><QueryView query={query}>{(data) => <Details data={data} />}</QueryView></Dialog>;
}

function Details({ data }: { data: AdminUserDetail }) {
  const { user, limits } = data;
  const { t, locale } = usePreferences();
  const toast = useToast();
  const me = useProfile().data;
  const change = useChangeUser();
  const [role, setRole] = useState<Role | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const has = usePersonBlock({ t, locale, role: me?.role ?? 'user' }, data);
  if (!me) return null;
  const below = me.id !== user.id && outranks(me.role, user.role);
  const send = (vars: Parameters<typeof change.mutate>[0], close: () => void) => change.mutate(vars, { onSuccess: () => { toast.ok(t('common.saved')); close(); }, onError: toast.error });
  return (
    <>
      <p className="muted"><bdi>{user.email}</bdi><br />
        {t('admin.joined', { time: formatMoment(user.created_at, locale) })}<br />
        {user.last_sign_in_at ? t('admin.last_seen', { time: formatMoment(user.last_sign_in_at, locale) }) : t('admin.never')}
      </p>
      <p><code dir="ltr">{user.id}</code></p>
      {below && may(me.role, 'roles') ? (
        <Field label={t('admin.role')}>
          <select className="input" value={user.role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.filter((r) => r === user.role || outranks(me.role, r)).map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
          </select>
        </Field>
      ) : <p>{t('admin.role')}: {t(`role.${user.role}`)}</p>}
      <Block block={has} />
      <section>
        <h3>{t('usage.title')}</h3>
        {limits.map((l) => <LimitRow key={`${l.kind}${l.daily}${l.monthly}`} limit={l} edit={may(me.role, 'limits') ? (v) => send({ id: user.id, action: 'limits', kind: l.kind, ...v }, () => undefined) : null} />)}
      </section>
      {below && may(me.role, 'suspend') ? (
        user.suspended_at ? (
          <div className="row"><span className="grow tag-high">{t('admin.suspended')}{user.suspended_reason ? <>: <bdi>{user.suspended_reason}</bdi></> : null}</span>
            <Button busy={change.isPending} onClick={() => send({ id: user.id, action: 'suspension', suspended: false, reason: '' }, () => undefined)}>{t('admin.restore')}</Button></div>
        ) : <div><Button variant="danger" onClick={() => setReason('')}>{t('admin.suspend')}</Button></div>
      ) : null}
      {role ? <Confirm title={t('admin.role_confirm')} body={t('admin.role_change', { name: nameOf(user), role: t(`role.${role}`) })} action={t('admin.role_do')} busy={change.isPending}
        onClose={() => setRole(null)} onConfirm={() => send({ id: user.id, action: 'role', role }, () => setRole(null))} /> : null}
      {reason !== null ? (
        <Dialog title={t('admin.suspend')} onClose={() => setReason(null)}>
          <p className="muted">{t('admin.suspend_body')}</p>
          <Field label={t('admin.reason')}><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <footer className="dialog-actions"><Button onClick={() => setReason(null)}>{t('common.cancel')}</Button>
            <Button variant="danger" busy={change.isPending} onClick={() => send({ id: user.id, action: 'suspension', suspended: true, reason }, () => setReason(null))}>{t('admin.suspend')}</Button></footer>
        </Dialog>
      ) : null}
    </>
  );
}

const whole = (text: string) => (/^\d{1,8}$/.test(text) ? Number(text) : null);
/** Two numbers for one kind of use. Used for one person and for everybody. */
export function LimitRow({ limit, edit }: {
  limit: Pick<AdminUserDetail['limits'][number], 'kind' | 'daily' | 'monthly'> & Partial<AdminUserDetail['limits'][number]>;
  edit: ((v: { daily: number | null; monthly: number | null }) => void) | null;
}) {
  const { t } = usePreferences();
  const [daily, setDaily] = useState(String(limit.daily));
  const [monthly, setMonthly] = useState(String(limit.monthly));
  const name = t(`usage.${limit.kind}`);
  const changed = daily !== String(limit.daily) || monthly !== String(limit.monthly);
  const values = { daily: whole(daily), monthly: whole(monthly) };
  return (
    <form className="limit limit-edit" onSubmit={(e) => { e.preventDefault(); if (values.daily !== null && values.monthly !== null) edit?.(values); }}>
      <h3>{name}{limit.source === 'own' ? <small className="tag tag-now">{t('admin.own_limit')}</small> : null}</h3>
      {([['admin.daily', daily, setDaily, limit.used_today], ['admin.monthly', monthly, setMonthly, limit.used_month]] as const).map(([label, value, set, used]) => (
        <label key={label}><span className="muted">{t(label)}{used === undefined ? '' : ` (${used})`}</span>
          <input className="input" inputMode="numeric" aria-label={`${name}, ${t(label)}`} value={value} readOnly={!edit} onChange={(e) => set(e.target.value)} aria-invalid={whole(value) === null || undefined} /></label>
      ))}
      <span className="row">
        {edit && changed ? <Button type="submit" variant="primary" disabled={values.daily === null || values.monthly === null}>{t('common.save')}</Button> : null}
        {edit && limit.source === 'own' && !changed ? <Button variant="plain" onClick={() => edit({ daily: null, monthly: null })}>{t('admin.reset_limit')}</Button> : null}
      </span>
    </form>
  );
}
