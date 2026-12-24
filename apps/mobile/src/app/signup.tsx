import { router } from 'expo-router';
import { useState } from 'react';
import { AuthScreen, CodeStep, EmailField, FormError, PasswordField, useAuthCall } from '@/components/auth';
import { Btn, Input, LinkText } from '@/components/ui';
import { useUi } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';

export default function Signup() {
  const { t, locale } = useUi();
  const call = useAuthCall();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const submit = async () => {
    const failed = await call.run(async () => {
      const { data, error } = await supabase().auth.signUp({ email, password, options: { data: { display_name: name.trim(), locale } } });
      // For an address already in use the service answers without an identity instead of failing.
      return { error: error ?? (data.user?.identities?.length === 0 ? { code: 'user_already_exists' } : null) };
    });
    if (!failed) setSent(true);
  };
  if (sent) return <AuthScreen title={t('auth.verify_title')} body={t('auth.verify_body', { email })}><CodeStep email={email} type="signup" /></AuthScreen>;
  return (
    <AuthScreen title={t('auth.signup_title')} body={t('auth.signup_body')}>
      <Input label={t('auth.name')} autoComplete="name" maxLength={80} value={name} onChangeText={setName} />
      <EmailField value={email} onChange={setEmail} />
      <PasswordField fresh label={t('auth.password')} value={password} onChange={setPassword} />
      <FormError message={call.error} />
      <Btn variant="primary" title={t('auth.signup')} busy={call.busy} disabled={!name.trim() || !email || password.length < 8} onPress={() => void submit()} />
      <LinkText title={t('onboarding.have_account')} onPress={() => router.replace('/login')} />
    </AuthScreen>
  );
}
