'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Download, LogOut, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { authErrorKey, errorKey, formatMoment, IMAGE_ACCEPT, LOCALES, localeNames, USERNAME, type Locale, type MessageKey, type Profile } from '@whsto/core';
import { uploadForm, useApi, useProfile, useRemove, useSend, useSessions, useUpdateProfile } from '@whsto/core/react';
import { PasswordInput } from '@/components/auth';
import { GitHubSection } from '@/components/github';
import { Avatar } from '@/components/shell';
import { Button, Dialog, Field, PageHeader, QueryView, Segmented, Switch, useToast } from '@/components/ui';
import { pageUrl } from '@/lib/base';
import { prepareFile, saveBlob } from '@/lib/browser';
import { REACTION_SOUNDS, usePreferences } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

function deviceName(agent: string | null): string | null {
  if (!agent) return null;
  const app = /Edg/.exec(agent) ? 'Edge' : /OPR/.exec(agent) ? 'Opera' : /Firefox/.exec(agent) ? 'Firefox' : /Chrome/.exec(agent) ? 'Chrome' : /Safari/.exec(agent) ? 'Safari' : /okhttp|Expo|CFNetwork/i.exec(agent) ? 'WHSTO AI' : null;
  const system = /iPhone|iPad|CFNetwork/.exec(agent) ? 'iOS' : /Android|okhttp/.exec(agent) ? 'Android' : /Windows/.exec(agent) ? 'Windows' : /Mac OS/.exec(agent) ? 'macOS' : /Linux/.exec(agent) ? 'Linux' : null;
  return [app, system].filter(Boolean).join(', ') || null;
}

export default function SettingsPage() {
  const { t } = usePreferences();
  const profile = useProfile();
  return (
    <div className="content">
      <PageHeader title={t('nav.settings')} />
      <QueryView query={profile} rows={8}>{(data) => <Sections profile={data} />}</QueryView>
    </div>
  );
}

type Flag = 'notifications_enabled' | 'memory_enabled' | 'notify_creations' | 'notify_account' | 'notify_news' | 'notify_promos';

function Sections({ profile }: { profile: Profile }) {
  const { t, locale, theme, setLocale, setTheme, mascot, setMascot, reactionSound, setReactionSound } = usePreferences();
  const api = useApi();
  const toast = useToast();
  const queries = useQueryClient();
  const update = useUpdateProfile();
  const [name, setName] = useState(profile.display_name);
  const [dialog, setDialog] = useState<'email' | 'password' | 'delete' | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const setProfile = (data: Profile) => queries.setQueryData(['profile'], data);
  const photo = useSend(async (a, file: File | null) =>
    setProfile(file ? await a.post<Profile>('/v1/me/avatar', uploadForm(await prepareFile(file))) : await a.del<Profile>('/v1/me/avatar')), []);
  const exporting = useSend(async () => saveBlob(await (await api.raw('GET', '/v1/me/export')).blob(), 'whsto-ai-data.json'), []);
  const [username, setUsername] = useState(profile.username ?? '');
  const change = (body: Partial<Pick<Profile, 'locale' | 'theme' | Flag>>) => update.mutate(body, { onError: toast.error });
  const toggled = (key: Flag) => (update.isPending ? (update.variables[key] ?? profile[key]) : profile[key]);

  return (
    <>
      <section className="settings-section">
        <h2>{t('settings.account')}</h2>
        <div className="row">
          <Avatar large name={profile.display_name} url={profile.avatar_url} />
          <Button icon={Upload} busy={photo.isPending} onClick={() => picker.current?.click()}>{t('settings.photo_change')}</Button>
          {profile.avatar_url ? <Button variant="plain" disabled={photo.isPending} onClick={() => photo.mutate(null, { onError: toast.error })}>{t('settings.photo_remove')}</Button> : null}
          <input ref={picker} type="file" hidden accept={IMAGE_ACCEPT} aria-label={t('settings.photo')} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) photo.mutate(file, { onError: toast.error });
          }} />
        </div>
        <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); update.mutate({ display_name: name }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error }); }}>
          <div className="grow"><Field label={t('auth.name')}><input className="input" dir={name ? 'auto' : undefined} autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
          <Button type="submit" disabled={name.trim() === profile.display_name}>{t('common.save')}</Button>
        </form>
        <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); update.mutate({ username: username.trim() || null }, { onSuccess: () => toast.ok(t('common.saved')), onError: toast.error }); }}>
          <div className="grow"><Field label={t('profile.username')} hint={t('profile.username_hint')}><input className="input" dir="ltr" autoCapitalize="none" autoComplete="username" spellCheck={false} maxLength={20} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} /></Field></div>
          <Button type="submit" disabled={username === (profile.username ?? '') || (username !== '' && !USERNAME.test(username))}>{t('common.save')}</Button>
        </form>
        <div className="setting"><div><h3>{t('auth.email')}</h3><p className="muted" dir="ltr">{profile.email}</p></div><Button onClick={() => setDialog('email')}>{t('settings.email_change')}</Button></div>
      </section>

      <section className="settings-section">
        <h2>{t('settings.appearance')}</h2>
        <div className="setting"><span>{t('settings.theme')}</span>
          <Segmented label={t('settings.theme')} value={theme} onChange={(value) => { setTheme(value); change({ theme: value }); }}
            options={(['dark', 'light', 'system'] as const).map((value) => ({ value, label: t(`settings.theme_${value}`) }))} />
        </div>
        <div className="setting"><span>{t('settings.language')}</span>
          <Segmented<Locale> label={t('settings.language')} value={locale} onChange={(value) => { setLocale(value); change({ locale: value }); }}
            options={LOCALES.map((value) => ({ value, label: localeNames[value] }))} />
        </div>
        <Switch label={t('mascot.show')} checked={mascot} onChange={setMascot} />
        <p className="muted">{t('mascot.show_hint')}</p>
        {mascot ? (
          <div className="setting"><span>{t('reaction.sound')}</span>
            <Segmented label={t('reaction.sound')} value={reactionSound} onChange={setReactionSound}
              options={REACTION_SOUNDS.map((value) => ({ value, label: t(`reaction.sound_${value}`) }))} />
          </div>
        ) : null}
      </section>

      <section className="settings-section">
        <h2>{t('notifications.kinds')}</h2>
        <Switch label={t('settings.notifications')} checked={toggled('notifications_enabled')} onChange={(v) => change({ notifications_enabled: v })} />
        <Switch label={t('notifications.creations')} checked={toggled('notify_creations')} onChange={(v) => change({ notify_creations: v })} />
        <Switch label={t('notifications.account')} checked={toggled('notify_account')} onChange={(v) => change({ notify_account: v })} />
        <Switch label={t('notifications.news')} checked={toggled('notify_news')} onChange={(v) => change({ notify_news: v })} />
        <Switch label={t('notifications.promos')} checked={toggled('notify_promos')} onChange={(v) => change({ notify_promos: v })} />
        <p className="muted">{t('notifications.promos_hint')} {t('notifications.always')}</p>
      </section>

      <section className="settings-section">
        <h2>{t('nav.memory')}</h2>
        <Switch label={t('memory.enable')} checked={toggled('memory_enabled')} onChange={(v) => change({ memory_enabled: v })} />
      </section>

      <GitHubSection />

      <section className="settings-section">
        <h2>{t('settings.privacy')}</h2>
        <p className="muted" style={{ maxInlineSize: '68ch' }}>{t('settings.privacy_body')}</p>
        <div><Button icon={Download} busy={exporting.isPending} onClick={() => exporting.mutate(undefined, { onError: toast.error })}>{t('settings.export')}</Button></div>
      </section>

      <section className="settings-section">
        <h2>{t('settings.security')}</h2>
        <div className="setting"><span>{t('auth.password')}</span><Button onClick={() => setDialog('password')}>{t('settings.password_change')}</Button></div>
        <Sessions />
      </section>

      <section className="settings-section">
        <h2>{t('settings.about')}</h2>
        <p>WHSTO AI, {t('settings.version', { v: '0.2.0' })}</p>
        <p className="muted">{t('app.tagline')}</p>
        <div className="row">
          <Button icon={LogOut} onClick={() => void supabase().auth.signOut({ scope: 'local' })}>{t('auth.logout')}</Button>
          <Button variant="danger" icon={Trash2} onClick={() => setDialog('delete')}>{t('settings.delete')}</Button>
        </div>
      </section>
      {dialog === 'email' ? <EmailDialog onClose={() => setDialog(null)} /> : null}
      {dialog === 'password' ? <PasswordDialog onClose={() => setDialog(null)} /> : null}
      {dialog === 'delete' ? <DeleteDialog onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function Sessions() {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const sessions = useSessions();
  const revoke = useRemove('me/sessions');
  const others = useSend(async () => {
    const { error } = await supabase().auth.signOut({ scope: 'others' });
    if (error) throw error;
  }, ['sessions']);
  return (
    <div>
      <h3>{t('settings.sessions')}</h3>
      <QueryView query={sessions} rows={2}>
        {(list) => (
          <>
            <ul className="list">
              {list.map((s) => (
                <li key={s.id}>
                  <div className="grow"><div>{deviceName(s.user_agent) ?? t('settings.session_unknown')}</div>
                    <span className={s.is_current ? 'tag tag-ok' : 'tag'}>{s.is_current ? t('settings.session_current') : t('settings.session_active', { time: formatMoment(s.last_active_at, locale) })}</span></div>
                  {!s.is_current ? <Button busy={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id, { onError: toast.error })}>{t('settings.session_revoke')}</Button> : null}
                </li>
              ))}
            </ul>
            {list.length > 1 ? <Button busy={others.isPending} onClick={() => others.mutate(undefined, { onError: toast.error })}>{t('auth.logout_all')}</Button> : null}
          </>
        )}
      </QueryView>
    </div>
  );
}

function FormDialog({ title, body, error, busy, action, danger, onSubmit, onClose, children }: {
  title: string; body?: string; error: MessageKey | null; busy: boolean; action: string; danger?: boolean;
  onSubmit: () => void; onClose: () => void; children: React.ReactNode;
}) {
  const { t } = usePreferences();
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        {body ? <p className="muted">{body}</p> : null}
        {children}
        {error ? <p className="field-error" role="alert">{t(error)}</p> : null}
        <footer className="dialog-actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant={danger ? 'danger' : 'primary'} type="submit" busy={busy}>{action}</Button>
        </footer>
      </form>
    </Dialog>
  );
}
function EmailDialog({ onClose }: { onClose: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const { error: failed } = await supabase().auth.updateUser({ email }, { emailRedirectTo: pageUrl('/auth/callback') });
    setBusy(false);
    if (failed) return setError(authErrorKey(failed));
    toast.ok(t('settings.email_sent'));
    onClose();
  };
  return (
    <FormDialog title={t('settings.email_change')} error={error} busy={busy} action={t('common.save')} onSubmit={() => void submit()} onClose={onClose}>
      <Field label={t('auth.email')}><input className="input" type="email" dir="ltr" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
    </FormDialog>
  );
}
function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const queries = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const { error: failed } = await supabase().auth.updateUser({ password: next, current_password: current });
    // A changed password should end access everywhere it was used.
    if (!failed) await supabase().auth.signOut({ scope: 'others' });
    setBusy(false);
    if (failed) return setError(/current_password/.test(failed.code ?? '') ? 'error.password' : authErrorKey(failed));
    void queries.invalidateQueries({ queryKey: ['sessions'] });
    toast.ok(t('auth.reset_done'));
    onClose();
  };
  return (
    <FormDialog title={t('settings.password_change')} error={error} busy={busy} action={t('common.save')} onSubmit={() => void submit()} onClose={onClose}>
      <Field label={t('settings.current_password')}><PasswordInput autoComplete="current-password" value={current} onChange={setCurrent} /></Field>
      <Field label={t('auth.new_password')} hint={t('auth.password_hint')}><PasswordInput autoComplete="new-password" value={next} onChange={setNext} /></Field>
    </FormDialog>
  );
}
function DeleteDialog({ onClose }: { onClose: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const remove = useSend((api, value: string) => api.del('/v1/me', { password: value }), []);
  return (
    <FormDialog danger title={t('settings.delete_title')} body={t('settings.delete_body')} error={remove.error ? errorKey(remove.error) : null} busy={remove.isPending} action={t('settings.delete')} onClose={onClose}
      onSubmit={() => remove.mutate(password, { onSuccess: () => { toast.ok(t('settings.delete_done')); void supabase().auth.signOut({ scope: 'local' }); } })}>
      <Field label={t('auth.password')}><PasswordInput autoComplete="current-password" value={password} onChange={setPassword} /></Field>
    </FormDialog>
  );
}
