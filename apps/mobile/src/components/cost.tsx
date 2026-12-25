import { router } from 'expo-router';
import { formatNumber } from '@whsto/core';
import { useEstimate, type Cost } from '@whsto/core/react';
import { LinkText, Row, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';

/** What starting this will use, said before it starts. */
export function CostNote({ cost }: { cost: Cost | null }) {
  const { t } = useUi();
  return cost ? <Used cost={cost} /> : <Txt v="caption" c="muted">{t('cost.free')}</Txt>;
}
function Used({ cost }: { cost: Cost }) {
  const { t, locale } = useUi();
  const known = useEstimate(cost);
  const n = (x: number) => formatNumber(x, locale);
  if (!known) return null;
  if (known.from === 'plan') return <Txt v="caption" c="muted">{t('cost.plan', { n: n(cost.amount), kind: t(`usage.${cost.kind}`).toLowerCase(), left: n(known.left) })}</Txt>;
  return <Row><Txt v="caption" c="muted">{known.from === 'credits' ? t('cost.credits', { n: n(known.credits), left: n(known.left) }) : t('cost.none')}</Txt><LinkText title={t('cost.more')} onPress={() => router.push('/plans')} /></Row>;
}
