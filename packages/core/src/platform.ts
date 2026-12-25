import { z } from 'zod';
import { OUTFIT_IDS, type OutfitId } from './character.ts';
import { dictionaries, type MessageKey } from './i18n/index.ts';
import type { Role } from './admin.ts';
import type { Locale } from './types.ts';
import type { Words } from './billing.ts';

/** What an administrator can switch off for everybody. Everything is on until then. */
export const FEATURES = ['chat', 'voice', 'files', 'studio', 'search', 'github', 'images', 'videos', 'audio', 'family'] as const;
export type Feature = (typeof FEATURES)[number];

/** The pages that are nothing without a feature. Files, chats and creations stay open: what one has is still there. */
export const PAGES: Record<string, Feature> = { '/voice': 'voice', '/studio': 'studio', '/search': 'search' };

export const CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const;
/** Where the mark sits and how strong it is. The bounds keep it readable; nothing removes it. */
export const lookSchema = z.strictObject({ corner: z.enum(CORNERS), size: z.number().min(0.8).max(1.6), opacity: z.number().min(0.7).max(1) });
export type MarkLook = z.infer<typeof lookSchema>;
export const DEFAULT_LOOK: MarkLook = { corner: 'bottom-right', size: 1, opacity: 0.9 };

export const platformSettings = [
  z.strictObject({ key: z.literal('features'), value: z.partialRecord(z.enum(FEATURES), z.boolean()) }),
  z.strictObject({ key: z.literal('maintenance'), value: z.boolean() }),
  z.strictObject({ key: z.literal('support_open'), value: z.boolean() }),
  z.strictObject({ key: z.literal('watermark'), value: lookSchema }),
  // The first outfit is what everybody falls back to.
  z.strictObject({ key: z.literal('wardrobe_off'), value: z.array(z.enum(OUTFIT_IDS as [OutfitId, ...OutfitId[]]).refine((id) => id !== 'classic')).max(OUTFIT_IDS.length) }),
] as const;
export interface PlatformSettings { features: Partial<Record<Feature, boolean>>; maintenance: boolean; support_open: boolean; watermark: MarkLook; wardrobe_off: OutfitId[] }

const language = (max: number, min = 1) => z.string().trim().min(min).max(max);
const every = (max: number, min = 1) => z.strictObject({ ar: language(max, min), en: language(max, min), fr: language(max, min) });
/** A page of the app, or an address on the web. */
const link = z.string().trim().max(500).regex(/^(\/[a-z]|https:\/\/)/).nullable();
const moment = z.iso.datetime({ offset: true }).nullable();
export const announcementSchema = z.strictObject({
  title: every(120), body: every(500, 0), tone: z.enum(['info', 'warning']), link: link.default(null),
  starts_at: moment.default(null), ends_at: moment.default(null), enabled: z.boolean(),
}).refine((a) => !a.starts_at || !a.ends_at || new Date(a.ends_at) > new Date(a.starts_at), 'ends before it starts');
export type AnnouncementInput = z.input<typeof announcementSchema>;
export interface Announcement { id: string; title: Words; body: Words; tone: 'info' | 'warning'; link: string | null; starts_at: string; ends_at: string | null; enabled: boolean }

const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
/** A new text must exist in the app and keep the same {names}, or numbers and names would be missing from it. */
export const textSchema = z.strictObject({ key: z.string(), locale: z.enum(['ar', 'en', 'fr']), text: language(1000).nullable() })
  .refine((t) => Object.hasOwn(dictionaries.en, t.key), 'unknown text')
  .refine((t) => t.text === null || !Object.hasOwn(dictionaries.en, t.key) || names(t.text) === names(dictionaries.en[t.key as MessageKey]), 'other names');
export interface TextOverride { key: MessageKey; locale: Locale; text: string }

/** What every visitor may know, signed in or not. */
export interface AppInfo {
  features: Partial<Record<Feature, boolean>>; maintenance: boolean; support_open: boolean; wardrobe_off: OutfitId[];
  announcements: Omit<Announcement, 'enabled'>[]; texts: Partial<Record<Locale, Record<string, string>>>;
}

export const TOPICS = ['problem', 'account', 'billing', 'content', 'idea', 'other'] as const;
export type Topic = (typeof TOPICS)[number];
const words = z.string().trim().min(1).max(4000);
export const askSchema = z.strictObject({ topic: z.enum(TOPICS), subject: z.string().trim().min(1).max(150), body: words });
export const replySchema = z.strictObject({ body: words });
export const answerSchema = z.strictObject({ body: words.nullable(), close: z.boolean() }).refine((a) => a.body || a.close, 'nothing to do');
export const TICKET_STATES = ['open', 'answered', 'closed'] as const;
export interface Ticket { id: string; topic: Topic; subject: string; status: (typeof TICKET_STATES)[number]; created_at: string; updated_at: string }
export interface TicketDetail extends Ticket { messages: { id: number; staff: boolean; body: string; created_at: string }[] }
export interface AdminTicket extends Ticket { user_id: string; name: string | null }

export interface Analytics {
  days: { day: string; signups: number; active: number; messages: number; creations: number }[];
  locales: Record<string, number>; plans: Record<string, number>;
  tasks: { task: string; calls: number; failed: number; people: number; tokens: number; cost_usd: number; median_ms: number }[];
  creations: { kind: 'image' | 'video' | 'audio'; tool: string; total: number; failed: number; people: number; seconds: number; bytes: number }[];
  family_on: number; outfits: Record<string, number>;
}
export interface StorageReport {
  kinds: { kind: 'files' | 'image' | 'video' | 'audio'; items: number; bytes: number }[];
  buckets: { bucket: string; items: number; bytes: number }[];
  people: { id: string; name: string | null; bytes: number }[];
}
export interface Faults {
  server: { id: number; method: string; route: string; name: string; message: string; place: string | null; times: number; first_at: string; last_at: string }[];
  models: { provider: string; model: string; task: string; code: string; times: number; last_at: string }[];
  creations: { kind: string; tool: string; code: string; times: number; last_at: string }[];
  system: { uptime_s: number; memory_mb: number; node: string; ffmpeg: boolean; simulator: boolean; worker: boolean };
}
export interface SecurityReport {
  staff: { id: string; email: string; display_name: string | null; role: Role; suspended_at: string | null; last_sign_in_at: string | null }[];
  suspended: { id: string; email: string; display_name: string | null; suspended_at: string; reason: string | null }[];
  unconfirmed: number; sessions: number; open_tables: number;
  /** What the server is set up with. Never the values. */
  server: Record<'proxy' | 'origins' | 'github' | 'payments' | 'push', boolean>;
}
