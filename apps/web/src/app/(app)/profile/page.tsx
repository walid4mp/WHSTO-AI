'use client';
import Link from 'next/link';
import { formatBytes, formatDate, formatNumber, localeNames, OUTFITS, textIn, type MessageKey, type Profile } from '@whsto/core';
import { useBilling, useCharacter, useMedia, useProfile, useSummary, useUsage } from '@whsto/core/react';
import { Avatar } from '@/components/shell';
import { Meter, QueryView } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

/** Everything about one's account in one place, with the way to change each part. */
export default function ProfilePage() {
  return <div className="content content-wide"><QueryView query={useProfile()} rows={8}>{(profile) => <Overview profile={profile} />}</QueryView></div>;
}

function Part({ title, href, action, children }: { title: string; href: string; action: string; children: React.ReactNode }) {
  return <section className="profile-part"><header><h2>{title}</h2><Link href={href}>{action}</Link></header>{children}</section>;
}

function Overview({ profile }: { profile: Profile }) {
  const { t, locale } = usePreferences();
  const summary = useSummary();
  const billing = useBilling();
  const usage = useUsage();
  const { settings } = useCharacter();
  const n = (x: number) => formatNumber(x, locale);
  const change = t('common.edit');
  return (
    <>
      <header className="profile-head">
        <Avatar large name={profile.display_name || profile.email} url={profile.avatar_url} />
        <div>
          <h1 dir="auto">{profile.display_name || t('nav.profile')}</h1>
          <p className="muted"><bdi>{profile.username ? `@${profile.username}` : profile.email}</bdi></p>
          {summary.data ? <p className="muted">{t('profile.joined', { date: formatDate(summary.data.joined_at, locale) })}</p> : null}
        </div>
        <Link className="button button-quiet" href="/settings">{change}</Link>
      </header>
      <div className="halves">
        <Part title={t('plans.title')} href="/plans" action={t('common.open')}>
          <QueryView query={billing} rows={2}>{(b) => (
            <dl className="pairs"><div><dt>{t('admin.plan')}</dt><dd>{textIn(b.plans.find((p) => p.id === b.plan_id)?.name ?? { en: b.plan_id }, locale)}</dd></div>
              <div><dt>{t('credits.title')}</dt><dd>{n(b.credits.balance)}</dd></div></dl>
          )}</QueryView>
        </Part>
        <Part title={t('profile.today')} href="/usage" action={t('common.see_all')}>
          <QueryView query={usage} rows={3}>{(u) => <div className="profile-use">{u.rows.filter((r) => ['message', 'create', 'image', 'voice'].includes(r.kind)).map((r) => (
            <div key={r.kind}><span>{t(`usage.${r.kind}`)}</span><span className="muted">{t('usage.of', { used: n(r.day.used), limit: n(r.day.limit) })}</span><Meter label={t(`usage.${r.kind}`)} used={r.day.used} limit={r.day.limit} /></div>
          ))}</div>}</QueryView>
        </Part>
        <Part title={t('profile.made')} href="/create" action={t('profile.manage')}>
          <QueryView query={summary} rows={4}>{(s) => (
            <>
              <dl className="pairs">{([['profile.images', n(s.images)], ['profile.videos', n(s.videos)], ['profile.sounds', n(s.sounds)], ['profile.chats', n(s.chats)], ['profile.files', n(s.files)],
                ['profile.storage', s.storage_used ? formatBytes(s.storage_used, locale) : n(0)]] as [MessageKey, string][]).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl>
              <Recent />
              {s.files ? <p><Link href="/files">{t('nav.files')}</Link></p> : null}
            </>
          )}</QueryView>
        </Part>
        <Part title={t('profile.character')} href="/character" action={change}>
          <dl className="pairs"><div><dt>{t('character.wardrobe')}</dt><dd>{OUTFITS[settings.outfit].name[locale]}</dd></div><div><dt>{t('character.voice')}</dt><dd>{t(`voice.${settings.voice}`)}</dd></div>
            <div><dt>{t('admin.section.family')}</dt><dd>{t(settings.family ? 'profile.family_on' : 'profile.family_off')}</dd></div></dl>
        </Part>
        <Part title={t('profile.preferences')} href="/settings" action={change}>
          <dl className="pairs"><div><dt>{t('settings.language')}</dt><dd>{localeNames[profile.locale]}</dd></div><div><dt>{t('settings.theme')}</dt><dd>{t(`settings.theme_${profile.theme}`)}</dd></div>
            <div><dt>{t('nav.memory')}</dt><dd>{t(profile.memory_enabled ? 'profile.memory_on' : 'profile.memory_off')}</dd></div></dl>
        </Part>
        <Part title={t('profile.accounts')} href="/settings" action={change}>
          <QueryView query={summary} rows={1}>{(s) => <dl className="pairs"><div><dt>GitHub</dt><dd>{s.github ? <bdi>{s.github}</bdi> : t('profile.not_connected')}</dd></div></dl>}</QueryView>
        </Part>
      </div>
    </>
  );
}

function Recent() {
  const { t } = usePreferences();
  const pictures = useMedia('image').items.filter((m) => m.url).slice(0, 4);
  return pictures.length ? <ul className="profile-recent">{pictures.map((m) => <li key={m.id}><img src={m.url!} alt={m.prompt || t(`create.${m.tool}` as MessageKey)} loading="lazy" /></li>)}</ul> : null;
}
