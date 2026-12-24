import { View } from 'react-native';
import { fromLocalInput, toLocalInput } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import type { DateFieldProps } from './date-field';
import { Txt } from './ui';

export function DateField({ label, value, onChange, hint, error }: DateFieldProps) {
  const { p, scheme } = useUi();
  return (
    <View style={{ gap: 6 }}>
      <Txt w={500}>{label}</Txt>
      <input type="datetime-local" aria-label={label} value={toLocalInput(value)} onChange={(e) => onChange(fromLocalInput(e.target.value))}
        style={{ minHeight: 48, padding: '0 14px', borderRadius: 12, border: `1px solid ${p.line}`, background: p.bg, color: p.text, font: '16px sans-serif', colorScheme: scheme }} />
      {error ?? hint ? <Txt v="caption" c={error ? 'danger' : 'muted'}>{(error ?? hint)!}</Txt> : null}
    </View>
  );
}
