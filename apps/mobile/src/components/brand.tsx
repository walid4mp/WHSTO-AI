import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useUi } from '@/lib/preferences';
import { Txt } from './ui';

export function Mark({ size = 28 }: { size?: number }) {
  const { p } = useUi();
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path d="M8 18 Q19 66 32 32 Q45 66 56 18" fill="none" stroke={p.violet} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={32} cy={13} r={5.5} fill={p.gold} />
    </Svg>
  );
}
export const Wordmark = () => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Mark /><Txt v="lead" w={600}>WHSTO AI</Txt></View>;
export function Splash() {
  const { p } = useUi();
  return <View accessibilityLabel="WHSTO AI" style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}><Mark size={84} /></View>;
}
export function SetupNotice() {
  const { p, t } = useUi();
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
      <Mark size={56} /><Txt v="title" style={{ textAlign: 'center' }}>{t('app.setup_title')}</Txt><Txt c="muted" style={{ textAlign: 'center' }}>{t('app.setup_body')}</Txt>
    </View>
  );
}
