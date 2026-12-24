import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, View } from 'react-native';
import { formatMoment, radius } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import { X } from './icons';
import { IconBtn, Txt } from './ui';
import { Tap } from './tap';

export interface DateFieldProps { label: string; value: string | null; onChange: (iso: string | null) => void; clearable?: boolean; hint?: string; error?: string | null }

/** Starts from the next full hour, the most likely choice. */
export function nextHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
}
export function DateField({ label, value, onChange, clearable, hint, error }: DateFieldProps) {
  const { p, t, locale, scheme } = useUi();
  const current = value ? new Date(value) : nextHour();
  // Android shows date and time as two dialogs.
  const openAndroid = () => DateTimePickerAndroid.open({
    value: current, mode: 'date', onValueChange: (_, day) => DateTimePickerAndroid.open({
      value: current, mode: 'time', onValueChange: (__, time) => {
        const at = new Date(day);
        at.setHours(time.getHours(), time.getMinutes(), 0, 0);
        onChange(at.toISOString());
      },
    }),
  });
  const text = value ? formatMoment(value, locale) : t('tasks.no_due');
  return (
    <View style={{ gap: 6 }}>
      <Txt w={500}>{label}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {Platform.OS === 'ios' && value ? (
          <DateTimePicker value={current} mode="datetime" display="compact" locale={locale} themeVariant={scheme} accentColor={p.violet} onValueChange={(_, date) => onChange(date.toISOString())} />
        ) : (
          <Tap accessibilityRole="button" accessibilityLabel={`${label}: ${text}`} onPress={() => (Platform.OS === 'ios' ? onChange(current.toISOString()) : openAndroid())}
            style={{ flex: 1, minHeight: 50, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: error ? p.danger : p.line, borderRadius: radius.md, backgroundColor: p.bg }}>
            <Txt c={value ? 'text' : 'muted'}>{text}</Txt>
          </Tap>
        )}
        {clearable && value ? <IconBtn label={t('tasks.no_due')} icon={X} onPress={() => onChange(null)} /> : null}
      </View>
      {error ?? hint ? <Txt v="caption" c={error ? 'danger' : 'muted'}>{(error ?? hint)!}</Txt> : null}
    </View>
  );
}
