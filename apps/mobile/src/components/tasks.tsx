import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  errorKey, formatMoment, PRIORITIES, RECURRENCES, TASK_STATUSES, type Priority, type Recurrence, type Reminder, type Task, type TaskStatus,
} from '@whsto/core';
import { useRemove, useSaveReminder, useSaveTask } from '@whsto/core/react';
import { timezone, useUi } from '@/lib/preferences';
import { DateField } from './date-field';
import { Check, Trash2 } from './icons';
import { Btn, Choice, Confirm, Input, Item, Row, Sheet, SheetActions, Txt, useToast } from './ui';

export function TaskList({ tasks }: { tasks: Task[] }) {
  const { p, t, locale } = useUi();
  const toast = useToast();
  const save = useSaveTask();
  const [editing, setEditing] = useState<Task | null>(null);
  const [openedAt] = useState(() => Date.now());
  return (
    <View>
      {tasks.map((task, i) => {
        const saving = save.isPending && save.variables.id === task.id && save.variables.status !== undefined;
        const done = saving ? save.variables.status === 'done' : task.status === 'done';
        const late = !done && task.due_at !== null && new Date(task.due_at).getTime() < openedAt;
        return (
          <Item key={task.id} last={i === tasks.length - 1}>
            <Pressable accessibilityRole="checkbox" aria-checked={done} accessibilityLabel={t(done ? 'tasks.reopen' : 'tasks.complete', { title: task.title })} hitSlop={11}
              onPress={() => save.mutate({ id: task.id, status: done ? 'todo' : 'done' }, { onError: toast.error })}
              style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: done ? p.success : p.muted, backgroundColor: done ? p.success : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {done ? <Check size={15} strokeWidth={3} color={p.bg} /> : null}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={task.title} onPress={() => setEditing(task)} style={{ flex: 1, minHeight: 40, justifyContent: 'center' }}>
              <Txt w={500} c={done ? 'muted' : 'text'} style={done ? { textDecorationLine: 'line-through' } : null}>{task.title}</Txt>
              <Row style={{ columnGap: 14, rowGap: 0 }}>
                {task.due_at ? <Txt v="caption" c={late ? 'danger' : 'muted'}>{formatMoment(task.due_at, locale)}</Txt> : null}
                {task.priority !== 'medium' ? <Txt v="caption" c={task.priority === 'high' ? 'danger' : 'muted'}>{`${t('tasks.priority')}: ${t(`priority.${task.priority}`)}`}</Txt> : null}
                {task.status === 'in_progress' ? <Txt v="caption" c="muted">{t('status.in_progress')}</Txt> : null}
              </Row>
            </Pressable>
          </Item>
        );
      })}
      {editing ? <TaskSheet task={editing} onClose={() => setEditing(null)} /> : null}
    </View>
  );
}

export function TaskSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { t } = useUi();
  const toast = useToast();
  const save = useSaveTask();
  const remove = useRemove('tasks');
  const [form, setForm] = useState({ title: task?.title ?? '', notes: task?.notes ?? '', due_at: task?.due_at ?? null, priority: task?.priority ?? ('medium' as Priority) });
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo');
  const [deleting, setDeleting] = useState(false);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  if (task && deleting) {
    return <Confirm title={t('tasks.delete_title')} body={t('tasks.delete_body')} busy={remove.isPending} onClose={() => setDeleting(false)}
      onConfirm={() => remove.mutate(task.id, { onSuccess: () => { toast.ok(t('common.deleted')); onClose(); }, onError: toast.error })} />;
  }
  return (
    <Sheet title={t(task ? 'tasks.edit' : 'tasks.add')} onClose={onClose}>
      <Input label={t('tasks.title')} autoFocus={!task} maxLength={200} value={form.title} onChangeText={(title) => set({ title })} />
      <DateField label={t('tasks.due')} value={form.due_at} clearable onChange={(due_at) => set({ due_at })} />
      <Choice label={t('tasks.priority')} value={form.priority} onChange={(priority) => set({ priority })} options={PRIORITIES.map((value) => ({ value, label: t(`priority.${value}`) }))} />
      {task ? <Choice label={t('tasks.status')} value={status} onChange={setStatus} options={TASK_STATUSES.map((value) => ({ value, label: t(`status.${value}`) }))} /> : null}
      <Input label={t('tasks.notes')} multiline maxLength={4000} value={form.notes} onChangeText={(notes) => set({ notes })} />
      {save.error ? <Txt c="danger">{t(errorKey(save.error))}</Txt> : null}
      <SheetActions onClose={onClose} busy={save.isPending} disabled={!form.title.trim()} onSave={() => save.mutate(task ? { ...form, id: task.id, status } : form, { onSuccess: () => { toast.ok(t('common.saved')); onClose(); } })} />
      {task ? <Btn variant="danger" icon={Trash2} title={t('common.delete')} onPress={() => setDeleting(true)} /> : null}
    </Sheet>
  );
}

export function ReminderSheet({ reminder, onClose }: { reminder: Reminder | null; onClose: () => void }) {
  const { t } = useUi();
  const toast = useToast();
  const save = useSaveReminder();
  const zone = timezone();
  const [title, setTitle] = useState(reminder?.title ?? '');
  const [at, setAt] = useState<string | null>(reminder?.remind_at ?? null);
  const [recurrence, setRecurrence] = useState<Recurrence>(reminder?.recurrence ?? 'none');
  const [past, setPast] = useState(false);
  return (
    <Sheet title={t(reminder ? 'reminders.edit' : 'reminders.add')} onClose={onClose}>
      <Input label={t('tasks.title')} autoFocus={!reminder} maxLength={200} value={title} onChangeText={setTitle} />
      <DateField label={t('reminders.when')} value={at} hint={`${t('reminders.timezone')}: ${zone}`} error={past ? t('reminders.past') : null} onChange={(v) => { setAt(v); setPast(false); }} />
      <Choice label={t('reminders.repeat')} value={recurrence} onChange={setRecurrence} options={RECURRENCES.map((value) => ({ value, label: t(`repeat.${value}`) }))} />
      {save.error ? <Txt c="danger">{t(errorKey(save.error))}</Txt> : null}
      <SheetActions onClose={onClose} busy={save.isPending} disabled={!title.trim() || !at} onSave={() => {
        if (new Date(at!) <= new Date()) return setPast(true);
        const body = { title, remind_at: at!, recurrence, timezone: zone };
        save.mutate(reminder ? { ...body, id: reminder.id, status: 'active' } : body, { onSuccess: () => { toast.ok(t('common.saved')); onClose(); } });
      }} />
    </Sheet>
  );
}
