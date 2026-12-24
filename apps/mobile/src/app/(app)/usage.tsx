import { View } from 'react-native';
import { formatMoment } from '@whsto/core';
import { useUsage } from '@whsto/core/react';
import { Item, Meter, QueryView, Screen, Txt } from '@/components/ui';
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
            <View><Txt c="muted">{`${t('usage.today')}: ${t('usage.resets', { time: formatMoment(data.day_resets_at, locale) })}`}</Txt><Txt c="muted">{`${t('usage.month')}: ${t('usage.resets', { time: formatMoment(data.month_resets_at, locale) })}`}</Txt></View>
          </>
        )}
      </QueryView>
    </Screen>
  );
}
