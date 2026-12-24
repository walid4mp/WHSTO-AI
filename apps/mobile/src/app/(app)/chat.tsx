import { useLocalSearchParams, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Message } from '@whsto/core';
import { useApi, useCapabilities, useChat } from '@whsto/core/react';
import { react } from '@whsto/mascot/states';
import { ChatMenu } from '@/components/chat-menu';
import { Composer } from '@/components/composer';
import { ChatMascot, MascotView, ReactionStage } from '@/components/mascot';
import { AssistantMessage, UserMessage } from '@/components/message';
import { useReactionSound } from '@/components/reactions';
import { Empty, ErrorState, Screen, Skeleton, Txt, useToast } from '@/components/ui';
import { useSpeaker } from '@/lib/audio';
import { peekPendingChat, setPendingChat } from '@/lib/pending-chat';
import { timezone, useUi } from '@/lib/preferences';

export default function Chat() {
  const { p, t, locale } = useUi();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ c?: string }>();
  const { data: can } = useCapabilities();
  // A new chat keeps this screen; its id lives here instead of the address, so the answer keeps streaming.
  const [id, setId] = useState(params.c ?? null);
  const chat = useChat({ conversationId: id, locale, timezone: timezone(), onCreated: setId, onReaction: react });
  useReactionSound();
  const [draft] = useState(peekPendingChat);
  const sent = useRef(false);
  const { send, regenerate } = chat;
  useEffect(() => setPendingChat(null), []);
  useEffect(() => {
    if (!draft?.send || sent.current) return;
    sent.current = true;
    void send(draft);
  }, [draft, send]);

  const { speak, stop, speaking } = useSpeaker(useApi(), can?.tts ?? false, locale);
  const [readingId, setReadingId] = useState<string | null>(null);
  const read = useCallback((message: Message) => {
    if (speaking && readingId === message.id) return stop();
    setReadingId(message.id);
    speak(message.content).catch(toast.error);
  }, [speaking, readingId, speak, stop, toast]);
  const again = useCallback(() => void regenerate(), [regenerate]);

  const last = chat.messages.at(-1);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const older = () => {
    if (!chat.hasOlder || loadingOlder) return;
    setLoadingOlder(true);
    chat.loadOlder().catch(toast.error).finally(() => setLoadingOlder(false));
  };
  return (
    <Screen back scroll={false} title={chat.title || t('chat.untitled')} actions={<>
      {chat.messages.length ? <ChatMascot busy={chat.busy} writing={chat.busy && last?.role === 'assistant' && last.content !== ''} reading={speaking} failed={last?.status === 'error'} /> : null}
      {id ? <ChatMenu key={id} id={id} title={chat.title} onRenamed={chat.setTitle} onDeleted={() => router.back()} /> : null}
    </>}>
      {chat.loading ? <View style={{ flex: 1 }}><Skeleton rows={6} /></View> : chat.error ? <View style={{ flex: 1 }}><ErrorState error={chat.error} /></View>
        : !chat.messages.length ? <View style={{ flex: 1, justifyContent: 'center' }}><MascotView state="wave" height={210} /><Empty title={t('chat.empty_title')} body={t('chat.empty_body')} /></View> : (
          // Inverted: stays at the newest message by itself, and older pages load above without a jump.
          <FlatList
            inverted style={{ flex: 1 }} data={[...chat.messages].reverse()} keyExtractor={(m) => m.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 28, paddingVertical: 16, flexGrow: 1, justifyContent: 'flex-end' }} maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
            onEndReached={older} ListFooterComponent={loadingOlder ? <ActivityIndicator color={p.violet} /> : undefined}
            renderItem={({ item: m }) => m.role === 'user' ? <UserMessage message={m} /> : (
              <AssistantMessage message={m} last={m === last} phase={m === last && chat.busy ? chat.phase : null} reading={speaking && readingId === m.id} onRead={read} onRegenerate={again} onAction={chat.setAction} />
            )}
          />
        )}
      <View style={{ paddingBottom: Math.max(insets.bottom, 10), gap: 6 }}>
        <ReactionStage />
        <Composer placeholder={t('chat.placeholder')} busy={chat.busy} onStop={chat.stop} initial={draft && !draft.send ? draft : null} onSend={(input) => void send(input)} />
        <Txt v="caption" c="muted" style={{ textAlign: 'center' }}>{t('chat.disclaimer')}</Txt>
      </View>
    </Screen>
  );
}
