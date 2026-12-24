'use client';
import { Mark } from '@/components/brand';
import { ErrorState } from '@/components/ui';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return <main className="center-page"><Mark size={56} /><ErrorState error={error} retry={reset} /></main>;
}
