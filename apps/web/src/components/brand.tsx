'use client';
import { usePreferences } from '@/lib/preferences';

/** A W drawn as two arcs, with the gold "now" point above its centre. */
export function Mark({ size = 28, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg className={animated ? 'mark mark-animated' : 'mark'} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M8 18 Q19 66 32 32 Q45 66 56 18" pathLength={1} />
      <circle cx="32" cy="13" r="5.5" />
    </svg>
  );
}
export function Wordmark() {
  return <span className="wordmark" dir="ltr"><Mark /> WHSTO AI</span>;
}
export function Splash() {
  return <div className="splash" role="status" aria-label="WHSTO AI"><Mark size={84} animated /></div>;
}
export function SetupNotice() {
  const { t } = usePreferences();
  return (
    <main className="center-page">
      <Mark size={56} />
      <h1>{t('app.setup_title')}</h1>
      <p className="muted">{t('app.setup_body')}</p>
    </main>
  );
}
