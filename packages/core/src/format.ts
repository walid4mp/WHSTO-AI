import type { Locale, Task } from './types.ts';

/** Latin digits in every locale, so times and counts read the same in mixed text. */
const tag = (locale: Locale) => (locale === 'ar' ? 'ar-u-nu-latn' : locale);

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const dayDifference = (a: Date, b: Date) =>
  Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / 86_400_000);

export function formatTime(iso: string | Date, locale: Locale) {
  return new Intl.DateTimeFormat(tag(locale), { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}
export function formatDate(iso: string | Date, locale: Locale) {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(tag(locale), { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(d);
}
// The phone's JavaScript engine has only DateTimeFormat, NumberFormat and Collator in Intl.
// Anything else there throws, so relative days and size units are spelled out here.
const DAYS: Record<Locale, readonly [string, string, string]> = {
  ar: ['أمس', 'اليوم', 'غدًا'], en: ['Yesterday', 'Today', 'Tomorrow'], fr: ['Hier', 'Aujourd’hui', 'Demain'],
};
const UNITS: Record<Locale, { kb: string; mb: string }> = {
  ar: { kb: 'كيلوبايت', mb: 'م.ب' }, en: { kb: 'kB', mb: 'MB' }, fr: { kb: 'ko', mb: 'Mo' },
};

/** "Today 14:30", "Yesterday 09:00", "12 Mar 18:00" */
export function formatMoment(iso: string, locale: Locale, now = new Date()) {
  const d = new Date(iso);
  const day = DAYS[locale][dayDifference(d, now) + 1];
  return `${day ?? formatDate(d, locale)} ${formatTime(d, locale)}`;
}
export const formatNumber = (n: number, locale: Locale) => new Intl.NumberFormat(locale === 'ar' ? 'ar-u-nu-latn' : locale).format(n);
/** Written the English way inside Arabic text, where other forms of the sign end up scrambled. */
export const formatUsd = (n: number, locale: Locale) => {
  const amount = new Intl.NumberFormat(locale === 'fr' ? 'fr' : 'en', { style: 'currency', currency: 'USD', maximumFractionDigits: n > 0 && n < 1 ? 4 : 2 }).format(n);
  return locale === 'ar' ? `\u2066${amount}\u2069` : amount;
};
/** An amount in any currency, written the English way inside Arabic text. */
export const formatPrice = (n: number, currency: string, locale: Locale) => {
  const amount = new Intl.NumberFormat(locale === 'fr' ? 'fr' : 'en', { style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
  return locale === 'ar' ? `\u2066${amount}\u2069` : amount;
};
export function formatBytes(bytes: number, locale: Locale) {
  const mb = bytes >= 1024 * 1024;
  const number = new Intl.NumberFormat(tag(locale), { maximumFractionDigits: mb ? 1 : 0 }).format(Math.max(1, bytes / (mb ? 1024 * 1024 : 1024)));
  return `${number} ${UNITS[locale][mb ? 'mb' : 'kb']}`;
}

export type TaskGroup = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done';
export function groupTasks(tasks: Task[], now = new Date()): Record<TaskGroup, Task[]> {
  const groups: Record<TaskGroup, Task[]> = { overdue: [], today: [], week: [], later: [], none: [], done: [] };
  for (const task of tasks) {
    if (task.status === 'done') groups.done.push(task);
    else if (!task.due_at) groups.none.push(task);
    else {
      const diff = dayDifference(new Date(task.due_at), now);
      groups[diff < 0 ? 'overdue' : diff === 0 ? 'today' : diff < 7 ? 'week' : 'later'].push(task);
    }
  }
  return groups;
}

/** <input type="datetime-local"> speaks local time without a zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

export function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => void } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Strips Markdown so text can be read aloud. */
export function speakable(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, '')
    .replace(/[*_`#>|]/g, '')
    // The character acts emoji out; a voice would read their names.
    .replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f/gu, '')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, 4000);
}

/** Models write math as \( \) and \[ \] as often as with dollars; the renderers read dollars. Code is left alone. */
export function normalizeMath(markdown: string): string {
  return markdown.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `\n$$\n${m.trim()}\n$$\n`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m: string) => `$${m.trim()}$`))).join('');
}
