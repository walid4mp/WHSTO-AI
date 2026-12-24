import { router } from 'expo-router';
import { useEffect, useState, type RefObject } from 'react';
import { Animated, Easing, View } from 'react-native';
import Reanimated, { useAnimatedProps, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { arcPath, arcPoint, dayDifference, dayFraction, formatTime, type Reminder, type Task } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import { Txt } from './ui';
import { Tap } from './tap';

const HEIGHT = 84;
const TOP = 34;

/** Today as a horizon: the lit part has passed, dots are tasks and reminders, gold is now. */
export function DayArc({ tasks, reminders }: { tasks: Task[]; reminders: Reminder[] }) {
  const { p, t, locale, rtl } = useUi();
  const [width, setWidth] = useState(0);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const today = (iso: string | null) => iso !== null && dayDifference(new Date(iso), now) === 0;
  const items = [
    ...tasks.filter((x) => x.status !== 'done' && today(x.due_at)).map((x) => ({ id: x.id, title: x.title, at: new Date(x.due_at!), href: '/tasks' as const })),
    ...reminders.filter((x) => x.status === 'active' && today(x.remind_at)).map((x) => ({ id: x.id, title: x.title, at: new Date(x.remind_at), href: '/reminders' as const })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const next = items.find((x) => x.at >= now);
  const inner = Math.max(0, width - 20);
  const place = (f: number) => {
    const point = arcPoint(f, inner, HEIGHT, rtl);
    return { x: point.x + 10, y: point.y + TOP };
  };
  const dot = place(dayFraction(now));
  const line = arcPath(inner, HEIGHT);
  return (
    <View accessibilityLabel={t('home.arc_label')} style={{ gap: 2 }}>
      {/* Physical left/right positions: the arc mirrors itself. */}
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: HEIGHT + TOP + 12, direction: 'ltr' }}>
        {width > 0 ? (
          <>
            <Svg width={width} height={HEIGHT + TOP + 12}>
              <Defs><ClipPath id="passed"><Rect x={rtl ? dot.x : 0} y={0} width={rtl ? width - dot.x : dot.x} height={HEIGHT + TOP + 12} /></ClipPath></Defs>
              <G x={10} y={TOP}><Path d={line} stroke={p.line} strokeWidth={2} fill="none" strokeLinecap="round" /></G>
              <G clipPath="url(#passed)">
                <G x={10} y={TOP}>
                  {[18, 12, 7].map((w) => <Path key={w} d={line} stroke={p.violet} strokeWidth={w} strokeOpacity={0.09} fill="none" strokeLinecap="round" />)}
                  <Path d={line} stroke={p.violet} strokeWidth={3} fill="none" strokeLinecap="round" />
                </G>
              </G>
              <Circle cx={dot.x} cy={dot.y} r={20} fill={p.gold} opacity={0.14} /><Circle cx={dot.x} cy={dot.y} r={13} fill={p.bg} /><Circle cx={dot.x} cy={dot.y} r={8} fill={p.gold} />
            </Svg>
            {items.map((item) => {
              const at = place(dayFraction(item.at));
              return (
                <Tap key={item.id} accessibilityRole="button" accessibilityLabel={`${formatTime(item.at, locale)} ${item.title}`} onPress={() => router.push(item.href)}
                  style={{ position: 'absolute', left: at.x - 18, top: at.y - 18, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: item.at < now ? p.muted : p.blue, borderWidth: 3, borderColor: p.bg }} />
                </Tap>
              );
            })}
            <View pointerEvents="none" style={{ position: 'absolute', left: Math.min(Math.max(dot.x - 45, 0), width - 90), top: dot.y - 44, width: 90, alignItems: 'center' }}><Txt w={600} c="gold" style={{ fontSize: 15 }}>{formatTime(now, locale)}</Txt></View>
          </>
        ) : null}
      </View>
      {/* Touch screens have no hover, so the next item is named under the line. */}
      <Txt c="muted" numberOfLines={1} style={{ textAlign: 'center', fontSize: 15 }}>{next ? `${formatTime(next.at, locale)}  ${next.title}` : items.length ? '' : t('home.arc_empty')}</Txt>
    </View>
  );
}

export function ThinkingArc({ label }: { label: string }) {
  const { p } = useUi();
  const still = useReducedMotion();
  const [move] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.timing(move, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [move, still]);
  const steps = Array.from({ length: 21 }, (_, i) => i / 20);
  const there = (i: number) => (1 - Math.cos(i * 2 * Math.PI)) / 2;
  const x = move.interpolate({ inputRange: steps, outputRange: steps.map((i) => 2 + 36 * there(i)) });
  const y = move.interpolate({ inputRange: steps, outputRange: steps.map((i) => 14 - 48 * there(i) * (1 - there(i))) });
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 40, height: 18, direction: 'ltr' }}>
        <Svg width={40} height={18}><Path d="M2 14 Q20 -10 38 14" stroke={p.line} strokeWidth={2} fill="none" strokeLinecap="round" /></Svg>
        <Animated.View style={{ position: 'absolute', left: -3, top: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: p.gold, transform: [{ translateX: x }, { translateY: y }] }} />
      </View>
      <Txt c="muted">{label}</Txt>
    </View>
  );
}

export type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking';
const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
/** The horizon as a voice: it swells with the microphone and breathes while speaking. */
export function VoiceArc({ state, level }: { state: VoiceState; level: RefObject<number> }) {
  const { p } = useUi();
  const still = useReducedMotion();
  const input = useSharedValue(0);
  const shown = useSharedValue(0);
  const along = useSharedValue(0.5);
  const mode = useSharedValue<VoiceState>('idle');
  useEffect(() => {
    mode.value = state;
    if (state !== 'listening') return;
    const timer = setInterval(() => { input.value = level.current; }, 80);
    return () => clearInterval(timer);
  }, [state, level, input, mode]);
  useFrameCallback(({ timestamp: time }) => {
    const target = mode.value === 'listening' ? input.value : mode.value === 'speaking' ? (still ? 0.3 : 0.35 + 0.2 * Math.sin(time / 210) * Math.sin(time / 340)) : 0;
    shown.value += (target - shown.value) * 0.14;
    along.value = mode.value === 'processing' && !still ? (Math.sin(time / 700) + 1) / 2 : 0.5;
  });
  const line = (i: number) => {
    'worklet';
    const peak = 180 - 110 * (1 + shown.value * (1.5 - i * 0.35)) + i * 14;
    return { d: `M10 180 Q300 ${2 * peak - 180} 590 180` };
  };
  const a = useAnimatedProps(() => line(0));
  const b = useAnimatedProps(() => line(1));
  const c = useAnimatedProps(() => line(2));
  const dot = useAnimatedProps(() => ({ cx: 600 * along.value, cy: 180 - 4 * 110 * (1 + shown.value * 1.5) * along.value * (1 - along.value) }));
  const color = state === 'idle' ? p.line : state === 'speaking' ? p.blue : p.violet;
  return (
    <Svg width="100%" style={{ aspectRatio: 2 }} viewBox="0 -110 600 300">
      <AnimatedPath animatedProps={c} stroke={color} strokeWidth={4} strokeOpacity={0.32} fill="none" strokeLinecap="round" />
      <AnimatedPath animatedProps={b} stroke={color} strokeWidth={4} strokeOpacity={0.66} fill="none" strokeLinecap="round" />
      <AnimatedPath animatedProps={a} stroke={color} strokeWidth={5} fill="none" strokeLinecap="round" />
      <AnimatedCircle animatedProps={dot} r={11} fill={p.gold} />
    </Svg>
  );
}
