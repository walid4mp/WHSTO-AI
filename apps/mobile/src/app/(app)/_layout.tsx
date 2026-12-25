import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, Stack, type ErrorBoundaryProps } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, may } from '@whsto/core';
import { useAppInfo, useCapabilities, useNotifications, useProfile, useUpdateProfile } from '@whsto/core/react';
import { Splash, Wordmark } from '@/components/brand';
import { Assistant } from '@/components/mascot';
import { Btn, Txt } from '@/components/ui';
import { CharacterProvider } from '@/lib/character';
import { useNotificationPermission, useReminderDelivery } from '@/lib/notifications';
import { timezone, useUi } from '@/lib/preferences';

export const unstable_settings = { initialRouteName: '(tabs)' };

function Notice() {
  const { p, t } = useUi();
  const insets = useSafeAreaInsets();
  const { data: can } = useCapabilities();
  // Polled in the background, so it notices a lost connection without any extra traffic.
  const { error } = useNotifications();
  const offline = error instanceof ApiError && error.code === 'offline';
  const text = offline ? t('app.offline') : can?.mock ? t('app.mock') : null;
  return text ? <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: insets.bottom + 6, backgroundColor: p.raised }}><Txt v="caption" style={{ textAlign: 'center' }}>{text}</Txt></View> : null;
}

/** Without this, an error while drawing any screen closes the whole app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { p, t } = useUi();
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 16, padding: 24, backgroundColor: p.bg }}>
      <Txt v="lead" w={600}>{t('error.screen')}</Txt>
      <Txt v="caption" c="muted" selectable>{error.message}</Txt>
      <Btn variant="primary" title={t('common.retry')} onPress={() => void retry()} />
      <Btn title={t('nav.home')} onPress={() => { router.replace('/home'); void retry(); }} />
    </View>
  );
}

export default function AppLayout() {
  const { p, t, setLocale, setTheme } = useUi();
  const { data: profile, isPending } = useProfile();
  const closed = useAppInfo().data?.maintenance;
  const { mutate: updateProfile } = useUpdateProfile();
  const { status } = useNotificationPermission();
  useReminderDelivery(profile?.notifications_enabled, t('nav.reminders'), status);

  // The account's saved choices win over this phone's when signing in.
  const synced = useRef(false);
  useEffect(() => {
    if (!profile || synced.current) return;
    synced.current = true;
    void AsyncStorage.setItem('whsto.welcomed', '1');
    setTheme(profile.theme);
    setLocale(profile.locale);
    const zone = timezone();
    if (profile.timezone !== zone) updateProfile({ timezone: zone });
  }, [profile, setLocale, setTheme, updateProfile]);

  if (closed && !may(profile?.role, 'overview')) {
    return isPending ? <Splash /> : (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, padding: 24, backgroundColor: p.bg }}>
        <Wordmark /><Txt v="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{t('app.maintenance')}</Txt><Txt c="muted" style={{ textAlign: 'center' }}>{t('error.maintenance')}</Txt>
      </View>
    );
  }
  return (
    <CharacterProvider><View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ flex: 1 }}><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} /><Assistant /></View>
      <Notice />
    </View></CharacterProvider>
  );
}
