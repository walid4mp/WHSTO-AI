'use client';
import { Bell, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatMoment, type Reminder } from '@whsto/core';
import { useReminders, useRemove, useSaveReminder } from '@whsto/core/react';
import { ReminderDialog } from '@/components/tasks';
import { Button, Confirm, Empty, IconButton, PageHeader, QueryView, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

function PermissionPrompt() {
  const { t } = usePreferences();
  const [state, setState] = useState(() => ('Notification' in window ? Notification.permission : 'granted'));
  if (state === 'granted') return null;
  return (
    <section className="surface setting">
      <div className="grow"><h2>{t('reminders.permission_title')}</h2><p className="muted">{t(state === 'denied' ? 'reminders.permission_blocked' : 'reminders.permission_web')}</p></div>
      {state === 'default' ? <Button icon={Bell} onClick={() => void Notification.requestPermission().then(setState)}>{t('reminders.allow')}</Button> : null}
    </section>
  );
}
export default function RemindersPage() {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const reminders = useReminders();
  const save = useSaveReminder();
  const remove = useRemove('reminders');
  const [dialog, setDialog] = useState<Reminder | 'new' | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const resume = (r: Reminder) => {
    // A one-time reminder whose moment has passed needs a new time first.
    if (r.recurrence === 'none' && new Date(r.remind_at) <= new Date()) setDialog(r);
    else save.mutate({ id: r.id, status: 'active' }, { onError: toast.error });
  };
  return (
    <div className="content">
      <PageHeader title={t('nav.reminders')}><Button variant="primary" icon={Plus} onClick={() => setDialog('new')}>{t('reminders.add')}</Button></PageHeader>
      <PermissionPrompt />
      <QueryView query={reminders}>
        {(list) => list.length ? (
          <ul className="list">
            {list.map((r) => (
              <li key={r.id} className={r.status === 'completed' ? 'done' : undefined}>
                <button type="button" className="item-button" onClick={() => setDialog(r)}>
                  <b dir="auto">{r.title}</b>
                  <span className="row" style={{ gap: 14 }}>
                    <span className="tag">{formatMoment(r.remind_at, locale)}</span>
                    {r.recurrence !== 'none' ? <span className="tag">{t(`repeat.${r.recurrence}`)}</span> : null}
                    {r.status !== 'active' ? <span className="tag">{t(`reminders.${r.status}`)}</span> : null}
                  </span>
                </button>
                {r.status === 'active' ? <IconButton label={t('reminders.pause')} icon={Pause} onClick={() => save.mutate({ id: r.id, status: 'paused' }, { onError: toast.error })} /> : null}
                {r.status === 'paused' ? <IconButton label={t('reminders.resume')} icon={Play} onClick={() => resume(r)} /> : null}
                <IconButton label={t('common.delete')} icon={Trash2} onClick={() => setDeleting(r.id)} />
              </li>
            ))}
          </ul>
        ) : <Empty title={t('reminders.empty_title')} body={t('reminders.empty_body')} />}
      </QueryView>
      {dialog ? <ReminderDialog reminder={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} /> : null}
      {deleting ? <Confirm title={t('reminders.delete_title')} busy={remove.isPending} onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting, { onSuccess: () => { setDeleting(null); toast.ok(t('common.deleted')); }, onError: toast.error })} /> : null}
    </div>
  );
}
