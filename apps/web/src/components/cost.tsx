'use client';
import Link from 'next/link';
import { formatNumber } from '@whsto/core';
import { useEstimate, type Cost } from '@whsto/core/react';
import { usePreferences } from '@/lib/preferences';

/** What starting this will use, said before it starts. */
export function CostNote({ cost }: { cost: Cost | null }) {
  const { t } = usePreferences();
  return <p className="field-hint cost">{cost ? <Used cost={cost} /> : t('cost.free')}</p>;
}
function Used({ cost }: { cost: Cost }) {
  const { t, locale } = usePreferences();
  const known = useEstimate(cost);
  const n = (x: number) => formatNumber(x, locale);
  if (!known) return null;
  if (known.from === 'plan') return <>{t('cost.plan', { n: n(cost.amount), kind: t(`usage.${cost.kind}`).toLocaleLowerCase(locale), left: n(known.left) })}</>;
  return <>{known.from === 'credits' ? t('cost.credits', { n: n(known.credits), left: n(known.left) }) : t('cost.none')} <Link href="/plans">{t('cost.more')}</Link></>;
}
