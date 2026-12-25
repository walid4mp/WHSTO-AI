import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, type MessageKey, type ReactionId } from '@whsto/core';
import { filmOf } from '@whsto/mascot/family-spots';
import { freeTop } from '@whsto/mascot/place';
import { afterAnswer, isLoop, isReaction, loopFor, onReact, SECONDS, type MascotOnce, type MascotState } from '@whsto/mascot/states';
import { useLook } from '@/lib/character';
import { useUi } from '@/lib/preferences';
import { AlarmClock, Eye, EyeOff, Files, Globe, ListTodo, MessageSquare, Mic, Minimize2, PenLine } from './icons';
import { FILMS } from './mascot-films';
import { measureControls, onControlsMoved } from './tap';
import { Btn, Sheet, Txt, useToast, type Icon } from './ui';

/** One-offs play once and give way to the loop. */
function useActing(state: MascotState): MascotState {
  const [asked, setAsked] = useState(state);
  const [once, setOnce] = useState<MascotOnce | null>(isLoop(state) ? null : state);
  if (asked !== state) {
    setAsked(state);
    if (!isLoop(state)) setOnce(state);
    // A reaction plays to its end; what the assistant does next waits for it.
    else if (state !== 'idle') setOnce((now) => (now && isReaction(now) ? now : null));
  }
  useEffect(() => onReact(setOnce), []);
  useEffect(() => {
    if (!once) return;
    const timer = setTimeout(() => setOnce(null), SECONDS[once] * 1000);
    return () => clearTimeout(timer);
  }, [once]);
  return once ?? (isLoop(state) ? state : 'idle');
}

/** `mini` shows the head and shoulders. */
function Film({ mini = false, state, width, height }: { mini?: boolean; state: MascotState; width: number; height: number }) {
  const calm = useReducedMotion();
  const { outfit } = useLook();
  const acting = useActing(state);
  const known = FILMS[filmOf('whsto', acting, outfit, mini)];
  const film = known ?? FILMS[filmOf('whsto', 'idle', outfit, mini)]!;
  return (
    <View testID="mascot" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ width, height }}>
      <Image source={film[calm ? 1 : 0]} style={{ width, height }} contentFit="contain" transition={calm ? 0 : 180} cachePolicy="memory" accessibilityLabel={known ? acting : 'idle'} />
    </View>
  );
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

/** The whole character. Decorative: the text beside it says the same. Smaller on short screens, and gone while the
    keyboard is open, so it never pushes a control out of view. */
export function MascotView({ state, height, always = false }: { state: MascotState; height: number; always?: boolean }) {
  const { mascot } = useUi();
  const typing = useKeyboardOpen();
  const fits = Math.min(height, (useWindowDimensions().height - 400) / 2);
  if ((!mascot && !always) || typing || fits < 80) return null;
  return <Animated.View entering={FadeIn.duration(500)} style={{ alignItems: 'center' }}><Film state={state} height={fits} width={fits * 320 / 360} /></Animated.View>;
}

/** Comes out over the chat to act a reaction, then leaves. */
export function ReactionStage() {
  const { p, mascot } = useUi();
  const [act, setAct] = useState<{ id: ReactionId; n: number } | null>(null);
  const typing = useKeyboardOpen();
  const calm = useReducedMotion();
  const { height } = useWindowDimensions();
  useEffect(() => onReact((state) => { if (isReaction(state)) setAct((now) => ({ id: state, n: (now?.n ?? 0) + 1 })); }), []);
  useEffect(() => {
    if (!act) return;
    const timer = setTimeout(() => setAct(null), SECONDS[act.id] * 1000);
    return () => clearTimeout(timer);
  }, [act]);
  if (!mascot || !act) return null;
  const tall = typing ? 170 : Math.min(300, height * 0.36);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', bottom: '100%', left: 0, right: 0, alignItems: 'center', zIndex: 5 }}>
      <Animated.View key={act.n} testID={`reaction-${act.id}`} entering={calm ? FadeIn : ZoomIn.duration(220)} exiting={FadeOut.duration(180)} style={{ borderRadius: tall / 2, backgroundColor: `${p.bg}d9`, paddingHorizontal: 14 }}>
        <Image source={FILMS[act.id]![calm ? 1 : 0]} style={{ height: tall, width: tall * 320 / 360 }} contentFit="contain" cachePolicy="none" accessibilityLabel={act.id} />
      </Animated.View>
    </View>
  );
}

/** In the chat's title bar: thinks, writes, reads aloud, and reacts to how the answer ended. */
export function ChatMascot({ busy, writing, reading, failed }: { busy: boolean; writing: boolean; reading: boolean; failed: boolean }) {
  const { mascot } = useUi();
  const [was, setWas] = useState(busy);
  const [end, setEnd] = useState<MascotState | null>(null);
  if (was !== busy) {
    setWas(busy);
    setEnd(busy ? null : afterAnswer(failed));
  }
  if (!mascot) return null;
  const state = loopFor({ thinking: busy, speaking: writing || reading });
  return <Film mini state={state === 'idle' && end ? end : state} width={48} height={48} />;
}

const CARDS: { href: '/chat' | '/voice' | '/vision' | '/files' | '/studio' | '/search' | '/tasks' | '/reminders'; label: MessageKey; icon: Icon }[] = [
  { href: '/chat', label: 'nav.new_chat', icon: MessageSquare },
  { href: '/voice', label: 'nav.voice', icon: Mic },
  { href: '/vision', label: 'nav.vision', icon: Eye },
  { href: '/files', label: 'nav.files', icon: Files },
  { href: '/studio', label: 'nav.studio', icon: PenLine },
  { href: '/search', label: 'nav.search', icon: Globe },
  { href: '/tasks', label: 'nav.tasks', icon: ListTodo },
  { href: '/reminders', label: 'nav.reminders', icon: AlarmClock },
];
const PLACE = 'whsto.mascot.place';
const GLIDE = { duration: 320 };
const SLEEP_AFTER = 45_000;
/** Side of the screen, height from 0 (top) to 1 (bottom), and whether it is a small button. */
interface Place { right: boolean; y: number; small: boolean }

/** Follows the user between screens. The chat and voice screens have their own, and administration needs its room. */
export function Assistant() {
  const { mascot, rtl } = useUi();
  const path = usePathname();
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(PLACE).catch(() => null).then((saved) => {
      let p: Partial<Place> = {};
      try {
        p = JSON.parse(saved ?? '{}') as Partial<Place>;
      } catch {
        // Unreadable: it starts in its corner.
      }
      setPlace({ right: p.right ?? !rtl, y: Math.min(1, Math.max(0, Number(p.y ?? 1))) || 0, small: p.small === true });
    });
  }, [rtl]);
  if (!mascot || !place || ['/chat', '/voice', '/admin', '/character'].includes(path)) return null;
  return <Floating place={place} path={path} keep={(next) => { setPlace(next); void AsyncStorage.setItem(PLACE, JSON.stringify(next)); }} />;
}

function Floating({ place, path, keep }: { place: Place; path: string; keep: (place: Place) => void }) {
  const { p, t, setMascot } = useUi();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { width, height: screen } = useWindowDimensions();
  // Smaller than the screen while a notice is shown under the app.
  const [room, setRoom] = useState<number | null>(null);
  const height = room ?? screen;
  const calm = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<MascotState>('idle');
  const [aside, setAside] = useState(false);
  const typing = useKeyboardOpen();
  const size = place.small ? 44 : 84;
  const first = insets.top + 8;
  const last = height - insets.bottom - 64 - 12 - size;
  const home = place.right ? width - size - 8 : 8;
  const x = useSharedValue(home);
  const y = useSharedValue(first + (last - first) * place.y);
  const layer = useRef<ComponentRef<typeof View>>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  // Rests at the free height nearest to where the user put it; with no free height it waits at the edge.
  const { right, y: share } = place;
  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const go = (left: number, top: number) => {
      x.set(calm ? left : withTiming(left, GLIDE));
      y.set(calm ? top : withTiming(top, GLIDE));
    };
    const settle = async () => {
      const boxes = await measureControls();
      layer.current?.measureInWindow((dx, dy) => {
        if (gone || drag.current) return;
        const wanted = first + (last - first) * share;
        const beside = boxes.filter((b) => b.right - dx > home && b.left - dx < home + size).map((b) => ({ top: b.top - dy, bottom: b.bottom - dy }));
        const top = freeTop(wanted, { first, last, size }, beside);
        setAside(top === null);
        go(top === null ? (right ? width - 18 : 18 - size) : home, top ?? wanted);
      });
    };
    const moved = (moving: boolean) => {
      clearTimeout(timer);
      if (moving) {
        setAside(true);
        x.set(withTiming(right ? width - 18 : 18 - size, { duration: 180 }));
      } else timer = setTimeout(() => void settle(), 260);
    };
    moved(false);
    const off = onControlsMoved(moved);
    return () => {
      gone = true;
      clearTimeout(timer);
      off();
    };
  }, [path, right, share, home, first, last, size, width, calm, x, y]);

  useEffect(() => {
    if (state !== 'idle') return;
    const timer = setTimeout(() => setState('sleep'), SLEEP_AFTER);
    return () => clearTimeout(timer);
  }, [state, path]);
  const [shownPath, setShownPath] = useState(path);
  if (shownPath !== path) {
    setShownPath(path);
    setState('idle');
  }

  const start = (e: GestureResponderEvent) => {
    drag.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, left: x.get(), top: y.get() };
    return false;
  };
  const release = () => {
    if (!drag.current) return;
    drag.current = null;
    setState('idle');
    const next = { ...place, right: x.get() + size / 2 > width / 2, y: Math.min(1, Math.max(0, (y.get() - first) / (last - first))) };
    x.set(withTiming(next.right ? width - size - 8 : 8, GLIDE));
    keep(next);
  };
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  if (typing) return null;
  return (
    <View ref={layer} onLayout={(e) => setRoom(e.nativeEvent.layout.height)} collapsable={false} pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, overflow: 'hidden', direction: 'ltr' }}>
      <Animated.View
        testID="assistant" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size, opacity: aside ? 0.55 : 1 }, style]}
        onStartShouldSetResponderCapture={start}
        onMoveShouldSetResponderCapture={(e) => drag.current !== null && Math.hypot(e.nativeEvent.pageX - drag.current.x, e.nativeEvent.pageY - drag.current.y) > 6}
        onResponderMove={(e) => {
          const from = drag.current;
          if (!from) return;
          setState('walk');
          setAside(false);
          x.set(Math.min(width - size, Math.max(0, from.left + e.nativeEvent.pageX - from.x)));
          y.set(Math.min(last, Math.max(first, from.top + e.nativeEvent.pageY - from.y)));
        }}
        onResponderRelease={release} onResponderTerminate={release}
      >
        <Pressable
          accessibilityRole="button" accessibilityLabel={t(place.small ? 'mascot.restore' : 'mascot.open')} hitSlop={place.small ? 4 : 0}
          onPress={() => {
            drag.current = null;
            setState('idle');
            if (place.small) keep({ ...place, small: false });
            else setOpen(true);
          }}
          style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: place.small ? p.raised : 'transparent' }}
        >
          <Film mini state={state} width={size} height={size} />
        </Pressable>
      </Animated.View>
      {open ? (
        <Sheet title="WHSTO AI" onClose={() => setOpen(false)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Film mini state="wave" width={96} height={96} /><Txt v="lead" style={{ flex: 1 }}>{t('mascot.greeting')}</Txt></View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {CARDS.map(({ href, label, icon: Glyph }) => (
              <Pressable key={href} accessibilityRole="link" accessibilityLabel={t(label)} onPress={() => { setOpen(false); router.navigate(href); }}
                style={({ pressed }) => ({ flexGrow: 1, flexBasis: '30%', minHeight: 92, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: pressed ? p.violet : p.line, backgroundColor: p.raised })}>
                <Glyph size={24} color={p.violet} /><Txt v="caption" w={500} style={{ textAlign: 'center' }}>{t(label)}</Txt>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn style={{ flex: 1 }} icon={Minimize2} title={t('mascot.minimize')} onPress={() => { setOpen(false); keep({ ...place, small: true }); }} />
            <Btn style={{ flex: 1 }} variant="plain" icon={EyeOff} title={t('mascot.hide')} onPress={() => { setOpen(false); setMascot(false); toast.ok(t('mascot.hidden')); }} />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}
