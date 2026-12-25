'use client';
import { ArrowDown } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Message } from '@whsto/core';
import { useApi, useCapabilities, useChat } from '@whsto/core/react';
import { react } from '@whsto/mascot/states';
import { ChatMenu } from '@/components/chat-actions';
import { Composer } from '@/components/composer';
import { ChatMascot, MascotStage, ReactionStage } from '@/components/mascot';
import { useReactionSound } from '@/components/reactions';
import { AssistantMessage, UserMessage } from '@/components/message';
import { Button, Empty, ErrorState, IconButton, Skeleton, useToast } from '@/components/ui';
import { pageUrl } from '@/lib/base';
import { useSpeaker } from '@/lib/audio';
import { peekPendingChat, setPendingChat } from '@/lib/browser';
import { timezone, usePreferences } from '@/lib/preferences';

export default function ChatPage() {
  const { t, locale } = usePreferences();
  const router = useRouter();
  const toast = useToast();
  const id = useSearchParams().get('c');
  const { data: can } = useCapabilities();
  // Keeps this page mounted while its new chat gets an address, so the answer keeps streaming.
  const chat = useChat({ conversationId: id, locale, timezone: timezone(), onReaction: react, onCreated: (created) => window.history.replaceState(null, '', pageUrl(`/chat?c=${created}`)) });
  useReactionSound();
  const [draft, setDraft] = useState(peekPendingChat);
  const sent = useRef(false);
  const { send } = chat;
  useEffect(() => setPendingChat(null), []);
  useEffect(() => {
    if (!draft?.send || sent.current) return;
    sent.current = true;
    void send(draft);
  }, [draft, send]);

  // Follow the answer unless the reader scrolled up.
  const scroller = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  const toEnd = () => scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  useLayoutEffect(() => {
    if (following) toEnd();
  }, [chat.messages, following]);
  // Pictures change the height after the words are there.
  useEffect(() => {
    if (!following) return;
    const watch = new ResizeObserver(toEnd);
    for (const part of scroller.current?.children ?? []) watch.observe(part);
    return () => watch.disconnect();
  }, [following, chat.loading, chat.messages.length]);
  const older = async () => {
    const box = scroller.current!;
    const before = box.scrollHeight;
    setFollowing(false);
    try {
      await chat.loadOlder();
      requestAnimationFrame(() => { box.scrollTop += box.scrollHeight - before; });
    } catch (e) {
      toast.error(e);
    }
  };

  const speaker = useSpeaker(useApi(), can?.tts ?? false, locale);
  const [readingId, setReadingId] = useState<string | null>(null);
  const { speak, stop: stopSpeaking, speaking } = speaker;
  const read = useCallback((message: Message) => {
    if (speaking && readingId === message.id) return stopSpeaking();
    setReadingId(message.id);
    speak(message.content).catch(toast.error);
  }, [speaking, readingId, speak, stopSpeaking, toast]);
  const canRead = can?.tts || 'speechSynthesis' in window;

  const { regenerate } = chat;
  const again = useCallback(() => void regenerate(), [regenerate]);
  const last = chat.messages.at(-1);
  return (
    <div className="chat">
      <header className="chat-head">
        {chat.messages.length ? <ChatMascot busy={chat.busy} writing={chat.busy && last?.role === 'assistant' && last.content !== ''} reading={speaking} failed={last?.status === 'error'} /> : null}
        <h1 className="grow truncate" dir="auto">{chat.title || t('chat.untitled')}</h1>
        {id ? <ChatMenu key={id} id={id} title={chat.title} onRenamed={chat.setTitle} onDeleted={() => router.replace('/chat')} /> : null}
      </header>
      <div className="chat-scroll" ref={scroller} onScroll={(e) => {
        const box = e.currentTarget;
        setFollowing(box.scrollHeight - box.scrollTop - box.clientHeight < 60);
      }}>
        <div className="chat-thread">
          {chat.hasOlder ? <Button variant="plain" onClick={() => void older()}>{t('common.load_more')}</Button> : null}
          {chat.loading ? <Skeleton rows={6} /> : null}
          {chat.error ? <ErrorState error={chat.error} /> : null}
          {!chat.loading && !chat.error && !chat.messages.length ? <div className="chat-empty"><MascotStage className="mascot-chat" state="wave" /><Empty title={t('chat.empty_title')} body={t('chat.empty_body')} /></div> : null}
          {chat.messages.map((m) => m.role === 'user' ? <UserMessage key={m.id} message={m} /> : (
            <AssistantMessage key={m.id} message={m} last={m === last} phase={m === last && chat.busy ? chat.phase : null}
              reading={speaking && readingId === m.id} onRead={canRead ? read : null} onRegenerate={again} onAction={chat.setAction} />
          ))}
        </div>
      </div>
      <div className="chat-foot">
        <ReactionStage />
        {!following ? <IconButton className="jump" label={t('chat.scroll_down')} icon={ArrowDown} onClick={() => { setFollowing(true); toEnd(); }} /> : null}
        <Composer
          key={id ? 'existing' : 'new'} placeholder={t('chat.placeholder')} busy={chat.busy} onStop={chat.stop}
          {...(draft && !draft.send ? { initialText: draft.content, initialAttachments: draft.attachments ?? [], initialSearch: draft.search ?? false } : {})}
          onSend={(input) => { setDraft(null); setFollowing(true); void chat.send(input); }}
        />
        <p>{t('chat.disclaimer')}</p>
      </div>
    </div>
  );
}
