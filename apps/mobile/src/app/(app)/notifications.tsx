import { router, type Href } from 'expo-router';
import { Linking, View } from 'react-native';
import { formatMoment, noticeText } from '@whsto/core';
import { useNotifications, useReadNotifications } from '@whsto/core/react';
import { Btn, Empty, Forward, Item, QueryView, Screen, Txt } from '@/components/ui';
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
            <View>{list.map((n) => ({ n, words: noticeText(n, t, locale) })).map(({ n, words }, i) => (
              <Item key={n.id} last={i === list.length - 1} {...(n.link ? { label: words.title, onPress: () => (n.link!.startsWith('/') ? router.push(n.link as Href) : void Linking.openURL(n.link!)) } : {})}>
                <View style={{ flex: 1 }}><Txt w={500}>{words.title}</Txt>{words.body ? <Txt c="muted">{words.body}</Txt> : null}<Txt v="caption" c={n.read_at ? 'muted' : 'gold'}>{formatMoment(n.created_at, locale)}</Txt></View>{n.link ? <Forward /> : null}
              </Item>
            ))}</View>
          </>
        ) : <Empty title={t('notifications.empty')} />}
      </QueryView>
    </Screen>
  );
}
