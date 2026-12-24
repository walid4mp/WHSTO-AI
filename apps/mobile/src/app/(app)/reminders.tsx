import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { formatMoment, type Reminder } from '@whsto/core';
import { useReminders, useRemove, useSaveReminder } from '@whsto/core/react';
import { Bell, Pause, Play, Plus, Trash2 } from '@/components/icons';
import { ReminderSheet } from '@/components/tasks';
import { Btn, Confirm, Empty, IconBtn, Item, QueryView, Row, Screen, Surface, Txt, useToast } from '@/components/ui';
import { useNotificationPermission } from '@/lib/notifications';
import { useUi } from '@/lib/preferences';

export default function Reminders() {
  const { t, locale } = useUi();
  const toast = useToast();
  const reminders = useReminders();
  const save = useSaveReminder();
  const remove = useRemove('reminders');
  const permission = useNotificationPermission();
  const [sheet, setSheet] = useState<Reminder | 'new' | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const resume = (r: Reminder) => {
    // A one-time reminder whose moment has passed needs a new time first.
    if (r.recurrence === 'none' && new Date(r.remind_at) <= new Date()) setSheet(r);
    else save.mutate({ id: r.id, status: 'active' }, { onError: toast.error });
  };
  return (
    <Screen back title={t('nav.reminders')} actions={<IconBtn solid label={t('reminders.add')} icon={Plus} onPress={() => setSheet('new')} />}>
      {Platform.OS !== 'web' && permission.status && permission.status !== 'granted' ? (
        <Surface>
          <Txt v="lead" w={600}>{t('reminders.permission_title')}</Txt>
          <Txt c="muted">{t(permission.status === 'denied' ? 'reminders.permission_settings' : 'reminders.permission_body')}</Txt>
          {permission.status === 'denied' ? <Btn title={t('common.open_settings')} onPress={() => void Linking.openSettings()} /> : <Btn icon={Bell} title={t('reminders.allow')} onPress={() => void permission.request()} />}
        </Surface>
      ) : null}
      <QueryView query={reminders}>
        {(list) => list.length ? <View>{list.map((r, i) => (
          <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Item last={i === list.length - 1} onPress={() => setSheet(r)} label={r.title}>
                <View style={{ flex: 1 }}>
                  <Txt w={500} c={r.status === 'completed' ? 'muted' : 'text'}>{r.title}</Txt>
                  <Row style={{ columnGap: 14, rowGap: 0 }}><Txt v="caption" c="muted">{formatMoment(r.remind_at, locale)}</Txt>{r.recurrence !== 'none' ? <Txt v="caption" c="muted">{t(`repeat.${r.recurrence}`)}</Txt> : null}{r.status !== 'active' ? <Txt v="caption" c="muted">{t(`reminders.${r.status}`)}</Txt> : null}</Row>
                </View>
              </Item>
            </View>
            {r.status === 'active' ? <IconBtn label={t('reminders.pause')} icon={Pause} onPress={() => save.mutate({ id: r.id, status: 'paused' }, { onError: toast.error })} /> : null}
            {r.status === 'paused' ? <IconBtn label={t('reminders.resume')} icon={Play} onPress={() => resume(r)} /> : null}
            <IconBtn label={t('common.delete')} icon={Trash2} onPress={() => setDeleting(r.id)} />
          </View>
        ))}</View> : <Empty title={t('reminders.empty_title')} body={t('reminders.empty_body')} />}
      </QueryView>
      {sheet ? <ReminderSheet reminder={sheet === 'new' ? null : sheet} onClose={() => setSheet(null)} /> : null}
      {deleting ? <Confirm title={t('reminders.delete_title')} busy={remove.isPending} onClose={() => setDeleting(null)} onConfirm={() => remove.mutate(deleting, { onSuccess: () => { setDeleting(null); toast.ok(t('common.deleted')); }, onError: toast.error })} /> : null}
    </Screen>
  );
}
