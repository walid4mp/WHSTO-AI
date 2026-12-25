import { useDeferredValue, useState } from 'react';
import { Linking, View } from 'react-native';
import {
  formatDate, formatMoment, formatNumber, formatUsd, may, outranks, ROLES, STRENGTHS,
  type AdminModel, type AdminProvider, type AdminUserDetail, type AuditEntry, type MessageKey, type Role,
} from '@whsto/core';
import {
  useAdminModels, useAdminOverview, useAdminSettings, useAdminUser, useAdminUsers, useAudit, useChangeLimit, useChangeModel, useChangeProvider,
  useChangeSetting, useChangeUser, useDiscoverModels, useProfile, useTestModel,
} from '@whsto/core/react';
import { useUi } from '@/lib/preferences';
import { usePersonBlock } from '@whsto/core/admin';
import { Block } from './admin-view';
import { Btn, Choice, Confirm, Empty, ErrorState, Forward, Input, Item, LinkText, QueryView, Row, Sheet, Skeleton, Toggle, Txt, useToast } from './ui';

export function Overview() {
  const { p, t, locale, join } = useUi();
  const n = (value: number) => formatNumber(value, locale);
  return (
    <QueryView query={useAdminOverview()} rows={6}>
      {(o) => {
        const top = Math.max(1, ...o.days.map((d) => d.messages));
        const stats: [MessageKey, string][] = [
          ['admin.stat.messages', n(o.messages_today)], ['admin.stat.cost', `${formatUsd(o.cost_today_usd, locale)} ${t('admin.stat.of_budget', { budget: formatUsd(o.budget_usd, locale) })}`],
          ['admin.stat.active', n(o.active_users_7d)], ['admin.stat.new', n(o.new_users_7d)], ['admin.stat.users', n(o.users)], ['admin.stat.suspended', n(o.suspended)],
        ];
        return (
          <>
            <View>{stats.map(([label, value], i) => <Item key={label} last={i === stats.length - 1}><Txt style={{ flex: 1 }}>{t(label)}</Txt><Txt w={600}>{value}</Txt></Item>)}</View>
            <View style={{ gap: 10 }}>
              <Txt v="lead" w={600}>{t('admin.days')}</Txt>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 130 }}>
                {o.days.map((d) => (
                  <View key={d.day} accessible accessibilityLabel={join(formatDate(`${d.day}T12:00:00Z`, locale), n(d.messages))} style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ width: '100%', height: Math.max(2, (d.messages / top) * 100), backgroundColor: p.violet, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
                    <Txt v="caption" c="muted">{String(Number(d.day.slice(8)))}</Txt>
                  </View>
                ))}
              </View>
            </View>
            <View>
              <Txt v="lead" w={600}>{t('admin.models_week')}</Txt>
              {o.models.length ? o.models.map((m, i) => (
                <Item key={`${m.provider}/${m.model}`} last={i === o.models.length - 1}>
                  <View style={{ flex: 1 }}><Txt w={500}>{m.model}</Txt>
                    <Txt v="caption" c="muted">{join(t('admin.calls', { n: n(m.calls) }), ...(m.errors ? [t('admin.failed', { n: n(m.errors) })] : []), `${(m.median_ms / 1000).toFixed(1)} s`, formatUsd(m.cost_usd, locale))}</Txt></View>
                </Item>
              )) : <Txt c="muted">{t('admin.models_none')}</Txt>}
            </View>
          </>
        );
      }}
    </QueryView>
  );
}

export function People() {
  const { t, join } = useUi();
  const [text, setText] = useState('');
  const users = useAdminUsers(useDeferredValue(text.trim()), null);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <Input value={text} onChangeText={setText} placeholder={t('admin.user_search')} accessibilityLabel={t('admin.user_search')} autoCapitalize="none" autoCorrect={false} />
      {users.error && !users.items.length ? <ErrorState error={users.error} retry={() => void users.refetch()} /> : users.isPending ? <Skeleton rows={6} /> : users.items.length ? (
        <View>
          {users.items.map((u, i) => {
            const facts = [...(u.role === 'user' ? [] : [t(`role.${u.role}`)]), ...(u.suspended_at ? [t('admin.suspended')] : u.confirmed ? [] : [t('admin.unconfirmed')])];
            return (
              <Item key={u.id} last={i === users.items.length - 1} label={u.email} onPress={() => setOpen(u.id)}>
                <View style={{ flex: 1 }}><Txt w={500}>{u.display_name || u.email}</Txt><Txt v="caption" c="muted">{u.email}</Txt>{facts.length ? <Txt v="caption" c={u.suspended_at ? 'danger' : 'gold'}>{join(...facts)}</Txt> : null}</View><Forward />
              </Item>
            );
          })}
        </View>
      ) : <Empty title={t('common.no_results')} />}
      {users.hasNextPage ? <Btn title={t('common.load_more')} busy={users.isFetchingNextPage} onPress={() => void users.fetchNextPage()} /> : null}
      {open ? <Person id={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Person({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useUi();
  const query = useAdminUser(id);
  const user = query.data?.user;
  return <Sheet title={user ? user.display_name || user.email : t('common.loading')} onClose={onClose}><QueryView query={query}>{(data) => <Details data={data} />}</QueryView></Sheet>;
}
function Details({ data }: { data: AdminUserDetail }) {
  const { user, limits } = data;
  const { t, locale } = useUi();
  const toast = useToast();
  const me = useProfile().data;
  const change = useChangeUser();
  const [role, setRole] = useState<Role | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const has = usePersonBlock({ t, locale, role: me?.role ?? 'user' }, data);
  if (!me) return null;
  const below = me.id !== user.id && outranks(me.role, user.role);
  const send = (vars: Parameters<typeof change.mutate>[0], close = () => undefined as void) =>
    change.mutate(vars, { onSuccess: () => { toast.ok(t('common.saved')); close(); }, onError: toast.error });
  return (
    <>
      <View><Txt c="muted">{user.email}</Txt><Txt c="muted">{t('admin.joined', { time: formatMoment(user.created_at, locale) })}</Txt>
        <Txt c="muted">{user.last_sign_in_at ? t('admin.last_seen', { time: formatMoment(user.last_sign_in_at, locale) }) : t('admin.never')}</Txt><Txt v="caption" c="muted" selectable>{user.id}</Txt></View>
      {below && may(me.role, 'roles')
        ? <Choice label={t('admin.role')} value={user.role} onChange={(r) => { if (r !== user.role) setRole(r); }} options={ROLES.filter((r) => r === user.role || outranks(me.role, r)).map((value) => ({ value, label: t(`role.${value}`) }))} />
        : <Txt>{`${t('admin.role')}: ${t(`role.${user.role}`)}`}</Txt>}
      <Block block={has} />
      {limits.map((l) => <LimitRow key={`${l.kind}${l.daily}${l.monthly}`} limit={l} edit={may(me.role, 'limits') ? (v) => send({ id: user.id, action: 'limits', kind: l.kind, ...v }) : null} />)}
      {below && may(me.role, 'suspend') ? (user.suspended_at
        ? <><Txt c="danger">{user.suspended_reason ? `${t('admin.suspended')}: ${user.suspended_reason}` : t('admin.suspended')}</Txt><Btn title={t('admin.restore')} busy={change.isPending} onPress={() => send({ id: user.id, action: 'suspension', suspended: false, reason: '' })} /></>
        : <Btn variant="danger" title={t('admin.suspend')} onPress={() => setReason('')} />) : null}
      {role ? <Confirm title={t('admin.role_confirm')} body={t('admin.role_change', { name: user.display_name || user.email, role: t(`role.${role}`) })} action={t('admin.role_do')} busy={change.isPending}
        onClose={() => setRole(null)} onConfirm={() => send({ id: user.id, action: 'role', role }, () => setRole(null))} /> : null}
      {reason !== null ? (
        <Sheet title={t('admin.suspend')} onClose={() => setReason(null)}>
          <Txt c="muted">{t('admin.suspend_body')}</Txt>
          <Input label={t('admin.reason')} maxLength={300} value={reason} onChangeText={setReason} />
          <Btn variant="danger" title={t('admin.suspend')} busy={change.isPending} onPress={() => send({ id: user.id, action: 'suspension', suspended: true, reason }, () => setReason(null))} />
        </Sheet>
      ) : null}
    </>
  );
}

const whole = (text: string) => (/^\d{1,8}$/.test(text) ? Number(text) : null);
function LimitRow({ limit, edit }: {
  limit: Pick<AdminUserDetail['limits'][number], 'kind' | 'daily' | 'monthly'> & Partial<AdminUserDetail['limits'][number]>;
  edit: ((v: { daily: number | null; monthly: number | null }) => void) | null;
}) {
  const { t } = useUi();
  const [daily, setDaily] = useState(String(limit.daily));
  const [monthly, setMonthly] = useState(String(limit.monthly));
  const name = t(`usage.${limit.kind}`);
  const changed = daily !== String(limit.daily) || monthly !== String(limit.monthly);
  const values = { daily: whole(daily), monthly: whole(monthly) };
  const label = (key: 'admin.daily' | 'admin.monthly', used?: number) => (used === undefined ? t(key) : `${t(key)} (${used})`);
  return (
    <View style={{ gap: 8 }}>
      <Row><Txt w={600}>{name}</Txt>{limit.source === 'own' ? <Txt v="caption" c="gold">{t('admin.own_limit')}</Txt> : null}</Row>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}><Input style={{ width: '100%' }} label={label('admin.daily', limit.used_today)} accessibilityLabel={`${name}, ${t('admin.daily')}`} inputMode="numeric" editable={!!edit} value={daily} onChangeText={setDaily} /></View>
        <View style={{ flex: 1, minWidth: 0 }}><Input style={{ width: '100%' }} label={label('admin.monthly', limit.used_month)} accessibilityLabel={`${name}, ${t('admin.monthly')}`} inputMode="numeric" editable={!!edit} value={monthly} onChangeText={setMonthly} /></View>
      </View>
      {edit && changed ? <Btn variant="primary" title={t('common.save')} disabled={values.daily === null || values.monthly === null} onPress={() => edit(values)} /> : null}
      {edit && limit.source === 'own' && !changed ? <Btn variant="plain" title={t('admin.reset_limit')} onPress={() => edit({ daily: null, monthly: null })} /> : null}
    </View>
  );
}

type Filter = 'on' | 'waiting' | 'off';
const group = (m: AdminModel): Filter => (m.enabled ? 'on' : m.approved_at ? 'off' : 'waiting');
export function Models() {
  const { t, join } = useUi();
  const [filter, setFilter] = useState<Filter>('on');
  const [text, setText] = useState('');
  const search = useDeferredValue(text.trim().toLowerCase());
  const [open, setOpen] = useState<number | null>(null);
  return (
    <QueryView query={useAdminModels()} rows={8}>
      {({ providers, models }) => {
        const found = models.filter((m) => group(m) === filter && `${m.model} ${m.display_name ?? ''} ${m.provider_id}`.toLowerCase().includes(search)).slice(0, 50);
        const chosen = models.find((m) => m.id === open);
        return (
          <>
            <View style={{ gap: 16 }}>{providers.map((p) => <Provider key={p.id} provider={p} />)}</View>
            <Choice value={filter} onChange={setFilter} options={[{ value: 'on', label: t('admin.filter_on') }, { value: 'waiting', label: t('admin.filter_waiting') }, { value: 'off', label: t('admin.filter_off') }]} />
            <Input value={text} onChangeText={setText} placeholder={t('admin.model_search')} accessibilityLabel={t('admin.model_search')} autoCapitalize="none" autoCorrect={false} />
            {found.length ? (
              <View>
                {found.map((m, i) => (
                  <Item key={m.id} last={i === found.length - 1} label={`${m.model}, ${m.capability}, ${m.tier}`} onPress={() => setOpen(m.id)}>
                    <View style={{ flex: 1 }}><Txt w={500}>{m.display_name || m.model}</Txt><Txt v="caption" c="muted">{join(m.provider_id, m.capability, ...(m.ready ? [] : [t('admin.no_key')]))}</Txt>
                      {m.resting ? <Txt v="caption" c="danger">{t('admin.resting')}</Txt> : null}</View>
                    <Txt v="caption" c={m.billing === 'free' ? 'success' : 'gold'}>{t(m.billing === 'free' ? 'admin.free' : 'admin.paid')}</Txt><Forward />
                  </Item>
                ))}
              </View>
            ) : <Empty title={t('common.no_results')} />}
            {chosen ? <Sheet title={chosen.display_name || chosen.model} onClose={() => setOpen(null)}><Model key={chosen.id} model={chosen} provider={providers.find((p) => p.id === chosen.provider_id)!} /></Sheet> : null}
          </>
        );
      }}
    </QueryView>
  );
}
function Provider({ provider: v }: { provider: AdminProvider }) {
  const { t } = useUi();
  const toast = useToast();
  const role = useProfile().data?.role;
  const change = useChangeProvider();
  const discover = useDiscoverModels();
  return (
    <View style={{ gap: 6 }}>
      {may(role, 'settings') ? <Toggle label={v.display_name} value={v.enabled} disabled={change.isPending} onChange={(enabled) => change.mutate({ id: v.id, enabled }, { onError: toast.error })} /> : <Txt>{v.display_name}</Txt>}
      <Txt v="caption" c={v.connected ? 'success' : 'muted'}>{t(v.connected ? 'admin.connected' : 'admin.no_key')}</Txt>
      {v.can_list ? <Btn title={t('admin.discover')} busy={discover.isPending} onPress={() => discover.mutate(v.id, { onSuccess: (r) => toast.ok(t('admin.discovered', { n: r.added })), onError: toast.error })} /> : null}
    </View>
  );
}
function Model({ model: m, provider }: { model: AdminModel; provider: AdminProvider }) {
  const { t, locale } = useUi();
  const toast = useToast();
  const boss = may(useProfile().data?.role, 'approve');
  const change = useChangeModel();
  const test = useTestModel();
  const [form, setForm] = useState({ priority: String(m.priority), quality: String(m.quality ?? ''), licence: m.licence ?? '', free_quota: m.free_quota ?? '', notes: m.notes ?? '', strengths: m.strengths,
    input_usd_per_mtok: String(m.input_usd_per_mtok), output_usd_per_mtok: String(m.output_usd_per_mtok), unit_usd: String(m.unit_usd) });
  const save = (body: Omit<Parameters<typeof change.mutate>[0], 'id'>) => change.mutate({ id: m.id, ...body }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error });
  const priority = whole(form.priority);
  const price = (text: string) => (/^\d{1,6}([.,]\d{1,6})?$/.test(text) ? Number(text.replace(',', '.')) : NaN);
  const prices = { input_usd_per_mtok: price(form.input_usd_per_mtok), output_usd_per_mtok: price(form.output_usd_per_mtok), unit_usd: price(form.unit_usd) };
  const quality = form.quality ? (/^[1-5]$/.test(form.quality) ? Number(form.quality) : undefined) : null;
  return (
    <>
      <View><Txt c="muted">{`${m.provider_id}/${m.model}`}</Txt>
        {m.capability === 'text' ? <Txt c="muted">{t('admin.price', { input: formatUsd(m.input_usd_per_mtok, locale), output: formatUsd(m.output_usd_per_mtok, locale) })}</Txt> : null}
        {m.context_tokens ? <Txt c="muted">{t('admin.context', { n: formatNumber(m.context_tokens, locale) })}</Txt> : null}
        {provider.terms_url ? <LinkText title={t('admin.terms')} onPress={() => void Linking.openURL(provider.terms_url!)} /> : null}</View>
      {m.approved_at ? <Toggle label={t('admin.enabled')} value={m.enabled} disabled={change.isPending || (!m.enabled && m.billing === 'paid' && !boss)} onChange={(enabled) => save({ enabled })} />
        : <><Txt>{t('admin.approve_body')}</Txt>{boss ? <Btn variant="primary" title={t('admin.approve')} busy={change.isPending} onPress={() => save({ approved: true })} /> : null}</>}
      <Input label={t('admin.priority')} inputMode="numeric" value={form.priority} onChangeText={(v) => setForm({ ...form, priority: v })} />
      <Input label={t('admin.quality')} inputMode="numeric" value={form.quality} onChangeText={(v) => setForm({ ...form, quality: v })} />
      {m.billing === 'paid' ? <><Input label={t('admin.input_price')} inputMode="decimal" value={form.input_usd_per_mtok} onChangeText={(v) => setForm({ ...form, input_usd_per_mtok: v })} />
        <Input label={t('admin.output_price')} inputMode="decimal" value={form.output_usd_per_mtok} onChangeText={(v) => setForm({ ...form, output_usd_per_mtok: v })} />
        <Input label={t('admin.unit_price')} hint={t('admin.price_hint')} inputMode="decimal" value={form.unit_usd} onChangeText={(v) => setForm({ ...form, unit_usd: v })} /></> : null}
      {m.capability === 'text' ? <View><Txt w={500}>{t('admin.strengths')}</Txt>{STRENGTHS.map((s) => <Toggle key={s} label={t(s === 'voice' ? 'admin.strength_voice' : `mode.${s}`)} value={form.strengths.includes(s)}
        onChange={(on) => setForm({ ...form, strengths: on ? [...form.strengths, s] : form.strengths.filter((x) => x !== s) })} />)}</View> : null}
      <Input label={t('admin.licence')} maxLength={200} value={form.licence} onChangeText={(v) => setForm({ ...form, licence: v })} />
      <Input label={t('admin.free_quota')} maxLength={200} value={form.free_quota} onChangeText={(v) => setForm({ ...form, free_quota: v })} />
      <Input label={t('admin.notes')} multiline maxLength={1000} value={form.notes} onChangeText={(v) => setForm({ ...form, notes: v })} />
      <Btn variant="primary" title={t('common.save')} busy={change.isPending} disabled={priority === null || priority > 1000 || quality === undefined || Object.values(prices).some(Number.isNaN)}
        onPress={() => save({ priority: priority!, quality: quality!, licence: form.licence || null, free_quota: form.free_quota || null, notes: form.notes || null, strengths: form.strengths, ...prices })} />
      {m.capability === 'text' && provider.connected && (m.billing === 'free' || boss) ? (
        <Btn title={t('admin.test')} busy={test.isPending} onPress={() => test.mutate(m.id, {
          onSuccess: (r) => (r.ok ? toast.ok(t('admin.test_ok', { time: (r.latency_ms / 1000).toFixed(1) })) : toast.notice(t('admin.test_failed', { error: r.error ?? '' }))), onError: toast.error,
        })} />
      ) : null}
      {m.approved_at && boss ? <Btn variant="plain" title={t('admin.withdraw')} onPress={() => save({ approved: false })} /> : null}
    </>
  );
}

export function Limits() {
  const { t } = useUi();
  const toast = useToast();
  const boss = may(useProfile().data?.role, 'settings');
  const setting = useChangeSetting();
  const limit = useChangeLimit();
  const after = { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error };
  return (
    <QueryView query={useAdminSettings()}>
      {(s) => (
        <>
          {boss ? <Budget key={s.daily_budget_usd} value={s.daily_budget_usd} busy={setting.isPending} onSave={(value) => setting.mutate({ key: 'daily_budget_usd', value }, after)} /> : null}
          {boss ? <View><Toggle label={t('admin.paid_models')} value={s.paid_models} disabled={setting.isPending} onChange={(value) => setting.mutate({ key: 'paid_models', value }, after)} /><Txt v="caption" c="muted">{t('admin.paid_models_hint')}</Txt></View> : null}
          <Txt v="lead" w={600}>{t('admin.limits_title')}</Txt>
          {s.limits.map((l) => <LimitRow key={`${l.kind}${l.daily}${l.monthly}`} limit={l} edit={({ daily, monthly }) => { if (daily !== null && monthly !== null) limit.mutate({ kind: l.kind, daily, monthly }, after); }} />)}
        </>
      )}
    </QueryView>
  );
}
function Budget({ value, busy, onSave }: { value: number; busy: boolean; onSave: (value: number) => void }) {
  const { t } = useUi();
  const [text, setText] = useState(String(value));
  const amount = /^\d{1,6}([.,]\d{1,4})?$/.test(text) ? Number(text.replace(',', '.')) : null;
  return (
    <View style={{ gap: 10 }}>
      <Input label={t('admin.budget')} hint={t('admin.budget_hint')} inputMode="decimal" value={text} onChangeText={setText} />
      {text !== String(value) ? <Btn variant="primary" title={t('common.save')} busy={busy} disabled={amount === null} onPress={() => onSave(amount!)} /> : null}
    </View>
  );
}

const facts = (e: AuditEntry) => Object.entries(e.detail).filter(([k, v]) => k !== 'before' && v !== null && v !== '')
  .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(', ');
export function Trail() {
  const { t, locale, join } = useUi();
  const trail = useAudit();
  if (trail.error && !trail.items.length) return <ErrorState error={trail.error} retry={() => void trail.refetch()} />;
  if (trail.isPending) return <Skeleton rows={8} />;
  if (!trail.items.length) return <Empty title={t('admin.audit_empty')} />;
  return (
    <>
      <View>
        {trail.items.map((e, i) => (
          <Item key={e.id} last={i === trail.items.length - 1}>
            <View style={{ flex: 1 }}><Txt w={600}>{t(`audit.${e.action}` as MessageKey)}</Txt><Txt v="caption">{e.target_id ?? ''}</Txt><Txt v="caption" c="muted">{facts(e)}</Txt>
              <Txt v="caption" c="muted">{join(e.actor ?? e.actor_id?.slice(0, 8) ?? t('admin.audit_operator'), formatMoment(e.created_at, locale))}</Txt></View>
          </Item>
        ))}
      </View>
      {trail.hasNextPage ? <Btn title={t('common.load_more')} busy={trail.isFetchingNextPage} onPress={() => void trail.fetchNextPage()} /> : null}
    </>
  );
}
