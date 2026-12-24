import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { formatMoment } from '@whsto/core';
import { useConversations } from '@whsto/core/react';
import { ChatMenu } from '@/components/chat-menu';
import { Plus } from '@/components/icons';
import { Empty, ErrorState, IconBtn, Input, Item, Screen, Skeleton, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';
import { scrolling } from '@/components/tap';

export default function Chats() {
  const { p, t, locale } = useUi();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const chats = useConversations(search);
  return (
    <Screen scroll={false} title={t('nav.chats')} actions={<IconBtn solid label={t('nav.new_chat')} icon={Plus} onPress={() => router.push('/chat')} />}>
      <Input placeholder={t('chat.search')} value={text} onChangeText={setText} returnKeyType="search" />
      {chats.isPending ? <Skeleton rows={6} /> : chats.error && !chats.items.length ? <ErrorState error={chats.error} retry={() => void chats.refetch()} /> : (
        <FlatList {...scrolling}
          data={chats.items} keyExtractor={(c) => c.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}
          refreshing={chats.isRefetching && !chats.isFetchingNextPage} onRefresh={() => void chats.refetch()}
          onEndReached={() => { if (chats.hasNextPage && !chats.isFetchingNextPage) void chats.fetchNextPage(); }}
          ListEmptyComponent={<Empty title={search ? t('common.no_results') : t('home.recent_empty')} />}
          ListFooterComponent={chats.isFetchingNextPage ? <ActivityIndicator color={p.violet} /> : undefined}
          renderItem={({ item: c }) => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Item last onPress={() => router.push(`/chat?c=${c.id}`)}>
                  <View style={{ flex: 1 }}>
                    <Txt w={500} numberOfLines={1}>{c.title || t('chat.untitled')}</Txt>
                    {c.snippet ? <Txt c="muted" numberOfLines={1} style={{ fontSize: 14 }}>{c.snippet}</Txt> : null}
                    <Txt v="caption" c="muted">{formatMoment(c.updated_at, locale)}</Txt>
                  </View>
                </Item>
              </View>
              <ChatMenu id={c.id} title={c.title} />
            </View>
          )}
        />
      )}
    </Screen>
  );
}
