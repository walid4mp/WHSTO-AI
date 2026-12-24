'use client';
import Link from 'next/link';
import { useState } from 'react';
import { AuthFrame, CodeStep, EmailInput, FormError, PasswordInput, useAuthCall, useRedirectHome } from '@/components/auth';
import { Button, Field } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

export default function LoginPage() {
  const { t } = usePreferences();
  useRedirectHome();
  const call = useAuthCall();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const submit = async () => {
    const failed = await call.run(() => supabase().auth.signInWithPassword({ email, password }));
    if (failed?.code === 'email_not_confirmed') {
      await supabase().auth.resend({ email, type: 'signup' });
      setUnconfirmed(true);
    }
  };
  if (unconfirmed) return <AuthFrame title={t('auth.verify_title')} body={t('auth.verify_body', { email })}><CodeStep email={email} type="signup" onVerified={() => {}} /></AuthFrame>;
  return (
    <AuthFrame title={t('auth.login_title')}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label={t('auth.email')}><EmailInput value={email} onChange={setEmail} /></Field>
        <Field label={t('auth.password')}><PasswordInput autoComplete="current-password" value={password} onChange={setPassword} /></Field>
        <FormError message={call.error} />
        <Button variant="primary" type="submit" busy={call.busy}>{t('auth.login')}</Button>
      </form>
      <Link href="/forgot">{t('auth.forgot')}</Link>
      <p className="muted">{t('auth.no_account')} <Link href="/signup">{t('auth.signup')}</Link></p>
    </AuthFrame>
  );
}
