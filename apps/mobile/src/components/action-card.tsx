import { useState } from 'react';
import { View } from 'react-native';
import {
  ACTION_FIELDS, errorKey, formatMoment, PRIORITIES, RECURRENCES,
  type ActionField, type ActionProposal, type MessageKey, type Page, type Priority, type Recurrence,
} from '@whsto/core';
import { useActionLogs, useApi, useDecideAction, useEditAction } from '@whsto/core/react';
import { timezone, useUi } from '@/lib/preferences';
import { DateField } from './date-field';
import { Btn, Choice, Input, QueryView, Row, Sheet, SheetActions, Surface, Txt, useToast } from './ui';

/** Everything the action will use, shown before anyone can approve it. */
export function ActionCard({ action, onChange, history }: { action: ActionProposal; onChange?: (action: ActionProposal) => void; history?: boolean }) {
  const { p, t, locale } = useUi();
  const api = useApi();
  const toast = useToast();
  const decide = useDecideAction();
  const [editing, setEditing] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const logs = useActionLogs(action.id, showLog);
  const [openedAt] = useState(() => Date.now());
  const expired = action.status === 'pending' && new Date(action.expires_at).getTime() < openedAt;

  const show = (field: ActionField): string => {
    const value = action.payload[field];
    if (value === null || value === undefined || value === '') return '';
    if (field === 'due_at' || field === 'remind_at') return formatMoment(String(value), locale);
    if (field === 'priority') return t(`priority.${value as Priority}`);
    if (field === 'recurrence') return t(`repeat.${value as Recurrence}`);
    return String(value);
  };
  const send = (decision: 'approved' | 'rejected') =>
    decide.mutate({ id: action.id, decision, payload_hash: action.payload_hash }, {
      onSuccess: (updated) => onChange?.(updated),
      onError: async (e) => {
        toast.error(e);
        // The details moved on: show the current ones so the next approval is for what will really run.
        const { items } = await api.get<Page<ActionProposal>>('/v1/actions?status=pending');
        const current = items.find((a) => a.id === action.id);
        if (current) onChange?.(current);
      },
    });
  const status: MessageKey | null = expired ? 'actions.expired' : action.status === 'pending' ? null : `actions.${action.status}`;
  const facts: [string, string][] = [
    ...ACTION_FIELDS[action.type].filter((f) => f !== 'recipient' && show(f)).map((f): [string, string] => [t(`field.${f}`), show(f)]),
    [t('actions.recipient'), show('recipient') || t('actions.recipient_none')],
    [t('actions.result'), t(`actions.expect.${action.type}`)],
  ];
  return (
    <Surface>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {status ? null : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.gold }} />}
        <Txt w={600} style={{ flex: 1 }}>{t(`actions.type.${action.type}`)}</Txt>
        {status ? <Txt v="caption" c={action.status === 'executed' ? 'success' : action.status === 'failed' ? 'danger' : 'muted'}>{t(status)}</Txt> : null}
      </View>
      <View style={{ gap: 8 }}>
        {facts.map(([name, value]) => <View key={name}><Txt v="caption" c="muted">{name}</Txt><Txt selectable>{value}</Txt></View>)}
      </View>
      {action.status === 'pending' && !expired ? (
        <Row>
          <Btn variant="primary" title={t('actions.approve')} busy={decide.isPending} onPress={() => send('approved')} />
          <Btn title={t('actions.reject')} disabled={decide.isPending} onPress={() => send('rejected')} />
          <Btn variant="plain" title={t('common.edit')} disabled={decide.isPending} onPress={() => setEditing(true)} />
        </Row>
      ) : null}
      {history ? <Row><Btn variant="plain" style={{ paddingHorizontal: 0 }} title={t('actions.log')} onPress={() => setShowLog(!showLog)} /></Row> : null}
      {showLog ? (
        <QueryView query={logs} rows={2}>
          {(list) => list.map((l) => (
            <Row key={l.id} style={{ gap: 12 }}><Txt w={500} style={{ fontSize: 14 }}>{t(`actions.event.${l.event}`)}</Txt><Txt v="caption" c="muted">{formatMoment(l.created_at, locale)}</Txt><Txt v="caption" c="muted">{l.payload_hash.slice(0, 12)}</Txt></Row>
          ))}
        </QueryView>
      ) : null}
      {editing ? <EditAction action={action} onClose={() => setEditing(false)} onSaved={(a) => { onChange?.(a); setEditing(false); }} /> : null}
    </Surface>
  );
}

function EditAction({ action, onClose, onSaved }: { action: ActionProposal; onClose: () => void; onSaved: (action: ActionProposal) => void }) {
  const { t } = useUi();
  const edit = useEditAction();
  const [payload, setPayload] = useState(action.payload);
  const text = (field: ActionField) => String(payload[field] ?? '');
  const set = (field: ActionField, value: unknown) => setPayload((all) => ({ ...all, [field]: value }));
  const control = (f: ActionField) => {
    const label = t(`field.${f}`);
    if (f === 'due_at' || f === 'remind_at') return <DateField key={f} label={label} value={text(f) || null} clearable={f === 'due_at'} onChange={(v) => set(f, v)} />;
    if (f === 'priority') return <Choice key={f} label={label} value={text(f) as Priority} onChange={(v) => set(f, v)} options={PRIORITIES.map((value) => ({ value, label: t(`priority.${value}`) }))} />;
    if (f === 'recurrence') return <Choice key={f} label={label} value={text(f) as Recurrence} onChange={(v) => set(f, v)} options={RECURRENCES.map((value) => ({ value, label: t(`repeat.${value}`) }))} />;
    return <Input key={f} label={label} value={text(f)} onChangeText={(v) => set(f, v)} multiline={f === 'notes' || f === 'body' || f === 'content'} />;
  };
  return (
    <Sheet title={t(`actions.type.${action.type}`)} onClose={onClose}>
      {ACTION_FIELDS[action.type].filter((f) => f !== 'timezone').map(control)}
      {edit.error ? <Txt c="danger">{t(errorKey(edit.error))}</Txt> : null}
      <SheetActions onClose={onClose} busy={edit.isPending} onSave={() => edit.mutate({ id: action.id, payload: 'remind_at' in payload ? { ...payload, timezone: timezone() } : payload }, { onSuccess: onSaved })} />
    </Sheet>
  );
}
