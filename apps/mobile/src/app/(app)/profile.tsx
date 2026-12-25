import { router, type Href } from 'expo-router';
import { Image, View } from 'react-native';
import { formatBytes, formatDate, formatNumber, localeNames, OUTFITS, radius, textIn, type MessageKey, type Profile as Account } from '@whsto/core';
import { useBilling, useCharacter, useMedia, useProfile, useSummary, useUsage } from '@whsto/core/react';
import { Item, LinkText, Meter, QueryView, Row, Screen, Surface, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';

/** Everything about one's account in one place, with the way to change each part. */
export default function Profile() {
  const { t } = useUi();
  return <Screen back title={t('nav.profile')}><QueryView query={useProfile()} rows={8}>{(profile) => <Overview profile={profile} />}</QueryView></Screen>;
}

function Part({ title, href, action, children }: { title: string; href: Href; action: string; children: React.ReactNode }) {
  return <Surface><Row><Txt v="lead" w={600} accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt><LinkText title={action} onPress={() => router.push(href)} /></Row>{children}</Surface>;
}
function Facts({ facts }: { facts: [string, string][] }) {
  return <View>{facts.map(([name, value], i) => <Item key={name} last={i === facts.length - 1}><Txt c="muted" style={{ flex: 1 }}>{name}</Txt><Txt w={500} style={{ flexShrink: 1 }}>{value}</Txt></Item>)}</View>;
}

function Overview({ profile }: { profile: Account }) {
  const { p, t, locale } = useUi();
  const summary = useSummary();
  const billing = useBilling();
  const usage = useUsage();
  const pictures = useMedia('image').items.filter((m) => m.url).slice(0, 4);
  const { settings } = useCharacter();
  const n = (x: number) => formatNumber(x, locale);
  const change = t('common.edit');
  return (
    <>
      <Row style={{ gap: 16 }}>
        {profile.avatar_url ? <Image accessibilityLabel={t('settings.photo')} source={{ uri: profile.avatar_url }} style={{ width: 76, height: 76, borderRadius: 38 }} />
          : <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: p.raised, alignItems: 'center', justifyContent: 'center' }}><Txt v="display">{((profile.display_name || profile.email)[0] ?? 'W').toUpperCase()}</Txt></View>}
        <View style={{ flex: 1, minWidth: 0 }}>
          {profile.display_name ? <Txt v="title">{profile.display_name}</Txt> : null}<Txt c="muted">{profile.username ? `\u2066@${profile.username}\u2069` : profile.email}</Txt>
          {summary.data ? <Txt v="caption" c="muted">{t('profile.joined', { date: formatDate(summary.data.joined_at, locale) })}</Txt> : null}
        </View>
      </Row>
      <Part title={t('plans.title')} href="/plans" action={t('common.open')}>
        <QueryView query={billing} rows={2}>{(b) => <Facts facts={[[t('admin.plan'), textIn(b.plans.find((x) => x.id === b.plan_id)?.name ?? { en: b.plan_id }, locale)], [t('credits.title'), n(b.credits.balance)]]} />}</QueryView>
      </Part>
      <Part title={t('profile.today')} href="/usage" action={t('common.see_all')}>
        <QueryView query={usage} rows={3}>{(u) => <>{u.rows.filter((r) => ['message', 'create', 'image', 'voice'].includes(r.kind)).map((r) => (
          <View key={r.kind} style={{ gap: 6 }}><Row><Txt style={{ flex: 1 }}>{t(`usage.${r.kind}`)}</Txt><Txt v="caption" c="muted">{t('usage.of', { used: n(r.day.used), limit: n(r.day.limit) })}</Txt></Row><Meter label={t(`usage.${r.kind}`)} used={r.day.used} limit={r.day.limit} /></View>
        ))}</>}</QueryView>
      </Part>
      <Part title={t('profile.made')} href="/create" action={t('profile.manage')}>
        <QueryView query={summary} rows={4}>{(s) => (
          <>
            <Facts facts={([['profile.images', n(s.images)], ['profile.videos', n(s.videos)], ['profile.sounds', n(s.sounds)], ['profile.chats', n(s.chats)], ['profile.files', n(s.files)],
              ['profile.storage', s.storage_used ? formatBytes(s.storage_used, locale) : n(0)]] as [MessageKey, string][]).map(([k, v]) => [t(k), v])} />
            {pictures.length ? <View style={{ flexDirection: 'row', gap: 8 }}>{pictures.map((m) => <Image key={m.id} accessibilityLabel={m.prompt || t('create.source')} source={{ uri: m.url! }} style={{ width: 68, height: 68, borderRadius: radius.md }} />)}</View> : null}
            {s.files ? <LinkText title={t('nav.files')} onPress={() => router.push('/files')} /> : null}
          </>
        )}</QueryView>
      </Part>
      <Part title={t('profile.character')} href="/character" action={change}>
        <Facts facts={[[t('character.wardrobe'), OUTFITS[settings.outfit].name[locale]], [t('character.voice'), t(`voice.${settings.voice}`)], [t('admin.section.family'), t(settings.family ? 'profile.family_on' : 'profile.family_off')]]} />
      </Part>
      <Part title={t('profile.preferences')} href="/settings" action={change}>
        <Facts facts={[[t('settings.language'), localeNames[profile.locale]], [t('settings.theme'), t(`settings.theme_${profile.theme}`)], [t('nav.memory'), t(profile.memory_enabled ? 'profile.memory_on' : 'profile.memory_off')]]} />
      </Part>
      <Part title={t('profile.accounts')} href="/settings" action={change}>
        <QueryView query={summary} rows={1}>{(s) => <Facts facts={[['GitHub', s.github ?? t('profile.not_connected')]]} />}</QueryView>
      </Part>
    </>
  );
}
