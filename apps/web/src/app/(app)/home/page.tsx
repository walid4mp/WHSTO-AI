'use client';
import { CalendarDays, ChevronRight, FileText, Globe, GraduationCap, Image as ImageIcon, Mail, Target } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { formatMoment, IMAGE_ACCEPT } from '@whsto/core';
import { useActions, useCapabilities, useConversations, useProfile, useReminders, useTasks, useUsage, type SendInput } from '@whsto/core/react';
import { DayArc } from '@/components/arc';
import { Composer } from '@/components/composer';
import { TaskList } from '@/components/tasks';
import { Meter, QueryView, Skeleton } from '@/components/ui';
import { setPendingChat } from '@/lib/browser';
import { usePreferences } from '@/lib/preferences';

export default function HomePage() {
  const { t, locale } = usePreferences();
  const router = useRouter();
  const { data: profile } = useProfile();
  const { data: can } = useCapabilities();
  const tasks = useTasks();
  const reminders = useReminders();
  const chats = useConversations();
  const pending = useActions('pending');
  const usage = useUsage();
  const attach = useRef<((accept: string, prompt?: string) => void) | null>(null);

  const start = (input: SendInput, send = true) => {
    setPendingChat({ ...input, send });
    router.push('/chat');
  };
  const hour = new Date().getHours();
  const greeting = t(hour < 12 ? 'home.morning' : hour < 18 ? 'home.afternoon' : 'home.evening');
  const name = profile?.display_name.split(' ')[0];
  const upcoming = (tasks.data ?? []).filter((x) => x.status !== 'done' && x.due_at)
    .sort((a, b) => a.due_at!.localeCompare(b.due_at!)).slice(0, 4);
  const messages = usage.data?.rows.find((r) => r.kind === 'message')?.day;

  return (
    <div className="content home">
      <DayArc tasks={tasks.data ?? []} reminders={reminders.data ?? []} />
      <h1>{name ? <>{greeting}{locale === 'ar' ? '، ' : ', '}<bdi>{name}</bdi></> : greeting}</h1>
      <Composer large placeholder={t('home.placeholder')} onSend={start} attachRef={attach} />
      <div className="suggestions">
        {can?.vision ? <button type="button" className="chip" onClick={() => attach.current?.(IMAGE_ACCEPT, t('vision.describe_prompt'))}><ImageIcon size={17} aria-hidden="true" />{t('suggest.image')}</button> : null}
        <button type="button" className="chip" onClick={() => attach.current?.('.pdf', t('files.summary_prompt'))}><FileText size={17} aria-hidden="true" />{t('suggest.pdf')}</button>
        <button type="button" className="chip" onClick={() => start({ content: t('suggest.message_prompt') })}><Mail size={17} aria-hidden="true" />{t('suggest.message')}</button>
        <button type="button" className="chip" onClick={() => start({ content: t('suggest.day_prompt') })}><CalendarDays size={17} aria-hidden="true" />{t('suggest.day')}</button>
        {can?.search ? <Link className="chip" href="/search"><Globe size={17} aria-hidden="true" />{t('suggest.research')}</Link> : null}
        <button type="button" className="chip" onClick={() => start({ content: t('suggest.study_prompt') })}><GraduationCap size={17} aria-hidden="true" />{t('suggest.study')}</button>
        <Link className="chip" href="/studio?tool=plan"><Target size={17} aria-hidden="true" />{t('suggest.plan')}</Link>
      </div>
      {pending.items.length ? (
        <Link href="/actions" className="pending-banner">
          <span className="count">{pending.items.length}</span>{t('home.pending')}<ChevronRight className="flip" size={18} aria-hidden="true" />
        </Link>
      ) : null}
      <div className="home-columns">
        <section>
          <div className="section-head"><h2>{t('home.upcoming')}</h2><Link href="/tasks">{t('common.see_all')}</Link></div>
          <QueryView query={tasks} rows={3}>
            {() => upcoming.length ? <TaskList tasks={upcoming} /> : <p className="muted">{t('home.upcoming_empty')}</p>}
          </QueryView>
        </section>
        <section>
          <div className="section-head"><h2>{t('home.recent')}</h2><Link href="/chats">{t('common.see_all')}</Link></div>
          {chats.isPending ? <Skeleton rows={3} /> : chats.items.length ? (
            <ul className="list">
              {chats.items.slice(0, 4).map((c) => (
                <li key={c.id}>
                  <Link className="plain grow" href={`/chat?c=${c.id}`}>
                    <div className="truncate" dir="auto">{c.title || t('chat.untitled')}</div>
                    <time className="tag" dateTime={c.updated_at}>{formatMoment(c.updated_at, locale)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="muted">{t('home.recent_empty')}</p>}
        </section>
      </div>
      {messages ? (
        <div className="usage-line">
          <Link href="/usage">{t('home.usage_today')}</Link>
          <Meter label={t('usage.message')} {...messages} />
          <span>{t('usage.message')}: {t('usage.of', { used: messages.used, limit: messages.limit })}</span>
        </div>
      ) : null}
    </div>
  );
}
