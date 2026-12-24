'use client';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import {
  errorKey, formatMoment, fromLocalInput, PRIORITIES, RECURRENCES, toLocalInput,
  type ActionProposal, type MessageKey, type Page, type Priority, type Recurrence,
} from '@whsto/core';
import { useActionLogs, useApi, useDecideAction, useEditAction } from '@whsto/core/react';
import { timezone, usePreferences } from '@/lib/preferences';
import { Button, Dialog, Field, QueryView, useToast } from './ui';

const FIELDS = {
  create_task: ['title', 'due_at', 'priority', 'notes'],
  create_reminder: ['title', 'remind_at', 'recurrence', 'timezone'],
  save_memory: ['content'],
  draft_message: ['recipient', 'subject', 'body'],
} as const;
type FieldName = (typeof FIELDS)[keyof typeof FIELDS][number];

/** Everything the action will use, shown before anyone can approve it. */
export function ActionCard({ action, onChange, history }: { action: ActionProposal; onChange?: (action: ActionProposal) => void; history?: boolean }) {
  const { t, locale } = usePreferences();
  const api = useApi();
  const toast = useToast();
  const decide = useDecideAction();
  const [editing, setEditing] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const logs = useActionLogs(action.id, showLog);
  const expired = action.status === 'pending' && new Date(action.expires_at) < new Date();

  const show = (field: FieldName): string => {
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

  return (
    <article className="action" data-status={expired ? 'expired' : action.status} aria-label={t(`actions.type.${action.type}`)}>
      <div className="action-head">
        <h3>{t(`actions.type.${action.type}`)}</h3>
        {status ? <span className={action.status === 'executed' ? 'tag tag-ok' : action.status === 'failed' ? 'tag tag-high' : 'tag'}>{t(status)}</span> : null}
      </div>
      <dl className="facts">
        {FIELDS[action.type].filter((f) => f !== 'recipient' && show(f)).map((f) => (
          <div key={f} style={{ display: 'contents' }}><dt>{t(`field.${f}`)}</dt><dd>{show(f)}</dd></div>
        ))}
        <dt>{t('actions.recipient')}</dt><dd>{show('recipient') || t('actions.recipient_none')}</dd>
        <dt>{t('actions.result')}</dt><dd>{t(`actions.expect.${action.type}`)}</dd>
      </dl>
      <div className="row">
        {action.status === 'pending' && !expired ? (
          <>
            <Button variant="primary" busy={decide.isPending} onClick={() => send('approved')}>{t('actions.approve')}</Button>
            <Button disabled={decide.isPending} onClick={() => send('rejected')}>{t('actions.reject')}</Button>
            <Button variant="plain" disabled={decide.isPending} onClick={() => setEditing(true)}>{t('common.edit')}</Button>
          </>
        ) : null}
        {history ? <Button variant="plain" icon={ChevronDown} aria-expanded={showLog} onClick={() => setShowLog(!showLog)}>{t('actions.log')}</Button> : null}
      </div>
      {showLog ? (
        <QueryView query={logs} rows={2}>
          {(list) => (
            <ol className="audit">
              {list.map((l) => (
                <li key={l.id}><b>{t(`actions.event.${l.event}`)}</b><time className="muted" dateTime={l.created_at}>{formatMoment(l.created_at, locale)}</time><code dir="ltr">{l.payload_hash.slice(0, 12)}</code></li>
              ))}
            </ol>
          )}
        </QueryView>
      ) : null}
      {editing ? <EditAction action={action} onClose={() => setEditing(false)} onSaved={(a) => { onChange?.(a); setEditing(false); }} /> : null}
    </article>
  );
}

function EditAction({ action, onClose, onSaved }: { action: ActionProposal; onClose: () => void; onSaved: (action: ActionProposal) => void }) {
  const { t } = usePreferences();
  const edit = useEditAction();
  const [payload, setPayload] = useState(action.payload);
  const set = (field: FieldName, value: unknown) => setPayload((p) => ({ ...p, [field]: value }));
  const text = (field: FieldName) => String(payload[field] ?? '');
  const control = (f: FieldName) => {
    if (f === 'due_at' || f === 'remind_at') return <input className="input" type="datetime-local" required={f === 'remind_at'} value={toLocalInput(text(f) || null)} onChange={(e) => set(f, fromLocalInput(e.target.value))} />;
    if (f === 'priority') return <select className="input" value={text(f)} onChange={(e) => set(f, e.target.value)}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}</select>;
    if (f === 'recurrence') return <select className="input" value={text(f)} onChange={(e) => set(f, e.target.value)}>{RECURRENCES.map((r) => <option key={r} value={r}>{t(`repeat.${r}`)}</option>)}</select>;
    if (f === 'notes' || f === 'body' || f === 'content') return <textarea className="input" dir="auto" required={f !== 'notes'} rows={f === 'body' ? 8 : 4} value={text(f)} onChange={(e) => set(f, e.target.value)} />;
    return <input className="input" dir="auto" required={f === 'title'} maxLength={200} value={text(f)} onChange={(e) => set(f, e.target.value)} />;
  };
  return (
    <Dialog title={t(`actions.type.${action.type}`)} onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        const next = 'remind_at' in payload ? { ...payload, timezone: timezone() } : payload;
        edit.mutate({ id: action.id, payload: next }, { onSuccess: onSaved });
      }}>
        {FIELDS[action.type].filter((f) => f !== 'timezone').map((f) => <Field key={f} label={t(`field.${f}`)}>{control(f)}</Field>)}
        {edit.error ? <p className="field-error" role="alert">{t(errorKey(edit.error))}</p> : null}
        <footer className="dialog-actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" type="submit" busy={edit.isPending}>{t('common.save')}</Button>
        </footer>
      </form>
    </Dialog>
  );
}
