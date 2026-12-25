'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createTranslator, isRtl, LOCALES, matchLocale, MODES, type Locale, type Mode, type AppInfo, type Profile, type Translate } from '@whsto/core';

import { LOCALE_KEY, MASCOT_KEY, MODE_KEY, REACTION_KEY, THEME_KEY } from './preferences-boot';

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
  setLocale: (locale: Locale) => void;
  setTheme: (theme: Theme) => void;
  /** Whether the character is shown on this device. */
  mascot: boolean;
  setMascot: (shown: boolean) => void;
  /** What a reaction of the character sounds like on this device. */
  reactionSound: ReactionSound;
  setReactionSound: (value: ReactionSound) => void;
  /** How answers are written, until it is changed. */
  mode: Mode;
  setMode: (value: Mode) => void;
}
const Context = createContext<Preferences | null>(null);

function stored<T extends string>(key: string, allowed: readonly T[]): T | null {
  try {
    const value = localStorage.getItem(key) as T | null;
    return value && allowed.includes(value) ? value : null;
  } catch {
    return null;
  }
}
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: the choice lasts until the page closes.
  }
};

/** Rendered on the client only (see Providers), so it can read browser state directly. */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => stored(LOCALE_KEY, LOCALES) ?? matchLocale(navigator.languages));
  const [theme, setThemeState] = useState<Theme>(() => stored(THEME_KEY, ['dark', 'light', 'system'] as const) ?? 'dark');

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl(locale) ? 'rtl' : 'ltr';
  }, [locale]);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'light' : 'dark') : theme;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  const setLocale = useCallback((value: Locale) => {
    store(LOCALE_KEY, value);
    setLocaleState(value);
  }, []);
  const setTheme = useCallback((value: Theme) => {
    store(THEME_KEY, value);
    setThemeState(value);
  }, []);
  const [mascot, setMascotState] = useState(() => stored(MASCOT_KEY, ['off'] as const) !== 'off');
  const setMascot = useCallback((shown: boolean) => {
    store(MASCOT_KEY, shown ? 'on' : 'off');
    setMascotState(shown);
  }, []);
  const [reactionSound, setReactionSoundState] = useState<ReactionSound>(() => stored(REACTION_KEY, REACTION_SOUNDS) ?? 'on');
  const setReactionSound = useCallback((next: ReactionSound) => {
    store(REACTION_KEY, next);
    setReactionSoundState(next);
  }, []);
  const [mode, setModeState] = useState<Mode>(() => stored(MODE_KEY, MODES) ?? 'balanced');
  const setMode = useCallback((next: Mode) => {
    store(MODE_KEY, next);
    setModeState(next);
  }, []);
  const [texts, setTexts] = useState<AppInfo['texts'] | undefined>();
  const value = useMemo(() => ({ t: createTranslator(locale, texts?.[locale]), setTexts, locale, rtl: isRtl(locale), theme, setLocale, setTheme, mascot, setMascot, reactionSound, setReactionSound, mode, setMode }), [locale, texts, theme, setLocale, setTheme, mascot, setMascot, reactionSound, setReactionSound, mode, setMode]);
  return <Context value={value}>{children}</Context>;
}
export function usePreferences(): Preferences {
  const value = useContext(Context);
  if (!value) throw new Error('PreferencesProvider is missing');
  return value;
}
export const useT = () => usePreferences().t;
export const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
