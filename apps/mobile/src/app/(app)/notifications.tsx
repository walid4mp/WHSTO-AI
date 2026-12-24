import { View } from 'react-native';
import { formatMoment } from '@whsto/core';
import { useNotifications, useReadNotifications } from '@whsto/core/react';
import { Btn, Empty, Item, QueryView, Screen, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';

export default function Notifications() {
  const { t, locale } = useUi();
  const query = useNotifications();
  const readAll = useReadNotifications();
  return (
    <Screen back title={t('notifications.title')}>
      <QueryView query={query}>
        {(list) => list.length ? (
          <>
            {list.some((n) => !n.read_at) ? <Btn title={t('notifications.read_all')} busy={readAll.isPending} onPress={() => readAll.mutate()} /> : null}
            <View>{list.map((n, i) => (
              <Item key={n.id} last={i === list.length - 1}>
                <View style={{ flex: 1 }}><Txt w={500}>{n.title}</Txt>{n.body ? <Txt c="muted">{n.body}</Txt> : null}<Txt v="caption" c={n.read_at ? 'muted' : 'gold'}>{formatMoment(n.created_at, locale)}</Txt></View>
              </Item>
            ))}</View>
          </>
        ) : <Empty title={t('notifications.empty')} />}
      </QueryView>
    </Screen>
  );
}
