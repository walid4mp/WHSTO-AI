import type { Locale } from '../types.ts';
import { ar } from './ar.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;

/** To add a language: add a file, list it here and in LOCALES (schemas.ts). Types flag missing keys. */
export const dictionaries: Record<Locale, Messages> = { ar, en, fr };
export const localeNames: Record<Locale, string> = { ar: 'العربية', en: 'English', fr: 'Français' };
const RTL: readonly Locale[] = ['ar'];
export const isRtl = (locale: Locale) => RTL.includes(locale);

export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

/** `own` holds the words an administrator changed. */
export function createTranslator(locale: Locale, own?: Record<string, string>): Translate {
  const dictionary = dictionaries[locale];
  return (key, params) => {
    const text = own?.[key] ?? dictionary[key];
    return params ? text.replace(/\{(\w+)\}/g, (all, name: string) => String(params[name] ?? all)) : text;
  };
}

export function matchLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const base = tag.toLowerCase().split('-')[0];
    if (base && base in dictionaries) return base as Locale;
  }
  return 'en';
}

const ERROR_KEYS = new Set(Object.keys(en).filter((k) => k.startsWith('error.')));
export function errorKey(error: unknown): MessageKey {
  const code = (error as { code?: string } | null)?.code;
  const key = `error.${code}`;
  return ERROR_KEYS.has(key) ? (key as MessageKey) : 'error.server_error';
}

const AUTH_ERRORS: Record<string, MessageKey> = {
  invalid_credentials: 'auth.error.credentials',
  user_banned: 'auth.error.suspended',
  email_not_confirmed: 'auth.error.unconfirmed',
  user_already_exists: 'auth.error.exists',
  email_exists: 'auth.error.exists',
  weak_password: 'auth.error.weak',
  same_password: 'auth.error.same',
  otp_expired: 'auth.error.code',
  over_request_rate_limit: 'auth.error.rate',
  over_email_send_rate_limit: 'auth.error.rate',
  email_address_invalid: 'auth.error.email',
  validation_failed: 'auth.error.email',
};
export function authErrorKey(error: { code?: string | undefined } | null): MessageKey {
  return AUTH_ERRORS[error?.code ?? ''] ?? 'auth.error.other';
}
