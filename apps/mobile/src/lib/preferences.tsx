import AsyncStorage from '@react-native-async-storage/async-storage';
import { reloadAppAsync } from 'expo';
import { getLocales } from 'expo-localization';
import * as SystemUI from 'expo-system-ui';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nManager, Platform, useColorScheme } from 'react-native';
import {
  createTranslator, isRtl, LOCALES, matchLocale, MODES, palettes, type Locale, type Mode, type Palette, type AppInfo, type Profile, type ThemeName, type Translate,
} from '@whsto/core';

type Theme = Profile['theme'];
export const REACTION_SOUNDS = ['off', 'on', 'voice'] as const;
type ReactionSound = (typeof REACTION_SOUNDS)[number];
interface Preferences {
  t: Translate;
  /** The words an administrator changed, once they are known. */
  setTexts: (texts: AppInfo['texts'] | undefined) => void;
  locale: Locale;
  rtl: boolean;
  theme: Theme;
  scheme: ThemeName;
  /** The colors in use. */
  p: Palette;
  /** Joins short facts with the language's own comma. */
  join: (...parts: string[]) => string;
  setLocale: (locale: Locale) => void;
  setTheme: (theme: Theme) => void;
  /** Whether the character is shown on this phone. */
  mascot: boolean;
  setMascot: (shown: boolean) => void;
  /** What a reaction of the character sounds like on this phone. */
  reactionSound: ReactionSound;
  setReactionSound: (value: ReactionSound) => void;
  /** How answers are written, until it is changed. */
  mode: Mode;
  setMode: (value: Mode) => void;
}
const Context = createContext<Preferences | null>(null);
const LOCALE_KEY = 'whsto.locale';
const THEME_KEY = 'whsto.theme';
const MASCOT_KEY = 'whsto.mascot';
const REACTION_KEY = 'whsto.reaction-sound';
const MODE_KEY = 'whsto.mode';

/** The layout direction belongs to the native side and changes only when the app reloads. */
function applyDirection(rtl: boolean): boolean {
  if (Platform.OS === 'web') {
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    return false;
  }
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return true;
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [locale, setLocaleState] = useState<Locale | null>(null);
  const [theme, setThemeState] = useState<Theme>('dark');
  const [mascot, setMascotState] = useState(true);
  const [reactionSound, setReactionSoundState] = useState<ReactionSound>('on');
  const [mode, setModeState] = useState<Mode>('balanced');

  useEffect(() => {
    void AsyncStorage.multiGet([LOCALE_KEY, THEME_KEY, MASCOT_KEY, REACTION_KEY, MODE_KEY]).catch(() => []).then((saved) => {
      const [language, appearance, character, sound, way] = saved.map(([, value]) => value);
      const next = LOCALES.find((l) => l === language) ?? matchLocale(getLocales().map((l) => l.languageTag));
      if (appearance === 'light' || appearance === 'system') setThemeState(appearance);
      if (character === 'off') setMascotState(false);
      setReactionSoundState(REACTION_SOUNDS.find((x) => x === sound) ?? 'on');
      setModeState(MODES.find((x) => x === way) ?? 'balanced');
      // First launch in a right-to-left language on a left-to-right phone.
      if (applyDirection(isRtl(next))) void AsyncStorage.setItem(LOCALE_KEY, next).then(() => reloadAppAsync());
      setLocaleState(next);
    });
  }, []);

  const scheme: ThemeName = theme === 'system' ? (system === 'light' ? 'light' : 'dark') : theme;
  useEffect(() => { void SystemUI.setBackgroundColorAsync(palettes[scheme].bg); }, [scheme]);

  const setLocale = useCallback((value: Locale) => {
    void AsyncStorage.setItem(LOCALE_KEY, value).then(() => {
      if (applyDirection(isRtl(value))) return reloadAppAsync();
      setLocaleState(value);
    });
  }, []);
  const setTheme = useCallback((value: Theme) => {
    void AsyncStorage.setItem(THEME_KEY, value);
    setThemeState(value);
  }, []);
  const setMascot = useCallback((shown: boolean) => {
    void AsyncStorage.setItem(MASCOT_KEY, shown ? 'on' : 'off');
    setMascotState(shown);
  }, []);
  const setReactionSound = useCallback((next: ReactionSound) => {
    void AsyncStorage.setItem(REACTION_KEY, next);
    setReactionSoundState(next);
  }, []);
  const setMode = useCallback((next: Mode) => {
    void AsyncStorage.setItem(MODE_KEY, next);
    setModeState(next);
  }, []);
  const [texts, setTexts] = useState<AppInfo['texts'] | undefined>();
  const value = useMemo(() => (locale ? {
    t: createTranslator(locale, texts?.[locale]), setTexts, locale, rtl: isRtl(locale), theme, scheme, p: palettes[scheme], setLocale, setTheme, mascot, setMascot, reactionSound, setReactionSound, mode, setMode,
    join: (...parts: string[]) => parts.join(locale === 'ar' ? '، ' : ', '),
  } : null), [locale, texts, theme, scheme, setLocale, setTheme, mascot, setMascot, reactionSound, setReactionSound, mode, setMode]);
  return value ? <Context.Provider value={value}>{children}</Context.Provider> : null;
}
export function useUi(): Preferences {
  const value = useContext(Context);
  if (!value) throw new Error('PreferencesProvider is missing');
  return value;
}
export const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
