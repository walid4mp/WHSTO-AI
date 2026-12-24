'use client';
import Link from 'next/link';
import { useState } from 'react';
import { AuthFrame, CodeStep, EmailInput, FormError, PasswordInput, useAuthCall, useRedirectHome } from '@/components/auth';
import { Button, Field } from '@/components/ui';
import { pageUrl } from '@/lib/base';
import { usePreferences } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

export default function SignupPage() {
  const { t, locale } = usePreferences();
  useRedirectHome();
  const call = useAuthCall();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const submit = async () => {
    const failed = await call.run(async () => {
      const { data, error } = await supabase().auth.signUp({
        email, password, options: { data: { display_name: name.trim(), locale }, emailRedirectTo: pageUrl('/auth/callback') },
      });
      // For an address already in use the service answers without an identity instead of failing.
      return { error: error ?? (data.user?.identities?.length === 0 ? { code: 'user_already_exists' } : null) };
    });
    if (!failed) setSent(true);
  };
  if (sent) return <AuthFrame title={t('auth.verify_title')} body={t('auth.verify_body', { email })}><CodeStep email={email} type="signup" onVerified={() => {}} /></AuthFrame>;
  return (
    <AuthFrame title={t('auth.signup_title')} body={t('auth.signup_body')}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label={t('auth.name')}><input className="input" dir={name ? 'auto' : undefined} autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('auth.email')}><EmailInput value={email} onChange={setEmail} /></Field>
        <Field label={t('auth.password')} hint={t('auth.password_hint')}><PasswordInput autoComplete="new-password" value={password} onChange={setPassword} /></Field>
        <FormError message={call.error} />
        <Button variant="primary" type="submit" busy={call.busy}>{t('auth.signup')}</Button>
      </form>
      <p className="muted"><Link href="/login">{t('onboarding.have_account')}</Link></p>
    </AuthFrame>
  );
}
