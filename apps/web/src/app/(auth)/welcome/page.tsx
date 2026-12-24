'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { MessageKey } from '@whsto/core';
import { LanguagePicker, useRedirectHome } from '@/components/auth';
import { Wordmark } from '@/components/brand';
import { MascotStage } from '@/components/mascot';
import { Button } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

import type { MascotState } from '@whsto/mascot/states';

const ACTS: MascotState[] = ['wave', 'present', 'listen', 'think', 'excited'];
const STEPS = [1, 2, 3, 4, 5] as const;
/** The horizon fills as the introduction moves on, the same line that later carries the user's day. */
export default function WelcomePage() {
  const { t, rtl } = usePreferences();
  const router = useRouter();
  useRedirectHome();
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;
  const progress = (step + 0.5) / STEPS.length;
  const leave = (to: '/signup' | '/login') => {
    localStorage.setItem('whsto.welcomed', '1');
    router.push(to);
  };
  const n = STEPS[step]!;
  return (
    <div className="welcome">
      <header><Wordmark /><LanguagePicker /></header>
      <main className="welcome-stage">
        <MascotStage className="mascot-welcome" state={ACTS[step]!} pedestal />
        <svg className="welcome-arc" viewBox="0 0 1000 210" aria-hidden="true" style={rtl ? { transform: 'scaleX(-1)' } : undefined}>
          <path className="arc-rest" d="M0 200 Q500 -200 1000 200" />
          <path className="lit halo" pathLength={1} d="M0 200 Q500 -200 1000 200" style={{ strokeDashoffset: 1 - progress }} />
          <path className="lit" pathLength={1} d="M0 200 Q500 -200 1000 200" style={{ strokeDashoffset: 1 - progress }} />
          <circle className="now" r="11" style={{ offsetDistance: `${progress * 100}%` }} />
        </svg>
        <div key={step} className="welcome-copy" aria-live="polite">
          <h1>{t(`onboarding.${n}.title` as MessageKey)}</h1>
          <p>{t(`onboarding.${n}.body` as MessageKey)}</p>
        </div>
      </main>
      <footer>
        {last ? (
          <>
            <Button variant="primary" onClick={() => leave('/signup')}>{t('onboarding.start')}</Button>
            <Button onClick={() => leave('/login')}>{t('onboarding.have_account')}</Button>
          </>
        ) : (
          <>
            <Button variant="primary" onClick={() => setStep(step + 1)}>{t('common.continue')}</Button>
            <Button variant="plain" onClick={() => leave('/signup')}>{t('common.skip')}</Button>
            <Link className="sr-only" href="/login">{t('auth.login')}</Link>
          </>
        )}
      </footer>
    </div>
  );
}
