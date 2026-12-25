import { z } from 'zod';
import { textIn, type Words } from './billing.ts';
import { formatMoment } from './format.ts';
import type { MessageKey, Translate } from './i18n/index.ts';
import { announcementSchema } from './platform.ts';
import type { AppNotification, Locale } from './types.ts';

const NOTICES: Record<string, MessageKey> = {
  media_failed: 'notice.media_failed', support_answer: 'notice.support_answer', credits_added: 'notice.credits_added', credits_low: 'notice.credits_low',
  plan_started: 'notice.plan_started', plan_ending: 'notice.plan_ending', plan_ended: 'notice.plan_ended', password_changed: 'notice.password_changed', email_changed: 'notice.email_changed',
};
/** The words of a notice in the reader's language. Reminders and messages from administrators bring their own. */
export function noticeText(n: Pick<AppNotification, 'code' | 'data' | 'title' | 'body'>, t: Translate, locale: Locale): { title: string; body: string } {
  if (n.code === 'media_ready') return { title: t(n.data.kind === 'video' ? 'notice.video_ready' : n.data.kind === 'audio' ? 'notice.audio_ready' : 'notice.image_ready'), body: '' };
  const key = n.code && NOTICES[n.code];
  if (!key) return { title: n.title, body: n.body };
  const { plan, at, n: count, subject } = n.data as { plan?: Words; at?: string; n?: number; subject?: string };
  const title = t(key, { ...(plan ? { name: textIn(plan, locale) } : {}), ...(at ? { time: formatMoment(at, locale) } : {}), ...(count === undefined ? {} : { n: count }) });
  return { title, body: subject ?? (n.code === 'password_changed' || n.code === 'email_changed' ? t('notice.not_you') : '') };
}

export const CAMPAIGN_KINDS = ['news', 'promo'] as const;
export const CAMPAIGN_AUDIENCES = ['all', 'free', 'plan', 'new', 'inactive', 'selected'] as const;
const shape = announcementSchema.shape;
export const campaignSchema = z.strictObject({
  kind: z.enum(CAMPAIGN_KINDS), audience: z.enum(CAMPAIGN_AUDIENCES), plan_id: z.string().max(30).nullable().default(null), users: z.array(z.uuid()).max(500).default([]),
  title: shape.title, body: shape.body, link: shape.link,
}).refine((c) => c.audience !== 'plan' || c.plan_id, 'no plan').refine((c) => c.audience !== 'selected' || c.users.length, 'nobody chosen');
export type CampaignInput = z.input<typeof campaignSchema>;
export interface Campaign { id: string; kind: (typeof CAMPAIGN_KINDS)[number]; audience: (typeof CAMPAIGN_AUDIENCES)[number]; plan_id: string | null; title: Words; body: Words; link: string | null; recipients: number; created_at: string }

/** What a person made and keeps, for their profile. */
export interface Summary { joined_at: string; images: number; videos: number; sounds: number; files: number; chats: number; storage_used: number; github: string | null }
