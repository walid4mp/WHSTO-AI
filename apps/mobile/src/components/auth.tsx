import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { authErrorKey, LOCALES, localeNames, type Locale, type MessageKey } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import { supabase } from '@/lib/supabase';
import { Wordmark } from './brand';
import { Eye, EyeOff } from './icons';
import { Btn, Choice, IconBtn, Input, LinkText, Screen, Txt, useToast } from './ui';

export function LanguageChoice({ label, onPick }: { label?: string; onPick?: (locale: Locale) => void }) {
  const { locale, setLocale } = useUi();
  return <Choice<Locale> {...(label ? { label } : {})} value={locale} onChange={onPick ?? setLocale} options={LOCALES.map((value) => ({ value, label: localeNames[value] }))} />;
}
export function AuthScreen({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <Screen>
      <Wordmark />
      <View style={{ flex: 1, justifyContent: 'center', gap: 22, width: '100%', maxWidth: 440, alignSelf: 'center', paddingVertical: 24 }}>
        <View style={{ gap: 4 }}><Txt v="display" accessibilityRole="header">{title}</Txt>{body ? <Txt c="muted">{body}</Txt> : null}</View>
        {children}
      </View>
      <LanguageChoice />
    </Screen>
  );
}
export function PasswordField({ label, value, onChange, fresh }: { label: string; value: string; onChange: (value: string) => void; fresh?: boolean }) {
  const { t } = useUi();
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <Input label={label} hint={fresh ? t('auth.password_hint') : undefined} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} maxLength={72}
        autoComplete={fresh ? 'new-password' : 'current-password'} textContentType={fresh ? 'newPassword' : 'password'} value={value} onChangeText={onChange} style={{ paddingRight: 52 }} />
      <View style={{ position: 'absolute', right: 4, top: 35 }}><IconBtn label={t(visible ? 'auth.hide_password' : 'auth.show_password')} icon={visible ? EyeOff : Eye} onPress={() => setVisible(!visible)} /></View>
    </View>
  );
}
export function EmailField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useUi();
  return <Input label={t('auth.email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" value={value} onChangeText={(v) => onChange(v.trim())} />;
}
export const FormError = ({ message }: { message: MessageKey | null }) => {
  const { t } = useUi();
  return message ? <Txt c="danger" accessibilityLiveRegion="polite">{t(message)}</Txt> : null;
};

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
  return { busy, error, run };
}

/** The 6-digit code step shared by sign-up and password reset. */
export function CodeStep({ email, type, onVerified }: { email: string; type: 'signup' | 'recovery'; onVerified?: () => void }) {
  const { t } = useUi();
  const toast = useToast();
  const [code, setCode] = useState('');
  const call = useAuthCall();
  const verify = async (token: string) => {
    if (await call.run(() => supabase().auth.verifyOtp({ email, token, type }))) setCode('');
    else onVerified?.();
  };
  const resend = async () => {
    const failed = await call.run(() => (type === 'signup' ? supabase().auth.resend({ email, type }) : supabase().auth.resetPasswordForEmail(email)));
    if (!failed) toast.ok(t('auth.resent'));
  };
  return (
    <>
      <Input label={t('auth.code')} autoFocus keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} value={code}
        style={{ fontSize: 26, letterSpacing: 10, textAlign: 'center', fontFamily: 'IBMPlexSans_600SemiBold' }}
        onChangeText={(value) => {
          const digits = value.replace(/\D/g, '');
          setCode(digits);
          if (digits.length === 6 && !call.busy) void verify(digits);
        }} />
      <FormError message={call.error} />
      <Btn variant="primary" title={t('auth.verify')} busy={call.busy} disabled={code.length !== 6} onPress={() => void verify(code)} />
      <LinkText title={t('auth.resend')} onPress={() => void resend()} />
    </>
  );
}
