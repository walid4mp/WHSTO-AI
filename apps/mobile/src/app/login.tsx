import { router } from 'expo-router';
import { useState } from 'react';
import { AuthScreen, CodeStep, EmailField, FormError, PasswordField, useAuthCall } from '@/components/auth';
import { Btn, LinkText } from '@/components/ui';
import { useUi } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

export default function Login() {
  const { t } = useUi();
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
  if (unconfirmed) return <AuthScreen title={t('auth.verify_title')} body={t('auth.verify_body', { email })}><CodeStep email={email} type="signup" /></AuthScreen>;
  return (
    <AuthScreen title={t('auth.login_title')}>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField label={t('auth.password')} value={password} onChange={setPassword} />
      <FormError message={call.error} />
      <Btn variant="primary" title={t('auth.login')} busy={call.busy} disabled={!email || !password} onPress={() => void submit()} />
      <LinkText title={t('auth.forgot')} onPress={() => router.push('/forgot')} />
      <LinkText title={t('auth.signup')} onPress={() => router.replace('/signup')} />
    </AuthScreen>
  );
}
