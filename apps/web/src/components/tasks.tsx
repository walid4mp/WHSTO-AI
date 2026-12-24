'use client';
import { Check, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  errorKey, formatMoment, fromLocalInput, PRIORITIES, RECURRENCES, TASK_STATUSES, toLocalInput,
  type Priority, type Recurrence, type Reminder, type Task, type TaskStatus,
} from '@whsto/core';
import { useRemove, useSaveReminder, useSaveTask } from '@whsto/core/react';
import { timezone, usePreferences } from '@/lib/preferences';
import { Button, Confirm, Dialog, Field, useToast } from './ui';

export function TaskList({ tasks }: { tasks: Task[] }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const save = useSaveTask();
  const [editing, setEditing] = useState<Task | null>(null);
  return (
    <>
      <ul className="list">
        {tasks.map((task) => {
          const saving = save.isPending && save.variables.id === task.id && save.variables.status !== undefined;
          const done = saving ? save.variables.status === 'done' : task.status === 'done';
          const late = !done && task.due_at !== null && new Date(task.due_at) < new Date();
          return (
            <li key={task.id} className={done ? 'done' : undefined}>
              <button type="button" className="check" aria-pressed={done} aria-label={t(done ? 'tasks.reopen' : 'tasks.complete', { title: task.title })}
                onClick={() => save.mutate({ id: task.id, status: done ? 'todo' : 'done' }, { onError: toast.error })}><Check size={15} strokeWidth={3} aria-hidden="true" /></button>
              <button type="button" className="item-button" onClick={() => setEditing(task)}>
                <b dir="auto">{task.title}</b>
                <span className="row" style={{ gap: 14 }}>
                  {task.due_at ? <span className={late ? 'tag tag-high' : 'tag'}>{formatMoment(task.due_at, locale)}</span> : null}
                  {task.priority !== 'medium' ? <span className={task.priority === 'high' ? 'tag tag-high' : 'tag'}>{t('tasks.priority')}: {t(`priority.${task.priority}`)}</span> : null}
                  {task.status === 'in_progress' ? <span className="tag">{t('status.in_progress')}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {editing ? <TaskDialog task={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

export function TaskDialog({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const save = useSaveTask();
  const remove = useRemove('tasks');
  const [form, setForm] = useState({
    title: task?.title ?? '', notes: task?.notes ?? '', due: toLocalInput(task?.due_at ?? null),
    priority: task?.priority ?? ('medium' as Priority), status: task?.status ?? ('todo' as TaskStatus),
  });
  const [deleting, setDeleting] = useState(false);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  if (task && deleting) {
    return <Confirm title={t('tasks.delete_title')} body={t('tasks.delete_body')} busy={remove.isPending} onClose={() => setDeleting(false)}
      onConfirm={() => remove.mutate(task.id, { onSuccess: () => { toast.ok(t('common.deleted')); onClose(); }, onError: toast.error })} />;
  }
  return (
    <Dialog title={t(task ? 'tasks.edit' : 'tasks.add')} onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        const body = { title: form.title, notes: form.notes, due_at: fromLocalInput(form.due), priority: form.priority };
        save.mutate(task ? { ...body, id: task.id, status: form.status } : body, { onSuccess: () => { toast.ok(t('common.saved')); onClose(); } });
      }}>
        <Field label={t('tasks.title')}><input className="input" dir={form.title ? 'auto' : undefined} autoFocus required maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <div className="form-pair">
          <Field label={t('tasks.due')}><input className="input" type="datetime-local" value={form.due} onChange={(e) => set({ due: e.target.value })} /></Field>
          <Field label={t('tasks.priority')}>
            <select className="input" value={form.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
            </select>
          </Field>
        </div>
        {task ? (
          <Field label={t('tasks.status')}>
            <select className="input" value={form.status} onChange={(e) => set({ status: e.target.value as TaskStatus })}>
              {TASK_STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
            </select>
          </Field>
        ) : null}
        <Field label={t('tasks.notes')}><textarea className="input" dir={form.notes ? 'auto' : undefined} maxLength={4000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        {save.error ? <p className="field-error" role="alert">{t(errorKey(save.error))}</p> : null}
        <footer className="dialog-actions">
          {task ? <Button variant="danger" icon={Trash2} onClick={() => setDeleting(true)} style={{ marginInlineEnd: 'auto' }}>{t('common.delete')}</Button> : null}
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" type="submit" busy={save.isPending}>{t('common.save')}</Button>
        </footer>
      </form>
    </Dialog>
  );
}

export function ReminderDialog({ reminder, onClose }: { reminder: Reminder | null; onClose: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const save = useSaveReminder();
  const zone = timezone();
  const [title, setTitle] = useState(reminder?.title ?? '');
  const [when, setWhen] = useState(toLocalInput(reminder?.remind_at ?? null));
  const [recurrence, setRecurrence] = useState<Recurrence>(reminder?.recurrence ?? 'none');
  const [past, setPast] = useState(false);
  return (
    <Dialog title={t(reminder ? 'reminders.edit' : 'reminders.add')} onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        const at = fromLocalInput(when);
        if (!at || new Date(at) <= new Date()) return setPast(true);
        const body = { title, remind_at: at, recurrence, timezone: zone };
        save.mutate(reminder ? { ...body, id: reminder.id, status: 'active' } : body, { onSuccess: () => { toast.ok(t('common.saved')); onClose(); } });
      }}>
        <Field label={t('tasks.title')}><input className="input" dir={title ? 'auto' : undefined} autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="form-pair">
          <Field label={t('reminders.when')} hint={`${t('reminders.timezone')}: ${zone}`} error={past ? t('reminders.past') : null}>
            <input className="input" type="datetime-local" required value={when} onChange={(e) => { setWhen(e.target.value); setPast(false); }} />
          </Field>
          <Field label={t('reminders.repeat')}>
            <select className="input" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
              {RECURRENCES.map((r) => <option key={r} value={r}>{t(`repeat.${r}`)}</option>)}
            </select>
          </Field>
        </div>
        {save.error ? <p className="field-error" role="alert">{t(errorKey(save.error))}</p> : null}
        <footer className="dialog-actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" type="submit" busy={save.isPending}>{t('common.save')}</Button>
        </footer>
      </form>
    </Dialog>
  );
}
