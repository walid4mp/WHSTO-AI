import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode,
} from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { react } from '@whsto/mascot/states';
import { errorKey, radius, space, type as size, type Palette } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, X } from './icons';
import { FocusedScreen, scrolling, Solid, Tap } from './tap';

export type Icon = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
export type Weight = 400 | 500 | 600;
const ARABIC = /[\u0600-\u06FF]/;
const FAMILY = { 400: '400Regular', 500: '500Medium', 600: '600SemiBold' } as const;
/** Plex Sans has no Arabic letters, so the family follows the text itself. */
export const fontFor = (text: string, weight: Weight = 400) =>
  `${ARABIC.test(text) ? 'IBMPlexSansArabic' : 'IBMPlexSans'}_${FAMILY[weight]}`;

/** Text direction follows the first letter, so an Arabic sentence that opens with a Latin name needs a mark. */
const directed = (text: string) => (ARABIC.test(text) && /^[^\p{L}]*\p{Script=Latin}/u.test(text) ? `\u200F${text}` : text);

export function Txt({ v = 'body', w, c = 'text', style, children, ...rest }: TextProps & {
  v?: keyof typeof size; w?: Weight; c?: keyof Palette; style?: StyleProp<TextStyle>;
}) {
  const { p, locale } = useUi();
  const text = typeof children === 'string' ? children : Array.isArray(children) ? children.filter((x) => typeof x === 'string').join('') : locale === 'ar' ? 'ا' : '';
  const weight = w ?? (v === 'display' || v === 'title' ? 600 : 400);
  const points = v === 'display' ? 28 : size[v];
  return (
    <Text {...rest} style={[{ color: p[c], fontFamily: fontFor(text, weight), fontSize: points, lineHeight: Math.round(points * (v === 'body' || v === 'caption' ? 1.55 : 1.45)) }, style]}>
      {typeof children === 'string' ? directed(children) : children}
    </Text>
  );
}

export function Btn({ title, onPress, variant = 'quiet', icon: Icon, busy, disabled, style }: {
  title: string; onPress: () => void; variant?: 'primary' | 'quiet' | 'danger' | 'plain'; icon?: Icon; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { p } = useUi();
  const color = variant === 'primary' ? 'onAccent' : variant === 'danger' ? 'danger' : variant === 'plain' ? 'muted' : 'text';
  const off = disabled || busy;
  return (
    <Tap
      onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={title} aria-disabled={off ?? false} aria-busy={busy ?? false}
      style={({ pressed }) => [{
        minHeight: 46, paddingHorizontal: 18, paddingVertical: 8, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
        borderWidth: variant === 'danger' ? 1 : 0, borderColor: p.danger, opacity: off ? 0.55 : pressed ? 0.8 : 1,
        backgroundColor: variant === 'primary' ? p.violet : variant === 'quiet' ? p.raised : 'transparent',
      }, style]}
    >
      {busy ? <ActivityIndicator size="small" color={p[color]} /> : Icon ? <Icon size={18} color={p[color]} /> : null}
      <Txt w={variant === 'primary' ? 600 : 500} c={color}>{title}</Txt>
    </Tap>
  );
}
export function IconBtn({ label, icon: Icon, onPress, color = 'muted', solid, on, disabled, size: points = 21 }: {
  label: string; icon: Icon; onPress: () => void; color?: keyof Palette; solid?: boolean; on?: boolean; disabled?: boolean; size?: number;
}) {
  const { p } = useUi();
  return (
    <Tap
      onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} aria-disabled={disabled ?? false} {...(on === undefined ? {} : { 'aria-pressed': on, 'aria-selected': on })} hitSlop={4}
      style={({ pressed }) => ({
        width: 42, height: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        backgroundColor: solid ? p.violet : on ? p.raised : 'transparent',
      })}
    >
      <Icon size={points} color={solid ? p.onAccent : on ? p.blue : p[color]} />
    </Tap>
  );
}
export function LinkText({ title, onPress }: { title: string; onPress: () => void }) {
  return <Tap accessibilityRole="link" onPress={onPress} hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}><Txt c="blue">{title}</Txt></Tap>;
}

/** An empty field follows the interface; after that, what is typed decides. */
export const inputDirection = (value: string | undefined, rtl: boolean): 'rtl' | 'ltr' | 'auto' => (value ? 'auto' : rtl ? 'rtl' : 'ltr');

export function Input({ label, hint, error, style, ...rest }: TextInputProps & { label?: string; hint?: string | undefined; error?: string | null }) {
  const { p, rtl, locale } = useUi();
  const [focused, setFocused] = useState(false);
  const ltr = rest.secureTextEntry !== undefined || rest.keyboardType === 'email-address';
  return (
    <Solid style={{ gap: 6 }}>
      {label ? <Txt w={500}>{label}</Txt> : null}
      <TextInput
        accessibilityLabel={label ?? rest.placeholder} placeholderTextColor={p.muted} selectionColor={p.violet} {...rest}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        style={[{
          minHeight: 50, paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1, borderRadius: radius.md, borderColor: error ? p.danger : focused ? p.violet : p.line,
          backgroundColor: p.bg, color: p.text, fontSize: 16, fontFamily: fontFor(rest.value || (locale === 'ar' ? 'ا' : '')), textAlign: ltr ? 'left' : rtl ? 'right' : 'left',
          outlineWidth: 0, writingDirection: ltr ? 'ltr' : inputDirection(rest.value, rtl), ...(rest.multiline ? { minHeight: 110, textAlignVertical: 'top' as const } : {}),
        }, style]}
      />
      {error ?? hint ? <Txt v="caption" c={error ? 'danger' : 'muted'} accessibilityLiveRegion={error ? 'polite' : 'none'}>{(error ?? hint)!}</Txt> : null}
    </Solid>
  );
}
export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const { p } = useUi();
  return (
    <Solid style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, minHeight: 48 }}>
      <Txt style={{ flex: 1 }}>{label}</Txt>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} disabled={disabled ?? false} trackColor={{ true: p.violet, false: p.line }} thumbColor="#fff" />
    </Solid>
  );
}
/** One choice out of a few; replaces drop-downs, which phones handle poorly. */
export function Choice<T extends string>({ label, value, options, onChange }: {
  label?: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const { p } = useUi();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt w={500}>{label}</Txt> : null}
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'flex-start', gap: 2, padding: 3, borderRadius: radius.md, backgroundColor: p.raised }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Tap key={o.value} accessibilityRole="radio" aria-checked={on} onPress={() => onChange(o.value)}
              style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 9, backgroundColor: on ? p.bg : 'transparent' }}>
              <Txt w={on ? 500 : 400} c={on ? 'text' : 'muted'} style={{ fontSize: 15 }}>{o.label}</Txt>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}
export function Chip({ title, icon: Icon, onPress, disabled }: { title: string; icon?: Icon; onPress: () => void; disabled?: boolean }) {
  const { p } = useUi();
  return (
    <Tap accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: pressed ? p.violet : p.line, opacity: disabled ? 0.5 : 1 })}>
      {Icon ? <Icon size={17} color={p.violet} /> : null}<Txt style={{ fontSize: 15 }}>{title}</Txt>
    </Tap>
  );
}
export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) =>
  <View style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }, style]}>{children}</View>;
export function Surface({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { p } = useUi();
  return <View style={[{ backgroundColor: p.surface, borderRadius: radius.lg, padding: 18, gap: 14 }, style]}>{children}</View>;
}
/** A list row with the shared divider. */
export function Item({ children, last, onPress, label }: { children: ReactNode; last?: boolean; onPress?: () => void; label?: string }) {
  const { p } = useUi();
  const style: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, minHeight: 56, borderBottomWidth: last ? 0 : 1, borderBottomColor: p.line };
  return onPress
    ? <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [style, { opacity: pressed ? 0.7 : 1 }]}>{children}</Tap>
    : <View style={style}>{children}</View>;
}
export function Forward() {
  const { p, rtl } = useUi();
  return rtl ? <ChevronLeft size={18} color={p.muted} /> : <ChevronRight size={18} color={p.muted} />;
}
export function Count({ n }: { n: number }) {
  const { p } = useUi();
  return n ? <View style={{ minWidth: 22, paddingHorizontal: 7, borderRadius: radius.pill, backgroundColor: p.gold, alignItems: 'center' }}><Txt v="caption" w={600} c="onAccent">{String(n)}</Txt></View> : null;
}
export function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const { p } = useUi();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} style={{ height: 6, borderRadius: 3, backgroundColor: p.raised, overflow: 'hidden' }}>
      <View style={{ height: 6, borderRadius: 3, width: `${Math.min(100, (used / Math.max(1, limit)) * 100)}%`, backgroundColor: used >= limit ? p.danger : p.violet }} />
    </View>
  );
}

/** Page frame: safe areas, title, optional back button, scrolling and keyboard handling. `pinned` stays in view above what scrolls. */
export function Screen({ title, body, back, actions, scroll = true, pinned, children }: {
  title?: string; body?: string; back?: boolean; actions?: ReactNode; scroll?: boolean; pinned?: ReactNode; children: ReactNode;
}) {
  const { p, t, rtl } = useUi();
  const insets = useSafeAreaInsets();
  const head = title || back ? (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48 }}>
        {back ? <View style={{ marginStart: -10 }}><IconBtn label={t('common.back')} icon={rtl ? ChevronRight : ChevronLeft} color="text" size={24} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} /></View> : null}
        <Txt v="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={2}>{title ?? ''}</Txt>
        {actions}
      </View>
      {body ? <Txt c="muted">{body}</Txt> : null}
    </View>
  ) : null;
  const frame = { flex: 1, backgroundColor: p.bg };
  const pad = { paddingTop: insets.top + 8, paddingStart: 18 + insets.left, paddingEnd: 18 + insets.right };
  return (
    <FocusedScreen value={useIsFocused()}>
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'web'} style={frame}>
      {pinned ? <View style={[pad, { gap: 12, paddingBottom: 12 }]}>{head}{pinned}</View> : null}
      {scroll ? (
        <ScrollView {...scrolling} keyboardShouldPersistTaps="handled" contentContainerStyle={[pad, pinned ? { paddingTop: 4 } : null, { flexGrow: 1, gap: 22, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 760, alignSelf: 'center' }]}>{pinned ? null : head}{children}</ScrollView>
      ) : <View style={[pad, { flex: 1, gap: 14 }]}>{head}{children}</View>}
    </KeyboardAvoidingView>
    </FocusedScreen>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  const { p, t } = useUi();
  const [pulse] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }), Animated.timing(pulse, { toValue: 0.45, duration: 800, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Animated.View accessibilityLabel={t('common.loading')} style={{ gap: 16, opacity: pulse }}>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ height: 18, borderRadius: radius.sm, width: `${92 - ((i * 17) % 40)}%`, backgroundColor: p.raised }} />)}
    </Animated.View>
  );
}
export function Empty({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  const { p } = useUi();
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: 44, paddingHorizontal: 12 }}>
      <Svg width={180} height={44} viewBox="0 0 200 44"><Path d="M4 42 Q100 -34 196 42" stroke={p.line} strokeWidth={2} fill="none" strokeLinecap="round" /></Svg>
      <Txt v="lead" w={600} style={{ textAlign: 'center' }}>{title}</Txt>
      {body ? <Txt c="muted" style={{ textAlign: 'center' }}>{body}</Txt> : null}
      {children}
    </View>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const { p, t } = useUi();
  return (
    <Surface style={{ gap: 12 }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10 }}><CircleAlert size={20} color={p.danger} /><Txt style={{ flex: 1 }}>{t(errorKey(error))}</Txt></View>
      {retry ? <Btn title={t('common.retry')} onPress={retry} /> : null}
    </Surface>
  );
}
export function QueryView<T>({ query, children, rows }: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown }; children: (data: T) => ReactNode; rows?: number;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <Skeleton rows={rows ?? 4} />;
}

/** iOS drops a dialog that opens while the previous one is still closing. */
let closedAt = 0;
const CLOSING_MS = 400;
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { p, t } = useUi();
  const [visible, setVisible] = useState(Platform.OS !== 'ios');
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const timer = setTimeout(() => setVisible(true), Math.max(0, closedAt + CLOSING_MS - Date.now()));
    return () => {
      clearTimeout(timer);
      closedAt = Date.now();
    };
  }, []);
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'web'} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel={t('common.close')} onPress={onClose} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: p.scrim }} />
        <View style={{ maxHeight: '88%', width: '100%', maxWidth: 640, alignSelf: 'center', backgroundColor: p.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingStart: 22, paddingEnd: 12, paddingTop: 14, gap: 8 }}>
            <Txt v="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={2}>{title}</Txt><IconBtn label={t('common.close')} icon={X} onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, paddingTop: 12, paddingBottom: insets.bottom + 22, gap: 18 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
      <ToastView />
    </Modal>
  );
}
export function Confirm({ title, body, action, busy, onConfirm, onClose }: { title: string; body?: string; action?: string; busy?: boolean; onConfirm: () => void; onClose: () => void }) {
  const { t } = useUi();
  return (
    <Sheet title={title} onClose={onClose}>
      {body ? <Txt c="muted">{body}</Txt> : null}
      <Btn variant="danger" title={action ?? t('common.delete')} busy={busy ?? false} onPress={onConfirm} />
      <Btn title={t('common.cancel')} onPress={onClose} />
    </Sheet>
  );
}
export function SheetActions({ onSave, onClose, busy, disabled, label }: { onSave: () => void; onClose: () => void; busy?: boolean; disabled?: boolean; label?: string }) {
  const { t } = useUi();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Btn style={{ flex: 1 }} title={t('common.cancel')} onPress={onClose} />
      <Btn style={{ flex: 1 }} variant="primary" title={label ?? t('common.save')} busy={busy ?? false} disabled={disabled ?? false} onPress={onSave} />
    </View>
  );
}

interface Toasts { ok: (text: string) => void; error: (error: unknown) => void; notice: (text: string) => void }
const ToastContext = createContext<Toasts | null>(null);
interface ToastState { text: string; ok: boolean }
const ToastStateContext = createContext<ToastState | null>(null);

/** Drawn over the app, and again inside each sheet because native dialogs cover everything below them. */
function ToastView() {
  const { p } = useUi();
  const insets = useSafeAreaInsets();
  const toast = useContext(ToastStateContext);
  return toast ? (
    <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', top: insets.top + 10, left: 16, right: 16, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 460, paddingHorizontal: 18, paddingVertical: 12, borderRadius: radius.lg, backgroundColor: p.raised, boxShadow: p.shadow }}>
        {toast.ok ? <CircleCheck size={18} color={p.success} /> : <CircleAlert size={18} color={p.danger} />}<Txt style={{ flexShrink: 1 }}>{toast.text}</Txt>
      </View>
    </View>
  ) : null;
}
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useUi();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, ok: boolean) => {
    react(ok ? 'thumbsUp' : 'sad');
    if (timer.current) clearTimeout(timer.current);
    setToast({ text, ok });
    if (Platform.OS !== 'web') void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    timer.current = setTimeout(() => setToast(null), ok ? 3000 : 6000);
  }, []);
  const value = useMemo<Toasts>(() => ({ ok: (text) => show(text, true), error: (e) => show(t(errorKey(e)), false), notice: (text) => show(text, false) }), [show, t]);
  return <ToastContext.Provider value={value}><ToastStateContext.Provider value={toast}>{children}<ToastView /></ToastStateContext.Provider></ToastContext.Provider>;
}
export function useToast(): Toasts {
  const value = useContext(ToastContext);
  if (!value) throw new Error('ToastProvider is missing');
  return value;
}
export function useCopy() {
  const { t } = useUi();
  const toast = useToast();
  return useCallback((text: string) => {
    Clipboard.setStringAsync(text).then(() => toast.ok(t('common.copied')), (e: unknown) => toast.error(e));
  }, [t, toast]);
}
