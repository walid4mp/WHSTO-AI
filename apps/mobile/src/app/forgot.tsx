import { router } from 'expo-router';
import { useState } from 'react';
import { AuthScreen, CodeStep, EmailField, FormError, PasswordField, useAuthCall } from '@/components/auth';
import { Btn, LinkText, useToast } from '@/components/ui';
import { useUi } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

export default function Forgot() {
  const { t } = useUi();
  const toast = useToast();
  const call = useAuthCall();
  const [step, setStep] = useState<'email' | 'code' | 'new'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const save = async () => {
    if (await call.run(() => supabase().auth.updateUser({ password }))) return;
    await supabase().auth.signOut({ scope: 'others' });
    toast.ok(t('auth.reset_done'));
    router.replace('/home');
  };
  if (step === 'new') {
    return (
      <AuthScreen title={t('auth.reset_title')}>
        <PasswordField fresh label={t('auth.new_password')} value={password} onChange={setPassword} />
        <FormError message={call.error} />
        <Btn variant="primary" title={t('common.save')} busy={call.busy} disabled={password.length < 8} onPress={() => void save()} />
      </AuthScreen>
    );
  }
  if (step === 'code') return <AuthScreen title={t('auth.verify_title')} body={t('auth.verify_body', { email })}><CodeStep email={email} type="recovery" onVerified={() => setStep('new')} /></AuthScreen>;
  return (
    <AuthScreen title={t('auth.forgot_title')} body={t('auth.forgot_body')}>
      <EmailField value={email} onChange={setEmail} />
      <FormError message={call.error} />
      <Btn variant="primary" title={t('auth.send_code')} busy={call.busy} disabled={!email} onPress={() => void call.run(() => supabase().auth.resetPasswordForEmail(email)).then((failed) => { if (!failed) setStep('code'); })} />
      <LinkText title={t('common.back')} onPress={() => router.back()} />
    </AuthScreen>
  );
}
