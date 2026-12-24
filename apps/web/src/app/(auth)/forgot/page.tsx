'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthFrame, CodeStep, EmailInput, FormError, PasswordInput, sendRecovery, useAuthCall } from '@/components/auth';
import { Splash } from '@/components/brand';
import { Button, Field, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';
import { useSession } from '@/lib/providers';
import { supabase } from '@/lib/supabase';

export default function ForgotPage() {
  const { t } = usePreferences();
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const call = useAuthCall();
  // The link in the email lands here with ?step=new and a session.
  const [fromLink] = useState(() => new URLSearchParams(location.search).get('step') === 'new');
  const [step, setStep] = useState<'email' | 'code' | 'new'>(fromLink ? 'new' : 'email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  if (step === 'new' && session === undefined) return <Splash />;
  if (step === 'new' && session) {
    return (
      <AuthFrame title={t('auth.reset_title')}>
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          void call.run(() => supabase().auth.updateUser({ password })).then(async (failed) => {
            if (failed) return;
            await supabase().auth.signOut({ scope: 'others' });
            toast.ok(t('auth.reset_done'));
            router.replace('/home');
          });
        }}>
          <Field label={t('auth.new_password')} hint={t('auth.password_hint')}><PasswordInput autoComplete="new-password" value={password} onChange={setPassword} /></Field>
          <FormError message={call.error} />
          <Button variant="primary" type="submit" busy={call.busy}>{t('common.save')}</Button>
        </form>
      </AuthFrame>
    );
  }
  if (step === 'code') return <AuthFrame title={t('auth.verify_title')} body={t('auth.verify_body', { email })}><CodeStep email={email} type="recovery" onVerified={() => setStep('new')} /></AuthFrame>;
  return (
    <AuthFrame title={t('auth.forgot_title')} body={t('auth.forgot_body')}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void call.run(() => sendRecovery(email)).then((failed) => { if (!failed) setStep('code'); }); }}>
        <Field label={t('auth.email')}><EmailInput value={email} onChange={setEmail} /></Field>
        <FormError message={call.error ?? (step === 'new' ? 'auth.error.code' : null)} />
        <Button variant="primary" type="submit" busy={call.busy}>{t('auth.send_code')}</Button>
      </form>
      <Link href="/login">{t('common.back')}</Link>
    </AuthFrame>
  );
}
