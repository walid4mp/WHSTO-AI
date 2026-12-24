import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useAnimatedProps, useDerivedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { arcPath, type MessageKey } from '@whsto/core';
import { LanguageChoice } from '@/components/auth';
import { Wordmark } from '@/components/brand';
import { MascotView } from '@/components/mascot';
import { Btn, Screen, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';

const ACTS = ['wave', 'present', 'listen', 'think', 'excited'] as const;
const STEPS = 5;
const H = 130;
const Dot = Animated.createAnimatedComponent(Circle);
const Line = Animated.createAnimatedComponent(Path);

/** The horizon fills as the introduction moves on, the same line that later carries the user's day. */
export default function Welcome() {
  const { p, t, rtl, mascot } = useUi();
  const screen = useWindowDimensions();
  const width = Math.min(screen.width, 720) - 36;
  const [step, setStep] = useState(0);
  const last = step === STEPS - 1;
  const progress = useDerivedValue(() => withTiming((step + 0.5) / STEPS, { duration: 700 }), [step]);
  const inner = width - 24;
  const lit = useAnimatedProps(() => {
    // The first part of a quadratic curve is itself a quadratic curve.
    const f = progress.value;
    const x = inner * f;
    const y = H - 4 * H * f * (1 - f);
    return { d: `M0 ${H} Q${(inner / 2) * f} ${H - 2 * H * f} ${x} ${y}` };
  });
  const dot = useAnimatedProps(() => ({ cx: inner * progress.value, cy: H - 4 * H * progress.value * (1 - progress.value) }));
  const leave = (to: '/signup' | '/login') => {
    void AsyncStorage.setItem('whsto.welcomed', '1');
    router.replace(to);
  };
  return (
    <Screen>
      <Wordmark />
      <View style={{ flex: 1, justifyContent: 'center', gap: 24 }}>
        {/* It stands inside the arc, so the choices below stay on the screen. */}
        <View style={{ zIndex: 1, marginBottom: mascot ? -H - 40 : -24 }}><MascotView state={ACTS[step]!} height={Math.min(260, screen.height * 0.28)} /></View>
        <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }], direction: 'ltr' }}>
          <Svg width={width} height={H + 26} viewBox={`-12 -12 ${width} ${H + 26}`}>
            <Path d={arcPath(inner, H)} stroke={p.line} strokeWidth={2} fill="none" strokeLinecap="round" />
            {[20, 13, 8].map((w) => <Line key={w} animatedProps={lit} stroke={p.violet} strokeWidth={w} strokeOpacity={0.09} fill="none" strokeLinecap="round" />)}
            <Line animatedProps={lit} stroke={p.violet} strokeWidth={3} fill="none" strokeLinecap="round" />
            <Dot animatedProps={dot} r={8} fill={p.gold} />
          </Svg>
        </View>
        <Animated.View key={step} entering={FadeIn.duration(350)} accessibilityLiveRegion="polite" style={{ minHeight: 140, gap: 8 }}>
          <Txt v="display" style={{ textAlign: 'center' }}>{t(`onboarding.${step + 1}.title` as MessageKey)}</Txt>
          <Txt v="lead" c="muted" style={{ textAlign: 'center' }}>{t(`onboarding.${step + 1}.body` as MessageKey)}</Txt>
        </Animated.View>
      </View>
      {last ? (
        <View style={{ gap: 10 }}><Btn variant="primary" title={t('onboarding.start')} onPress={() => leave('/signup')} /><Btn title={t('onboarding.have_account')} onPress={() => leave('/login')} /></View>
      ) : (
        <View style={{ gap: 10 }}><Btn variant="primary" title={t('common.continue')} onPress={() => setStep(step + 1)} /><Btn variant="plain" title={t('common.skip')} onPress={() => leave('/signup')} /></View>
      )}
      <LanguageChoice />
    </Screen>
  );
}
