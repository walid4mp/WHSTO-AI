import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { useState } from 'react';
import { Image, Platform, Share, View } from 'react-native';
import { authErrorKey, errorKey, formatMoment, USERNAME, type MessageKey, type Profile } from '@whsto/core';
import { uploadForm, useApi, useProfile, useRemove, useSend, useSessions, useUpdateProfile } from '@whsto/core/react';
import { EmailField, LanguageChoice, PasswordField } from '@/components/auth';
import { GitHubSection } from '@/components/github';
import { Download, LogOut, Trash2, Upload } from '@/components/icons';
import { Btn, Choice, Input, Item, QueryView, Row, Screen, Sheet, SheetActions, Toggle, Txt, useToast } from '@/components/ui';
import { forgetDevice } from '@/lib/notifications';
import { pickImages } from '@/lib/pick';
import { REACTION_SOUNDS, useUi } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

export default function Settings() {
  const { t } = useUi();
  const profile = useProfile();
  return <Screen back title={t('nav.settings')}><QueryView query={profile} rows={8}>{(data) => <Sections profile={data} />}</QueryView></Screen>;
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { p } = useUi();
  return <View style={{ gap: 14, paddingBottom: 22, borderBottomWidth: 1, borderBottomColor: p.line }}><Txt v="lead" w={600} accessibilityRole="header">{title}</Txt>{children}</View>;
}

type Flag = 'notifications_enabled' | 'memory_enabled' | 'notify_creations' | 'notify_account' | 'notify_news' | 'notify_promos';

function Sections({ profile }: { profile: Profile }) {
  const { p, t, theme, setTheme, locale, join, mascot, setMascot, reactionSound, setReactionSound } = useUi();
  const api = useApi();
  const toast = useToast();
  const queries = useQueryClient();
  const update = useUpdateProfile();
  const [name, setName] = useState(profile.display_name);
  const [sheet, setSheet] = useState<'email' | 'password' | 'delete' | null>(null);
  const close = () => setSheet(null);
  const setProfile = (data: Profile) => queries.setQueryData(['profile'], data);
  const photo = useSend(async (a, action: 'change' | 'remove') => {
    if (action === 'remove') return setProfile(await a.del<Profile>('/v1/me/avatar'));
    const [picked] = await pickImages(1);
    if (picked) setProfile(await a.post<Profile>('/v1/me/avatar', uploadForm(picked.upload)));
  }, []);
  const exporting = useSend(async (a, _: void) => {
    const text = await (await a.raw('GET', '/v1/me/export')).text();
    // iOS shares the file itself; Android's share sheet takes text only.
    if (Platform.OS === 'ios') {
      const file = new File(Paths.cache, 'whsto-ai-data.json');
      file.write(text);
      await Share.share({ url: file.uri });
    } else await Share.share({ message: text, title: 'whsto-ai-data.json' });
  }, []);
  const signOut = async () => {
    await forgetDevice(api);
    await supabase().auth.signOut({ scope: 'local' });
  };
  const [username, setUsername] = useState(profile.username ?? '');
  const toggled = (key: Flag) => (update.isPending ? (update.variables[key] ?? profile[key]) : profile[key]);
  return (
    <>
      <Section title={t('settings.account')}>
        <Row>
          {profile.avatar_url ? <Image accessibilityLabel={t('settings.photo')} source={{ uri: profile.avatar_url }} style={{ width: 76, height: 76, borderRadius: 38 }} />
            : <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: p.raised, alignItems: 'center', justifyContent: 'center' }}><Txt v="display">{(profile.display_name.trim()[0] ?? 'W').toUpperCase()}</Txt></View>}
          <Btn icon={Upload} title={t('settings.photo_change')} busy={photo.isPending} onPress={() => photo.mutate('change', { onError: toast.error })} />
          {profile.avatar_url ? <Btn variant="plain" title={t('settings.photo_remove')} disabled={photo.isPending} onPress={() => photo.mutate('remove', { onError: toast.error })} /> : null}
        </Row>
        <Input label={t('auth.name')} autoComplete="name" maxLength={80} value={name} onChangeText={setName} />
        {name.trim() !== profile.display_name ? <Btn title={t('common.save')} busy={update.isPending} onPress={() => update.mutate({ display_name: name }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error })} /> : null}
        <Input label={t('profile.username')} hint={t('profile.username_hint')} autoCapitalize="none" autoCorrect={false} maxLength={20} value={username} onChangeText={(x) => setUsername(x.toLowerCase())} />
        {username !== (profile.username ?? '') ? <Btn title={t('common.save')} busy={update.isPending} disabled={username !== '' && !USERNAME.test(username)} onPress={() => update.mutate({ username: username || null }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error })} /> : null}
        <View><Txt w={500}>{t('auth.email')}</Txt><Txt c="muted">{profile.email}</Txt></View>
        <Btn title={t('settings.email_change')} onPress={() => setSheet('email')} />
      </Section>
      <Section title={t('settings.appearance')}>
        <Choice label={t('settings.theme')} value={theme} onChange={(value) => { setTheme(value); update.mutate({ theme: value }, { onError: toast.error }); }} options={(['dark', 'light', 'system'] as const).map((value) => ({ value, label: t(`settings.theme_${value}`) }))} />
        <SavedLanguage current={locale} />
        <Toggle label={t('mascot.show')} value={mascot} onChange={setMascot} />
        <Txt v="caption" c="muted">{t('mascot.show_hint')}</Txt>
        {mascot ? <Choice label={t('reaction.sound')} value={reactionSound} onChange={setReactionSound} options={REACTION_SOUNDS.map((value) => ({ value, label: t(`reaction.sound_${value}`) }))} /> : null}
      </Section>
      <Section title={t('notifications.kinds')}>
        <Toggle label={t('settings.notifications')} value={toggled('notifications_enabled')} onChange={(v) => update.mutate({ notifications_enabled: v }, { onError: toast.error })} />
        <Toggle label={t('notifications.creations')} value={toggled('notify_creations')} onChange={(v) => update.mutate({ notify_creations: v }, { onError: toast.error })} />
        <Toggle label={t('notifications.account')} value={toggled('notify_account')} onChange={(v) => update.mutate({ notify_account: v }, { onError: toast.error })} />
        <Toggle label={t('notifications.news')} value={toggled('notify_news')} onChange={(v) => update.mutate({ notify_news: v }, { onError: toast.error })} />
        <Toggle label={t('notifications.promos')} value={toggled('notify_promos')} onChange={(v) => update.mutate({ notify_promos: v }, { onError: toast.error })} />
        <Txt v="caption" c="muted">{`${t('notifications.promos_hint')} ${t('notifications.always')}`}</Txt>
      </Section>
      <Section title={t('nav.memory')}>
        <Toggle label={t('memory.enable')} value={toggled('memory_enabled')} onChange={(v) => update.mutate({ memory_enabled: v }, { onError: toast.error })} />
      </Section>
      <GitHubSection wrap={Section} />
      <Section title={t('settings.privacy')}>
        <Txt c="muted">{t('settings.privacy_body')}</Txt>
        <Btn icon={Download} title={t('settings.export')} busy={exporting.isPending} onPress={() => exporting.mutate(undefined, { onError: toast.error })} />
      </Section>
      <Section title={t('settings.security')}>
        <Btn title={t('settings.password_change')} onPress={() => setSheet('password')} />
        <Sessions />
      </Section>
      <View style={{ gap: 14 }}>
        <Txt v="lead" w={600}>{t('settings.about')}</Txt>
        <View><Txt>{join('WHSTO AI', t('settings.version', { v: Constants.expoConfig?.version ?? '' }))}</Txt><Txt c="muted">{t('app.tagline')}</Txt></View>
        <Btn icon={LogOut} title={t('auth.logout')} onPress={() => void signOut()} />
        <Btn variant="danger" icon={Trash2} title={t('settings.delete')} onPress={() => setSheet('delete')} />
      </View>
      {sheet === 'email' ? <EmailSheet onClose={close} /> : sheet === 'password' ? <PasswordSheet onClose={close} /> : sheet === 'delete' ? <DeleteSheet onClose={close} onDeleted={signOut} /> : null}
    </>
  );
}
/** Saves to the account before the app restarts to change direction. */
function SavedLanguage({ current }: { current: string }) {
  const { t, setLocale } = useUi();
  const toast = useToast();
  const update = useUpdateProfile();
  return <LanguageChoice label={t('settings.language')} onPick={(locale) => { if (locale !== current) update.mutate({ locale }, { onSuccess: () => setLocale(locale), onError: toast.error }); }} />;
}
function Sessions() {
  const { t, locale } = useUi();
  const toast = useToast();
  const sessions = useSessions();
  const revoke = useRemove('me/sessions');
  return (
    <View>
      <Txt w={600}>{t('settings.sessions')}</Txt>
      <QueryView query={sessions} rows={2}>
        {(list) => list.map((s, i) => (
          <Item key={s.id} last={i === list.length - 1}>
            <View style={{ flex: 1 }}><Txt numberOfLines={1}>{s.user_agent?.split('/')[0] ?? t('settings.session_unknown')}</Txt><Txt v="caption" c={s.is_current ? 'success' : 'muted'}>{s.is_current ? t('settings.session_current') : t('settings.session_active', { time: formatMoment(s.last_active_at, locale) })}</Txt></View>
            {!s.is_current ? <Btn title={t('settings.session_revoke')} busy={revoke.isPending && revoke.variables === s.id} onPress={() => revoke.mutate(s.id, { onError: toast.error })} /> : null}
          </Item>
        ))}
      </QueryView>
    </View>
  );
}
function EmailSheet({ onClose }: { onClose: () => void }) {
  const { t } = useUi();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error: failed } = await supabase().auth.updateUser({ email });
    setBusy(false);
    if (failed) return setError(authErrorKey(failed));
    toast.ok(t('settings.email_sent'));
    onClose();
  };
  return <Sheet title={t('settings.email_change')} onClose={onClose}><EmailField value={email} onChange={setEmail} />{error ? <Txt c="danger">{t(error)}</Txt> : null}<SheetActions onClose={onClose} busy={busy} disabled={!email} onSave={() => void save()} /></Sheet>;
}
function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { t } = useUi();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error: failed } = await supabase().auth.updateUser({ password: next, current_password: current });
    // A changed password should end access everywhere it was used.
    if (!failed) await supabase().auth.signOut({ scope: 'others' });
    setBusy(false);
    if (failed) return setError(/current_password/.test(failed.code ?? '') ? 'error.password' : authErrorKey(failed));
    toast.ok(t('auth.reset_done'));
    onClose();
  };
  return (
    <Sheet title={t('settings.password_change')} onClose={onClose}>
      <PasswordField label={t('settings.current_password')} value={current} onChange={setCurrent} /><PasswordField fresh label={t('auth.new_password')} value={next} onChange={setNext} />
      {error ? <Txt c="danger">{t(error)}</Txt> : null}<SheetActions onClose={onClose} busy={busy} disabled={!current || next.length < 8} onSave={() => void save()} />
    </Sheet>
  );
}
function DeleteSheet({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => Promise<void> }) {
  const { t } = useUi();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const remove = useSend((api, value: string) => api.del('/v1/me', { password: value }), []);
  return (
    <Sheet title={t('settings.delete_title')} onClose={onClose}>
      <Txt c="muted">{t('settings.delete_body')}</Txt><PasswordField label={t('auth.password')} value={password} onChange={setPassword} />
      {remove.error ? <Txt c="danger">{t(errorKey(remove.error))}</Txt> : null}
      <Btn variant="danger" title={t('settings.delete')} busy={remove.isPending} disabled={!password} onPress={() => remove.mutate(password, { onSuccess: () => { toast.ok(t('settings.delete_done')); void onDeleted(); } })} />
      <Btn title={t('common.cancel')} onPress={onClose} />
    </Sheet>
  );
}
