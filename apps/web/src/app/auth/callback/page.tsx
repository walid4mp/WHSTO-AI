'use client';
import Link from 'next/link';
import { AuthFrame, useRedirectHome } from '@/components/auth';
import { Splash } from '@/components/brand';
import { usePreferences } from '@/lib/preferences';
import { useSession } from '@/lib/providers';

/** Where links in confirmation emails land. The session is read from the address by the auth client. */
export default function CallbackPage() {
  const { t } = usePreferences();
  const session = useSession();
  useRedirectHome();
  if (session !== null) return <Splash />;
  return <AuthFrame title={t('auth.verify_title')} body={t('auth.error.code')}><Link href="/login">{t('auth.login')}</Link></AuthFrame>;
}
