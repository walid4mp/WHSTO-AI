'use client';
import {
  Activity, AlarmClock, Bell, Brain, CodeXml, Eye, Files, Gem, Globe, Home, LayoutGrid, ListTodo, MessageSquare, Mic,
  PenLine, Plus, Settings, Shirt, ShieldCheck, ShieldUser, WandSparkles, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { formatMoment, may, type MessageKey } from '@whsto/core';
import {
  useActions, useCapabilities, useConversations, useNotifications, useProfile, useReadNotifications, useUpdateProfile,
} from '@whsto/core/react';
import { asset } from '@/lib/base';
import { CharacterProvider } from '@/lib/character';
import { timezone, usePreferences } from '@/lib/preferences';
import { useSession } from '@/lib/providers';
import { Splash, Wordmark } from './brand';
import { Assistant } from './mascot';
import { Button, Dialog, IconButton, QueryView } from './ui';

interface NavItem { href: string; label: MessageKey; icon: LucideIcon }
export const NAV: NavItem[] = [
  { href: '/home', label: 'nav.home', icon: Home },
  { href: '/voice', label: 'nav.voice', icon: Mic },
  { href: '/vision', label: 'nav.vision', icon: Eye },
  { href: '/files', label: 'nav.files', icon: Files },
  { href: '/studio', label: 'nav.studio', icon: PenLine },
  { href: '/create', label: 'nav.create', icon: WandSparkles },
  { href: '/search', label: 'nav.search', icon: Globe },
  { href: '/code', label: 'nav.code', icon: CodeXml },
  { href: '/tasks', label: 'nav.tasks', icon: ListTodo },
  { href: '/reminders', label: 'nav.reminders', icon: AlarmClock },
  { href: '/actions', label: 'nav.actions', icon: ShieldCheck },
  { href: '/memory', label: 'nav.memory', icon: Brain },
  { href: '/character', label: 'nav.character', icon: Shirt },
];
export const ADMIN: NavItem = { href: '/admin', label: 'nav.admin', icon: ShieldUser };
export const MORE: NavItem[] = [
  { href: '/plans', label: 'nav.plans', icon: Gem },
  { href: '/usage', label: 'nav.usage', icon: Activity },
  { href: '/settings', label: 'nav.settings', icon: Settings },
];
const TABS: NavItem[] = [
  { href: '/home', label: 'nav.home', icon: Home },
  { href: '/chats', label: 'nav.chats', icon: MessageSquare },
  { href: '/voice', label: 'nav.voice', icon: Mic },
  { href: '/tasks', label: 'nav.tasks', icon: ListTodo },
  { href: '/menu', label: 'nav.menu', icon: LayoutGrid },
];

const watchOnline = (notify: () => void) => {
  addEventListener('online', notify);
  addEventListener('offline', notify);
  return () => {
    removeEventListener('online', notify);
    removeEventListener('offline', notify);
  };
};

export function Avatar({ name, url, large }: { name: string; url: string | null; large?: boolean }) {
  const className = large ? 'avatar avatar-large' : 'avatar';
  if (url) return <img className={className} src={url} alt="" />;
  return <span className={className} aria-hidden="true">{(name.trim()[0] ?? 'W').toUpperCase()}</span>;
}

export function PendingCount() {
  const { items } = useActions('pending');
  return items.length ? <span className="count">{items.length}</span> : null;
}

/** Shows new reminders as system notifications while a tab is open. */
function useBrowserNotifications(enabled: boolean) {
  const { data } = useNotifications();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    if (seen.current && enabled && 'Notification' in window && Notification.permission === 'granted') {
      for (const n of data) {
        if (!n.read_at && !seen.current.has(n.id)) {
          try {
            new Notification(n.title, { body: n.body, tag: n.id, icon: asset('/icon.svg') });
          } catch {
            // Some mobile browsers allow this only from a service worker; the bell still shows it.
          }
        }
      }
    }
    seen.current = new Set(data.map((n) => n.id));
  }, [data, enabled]);
}

function NotificationBell() {
  const { t, locale } = usePreferences();
  const [open, setOpen] = useState(false);
  const query = useNotifications();
  const readAll = useReadNotifications();
  const unread = query.data?.some((n) => !n.read_at) ?? false;
  return (
    <>
      <IconButton className="notification-button" data-unread={unread || undefined} label={t('notifications.title')} icon={Bell} onClick={() => setOpen(true)} />
      {open ? (
        <Dialog title={t('notifications.title')} onClose={() => setOpen(false)}>
          <QueryView query={query}>
            {(list) => list.length ? (
              <>
                <ul className="list">
                  {list.map((n) => (
                    <li key={n.id}>
                      <div className="grow">
                        <h3>{n.title}</h3>
                        {n.body ? <p className="muted">{n.body}</p> : null}
                        <time className={n.read_at ? 'tag' : 'tag tag-now'} dateTime={n.created_at}>{formatMoment(n.created_at, locale)}</time>
                      </div>
                    </li>
                  ))}
                </ul>
                {unread ? <Button busy={readAll.isPending} onClick={() => readAll.mutate()}>{t('notifications.read_all')}</Button> : null}
              </>
            ) : <p className="muted">{t('notifications.empty')}</p>}
          </QueryView>
        </Dialog>
      ) : null}
    </>
  );
}

function RecentChats() {
  const { t } = usePreferences();
  const { items } = useConversations();
  const active = useSearchParams().get('c');
  return (
    <nav className="sidebar-chats" aria-labelledby="recent-heading">
      <h2 id="recent-heading">{t('home.recent')} <Link href="/chats">{t('common.see_all')}</Link></h2>
      <ul className="nav">
        {items.slice(0, 20).map((c) => (
          <li key={c.id}>
            <Link href={`/chat?c=${c.id}`} className="truncate" dir="auto" aria-current={c.id === active ? 'page' : undefined}>
              {c.title || t('chat.untitled')}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function NavLink({ item, path }: { item: NavItem; path: string }) {
  const { t } = usePreferences();
  return (
    <Link href={item.href} aria-current={path === item.href ? 'page' : undefined}>
      <item.icon size={19} aria-hidden="true" /> {t(item.label)}
      {item.href === '/actions' ? <PendingCount /> : null}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session === null) router.replace(localStorage.getItem('whsto.welcomed') ? '/login' : '/welcome');
  }, [session, router]);
  return session ? <CharacterProvider key={session.user.id}><SignedIn>{children}</SignedIn></CharacterProvider> : <Splash />;
}

function SignedIn({ children }: { children: ReactNode }) {
  const { t, setLocale, setTheme } = usePreferences();
  const path = usePathname().replace(/(.)\/$/, '$1');
  const { data: profile } = useProfile();
  const { data: capabilities } = useCapabilities();
  const { mutate: updateProfile } = useUpdateProfile();
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
  useBrowserNotifications(profile?.notifications_enabled ?? false);

  // The account's saved choices win over this device's when signing in.
  const synced = useRef(false);
  useEffect(() => {
    if (!profile || synced.current) return;
    synced.current = true;
    localStorage.setItem('whsto.welcomed', '1');
    setLocale(profile.locale);
    setTheme(profile.theme);
    const zone = timezone();
    if (profile.timezone !== zone) updateProfile({ timezone: zone });
  }, [profile, setLocale, setTheme, updateProfile]);

  const notice = !online ? t('app.offline') : capabilities?.mock ? t('app.mock') : null;
  const inChat = path === '/chat';
  return (
    <div className={`shell${inChat ? ' chat-page' : ''}`}>
      <a className="skip-link" href="#main">{t('nav.skip')}</a>
      <aside className="sidebar">
        <div className="sidebar-top"><Link href="/home"><Wordmark /></Link><NotificationBell /></div>
        <Link href="/chat" className="button button-primary"><Plus size={18} aria-hidden="true" /> {t('nav.new_chat')}</Link>
        <nav aria-label={t('nav.menu')}>
          <ul className="nav">{NAV.map((item) => <li key={item.href}><NavLink item={item} path={path} /></li>)}</ul>
        </nav>
        <RecentChats />
        <div className="row">
          <Link href="/settings" className="account grow" aria-label={t('nav.settings')}>
            <Avatar name={profile?.display_name ?? ''} url={profile?.avatar_url ?? null} />
            <span className="truncate" dir="auto">{profile?.display_name || profile?.email}</span>
          </Link>
          {may(profile?.role, 'overview') ? <Link href="/admin" className="icon-button" aria-label={t('nav.admin')} title={t('nav.admin')}><ShieldUser size={20} aria-hidden="true" /></Link> : null}
          <Link href="/usage" className="icon-button" aria-label={t('nav.usage')} title={t('nav.usage')}><Activity size={20} aria-hidden="true" /></Link>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <Link href="/home"><Wordmark /></Link>
          <div>
            <NotificationBell />
            <Link href="/chat" className="icon-button" aria-label={t('nav.new_chat')}><Plus size={22} aria-hidden="true" /></Link>
          </div>
        </header>
        {notice ? <p className="notice" role="status">{notice}</p> : null}
        <main id="main" tabIndex={-1}>{children}</main>
      </div>
      <Assistant path={path} />
      <nav className="tabbar" aria-label={t('nav.menu')}>
        {TABS.map((tab) => (
          <Link key={tab.href} href={tab.href} aria-current={path === tab.href ? 'page' : undefined}>
            <tab.icon size={22} aria-hidden="true" />{t(tab.label)}
            {tab.href === '/menu' ? <PendingCount /> : null}
          </Link>
        ))}
      </nav>
    </div>
  );
}
