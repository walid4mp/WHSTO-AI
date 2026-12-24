'use client';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useEffect, useState } from 'react';
import { formatMoment } from '@whsto/core';
import { useConversations } from '@whsto/core/react';
import { ChatMenu } from '@/components/chat-actions';
import { Button, Empty, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

function useDebounced(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return useDeferredValue(settled);
}

export default function ChatsPage() {
  const { t, locale } = usePreferences();
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const chats = useConversations(search);
  return (
    <div className="content">
      <PageHeader title={t('nav.chats')}>
        <Link href="/chat" className="button button-primary"><Plus size={18} aria-hidden="true" /> {t('nav.new_chat')}</Link>
      </PageHeader>
      <div className="search-field">
        <Search size={18} aria-hidden="true" />
        <input className="input" type="search" dir={text ? 'auto' : undefined} placeholder={t('chat.search')} aria-label={t('chat.search')} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {chats.isPending ? <Skeleton rows={6} /> : chats.error ? <ErrorState error={chats.error} retry={() => void chats.refetch()} />
        : !chats.items.length ? <Empty title={search ? t('common.no_results') : t('home.recent_empty')} /> : (
          <ul className="list">
            {chats.items.map((c) => (
              <li key={c.id}>
                <Link href={`/chat?c=${c.id}`} className="plain grow">
                  <h3 className="truncate" dir="auto">{c.title || t('chat.untitled')}</h3>
                  {c.snippet ? <p className="muted truncate" dir="auto">{c.snippet}</p> : null}
                  <time className="tag" dateTime={c.updated_at}>{formatMoment(c.updated_at, locale)}</time>
                </Link>
                <ChatMenu id={c.id} title={c.title} />
              </li>
            ))}
          </ul>
        )}
      {chats.hasNextPage ? <Button busy={chats.isFetchingNextPage} onClick={() => void chats.fetchNextPage()}>{t('common.load_more')}</Button> : null}
    </div>
  );
}
