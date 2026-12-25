import { router } from 'expo-router';
import { View } from 'react-native';
import { formatMoment, formatNumber, type Usage as UsageData } from '@whsto/core';
import { useUsage } from '@whsto/core/react';
import { Gem } from '@/components/icons';
import { Btn, Item, Meter, QueryView, Screen, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';

export default function Usage() {
  const { t, locale, join } = useUi();
  const usage = useUsage();
  return (
    <Screen back title={t('usage.title')} body={t('usage.body')}>
      <QueryView query={usage} rows={5}>
        {(data) => (
          <>
            <View>{data.rows.map((row, i) => (
              <Item key={row.kind} last={i === data.rows.length - 1}>
                <View style={{ flex: 1, gap: 10 }}>
                  <Txt w={600}>{t(`usage.${row.kind}`)}</Txt>
                  <View style={{ flexDirection: 'row', gap: 22 }}>
                    {(['day', 'month'] as const).map((period) => {
                      const { used, limit } = row[period];
                      const name = t(period === 'day' ? 'usage.today' : 'usage.month');
                      return (
                        <View key={period} style={{ flex: 1, gap: 5 }}>
                          <Txt v="caption" c="muted">{name}</Txt><Meter label={join(t(`usage.${row.kind}`), name)} used={used} limit={limit} />
                          <Txt v="caption">{t('usage.of', { used, limit })}</Txt><Txt v="caption" c="muted">{t('usage.left', { n: Math.max(0, limit - used) })}</Txt>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </Item>
            ))}</View>
            <Btn title={t('nav.plans')} icon={Gem} onPress={() => router.push('/plans')} />
            <View style={{ gap: 8 }}><Txt v="lead" w={600} accessibilityRole="header">{t('usage.totals')}</Txt>
              {(Object.keys(data.totals) as (keyof UsageData['totals'])[]).map((k) => <View key={k} style={{ flexDirection: 'row', gap: 12 }}><Txt c="muted" style={{ flex: 1 }}>{t(`usage.${k}`)}</Txt><Txt>{formatNumber(data.totals[k], locale)}</Txt></View>)}</View>
            <View><Txt c="muted">{`${t('usage.today')}: ${t('usage.resets', { time: formatMoment(data.day_resets_at, locale) })}`}</Txt><Txt c="muted">{`${t('usage.month')}: ${t('usage.resets', { time: formatMoment(data.month_resets_at, locale) })}`}</Txt></View>
          </>
        )}
      </QueryView>
    </Screen>
  );
}
