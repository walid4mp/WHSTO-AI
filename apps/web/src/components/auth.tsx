'use client';
import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { authErrorKey, LOCALES, localeNames, type Locale, type MessageKey } from '@whsto/core';
import { pageUrl } from '@/lib/base';
import { usePreferences } from '@/lib/preferences';
import { useSession } from '@/lib/providers';
import { supabase } from '@/lib/supabase';
import { Wordmark } from './brand';
import { Button, Field, IconButton, useToast } from './ui';

export function LanguagePicker() {
  const { t, locale, setLocale } = usePreferences();
  return (
    <select className="input language" aria-label={t('settings.language')} value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
      {LOCALES.map((l) => <option key={l} value={l}>{localeNames[l]}</option>)}
    </select>
  );
}
export function AuthFrame({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <div className="auth">
      <header><Link href="/welcome"><Wordmark /></Link><LanguagePicker /></header>
      <main className="auth-body">
        <div><h1>{title}</h1>{body ? <p className="muted" style={{ marginBlockStart: 6 }}>{body}</p> : null}</div>
        {children}
      </main>
    </div>
  );
}

/** Sends people who are already signed in to the app. */
export function useRedirectHome(enabled = true) {
  const session = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session && enabled) router.replace('/home');
  }, [session, enabled, router]);
}

type InputProps = { value: string; onChange: (value: string) => void; autoComplete: string };
export function PasswordInput({ value, onChange, autoComplete, ...field }: InputProps) {
  const { t } = usePreferences();
  const [visible, setVisible] = useState(false);
  return (
    <div className="password">
      <input {...field} className="input" dir="ltr" required type={visible ? 'text' : 'password'} minLength={autoComplete === 'new-password' ? 8 : 1} maxLength={72}
        autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} />
      <IconButton label={t(visible ? 'auth.hide_password' : 'auth.show_password')} icon={visible ? EyeOff : Eye} onClick={() => setVisible(!visible)} />
    </div>
  );
}
export function EmailInput({ value, onChange, ...field }: Omit<InputProps, 'autoComplete'>) {
  return <input {...field} className="input" dir="ltr" type="email" inputMode="email" autoComplete="email" required value={value} onChange={(e) => onChange(e.target.value)} />;
}

/** Runs one sign-in call at a time and turns its failure into a readable message. */
export function useAuthCall() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const run = async (call: () => Promise<{ error: { code?: string | undefined } | null }>): Promise<{ code?: string | undefined } | null> => {
    setBusy(true);
    setError(null);
    try {
      const { error: failed } = await call();
      if (failed) setError(authErrorKey(failed));
      return failed;
    } catch {
      setError('auth.error.other');
      return {};
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}
export function FormError({ message }: { message: MessageKey | null }) {
  const { t } = usePreferences();
  return message ? <p className="field-error" role="alert">{t(message)}</p> : null;
}

/** The 6-digit code step shared by sign-up and password reset. */
export function CodeStep({ email, type, onVerified }: { email: string; type: 'signup' | 'recovery'; onVerified: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const [code, setCode] = useState('');
  const call = useAuthCall();
  const verify = async (token: string) => {
    if (!await call.run(() => supabase().auth.verifyOtp({ email, token, type }))) onVerified();
    else setCode('');
  };
  const resend = async () => {
    const failed = await call.run(() => (type === 'signup' ? supabase().auth.resend({ email, type }) : sendRecovery(email)));
    if (!failed) toast.ok(t('auth.resent'));
  };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void verify(code); }}>
      <Field label={t('auth.code')}>
        <input className="input code-input" inputMode="numeric" autoComplete="one-time-code" autoFocus required pattern="\d{6}" maxLength={6} value={code}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '');
            setCode(digits);
            if (digits.length === 6 && !call.busy) void verify(digits);
          }} />
      </Field>
      <FormError message={call.error} />
      <Button variant="primary" type="submit" busy={call.busy} disabled={code.length !== 6}>{t('auth.verify')}</Button>
      <button type="button" className="link-button" disabled={call.busy} onClick={() => void resend()}>{t('auth.resend')}</button>
    </form>
  );
}
export const sendRecovery = (email: string) =>
  supabase().auth.resetPasswordForEmail(email, { redirectTo: pageUrl('/forgot?step=new') });
