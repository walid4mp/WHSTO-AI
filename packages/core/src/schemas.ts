import { z } from 'zod';
import { MODES } from './admin.ts';
import { characterSchema, FAMILY_IDS } from './character.ts';
import { REACTION_IDS, type ReactionId } from './reactions.ts';

const isTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const LOCALES = ['ar', 'en', 'fr'] as const;
export const localeSchema = z.enum(LOCALES);
export const timezoneSchema = z.string().max(64).refine(isTimezone, 'invalid timezone');
const isoDate = z.iso.datetime({ offset: true });
const title = z.string().trim().min(1).max(200);

export const PRIORITIES = ['low', 'medium', 'high'] as const;
export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export const RECURRENCES = ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const;

/** Small English letters, digits and _, starting with a letter. */
export const USERNAME = /^[a-z][a-z0-9_]{2,19}$/;
export const profileUpdateSchema = z.strictObject({
  display_name: z.string().trim().max(80),
  locale: localeSchema,
  theme: z.enum(['dark', 'light', 'system']),
  timezone: timezoneSchema,
  memory_enabled: z.boolean(),
  notifications_enabled: z.boolean(),
  username: z.string().trim().toLowerCase().regex(USERNAME).nullable(),
  notify_creations: z.boolean(),
  notify_account: z.boolean(),
  notify_news: z.boolean(),
  notify_promos: z.boolean(),
  character: characterSchema,
}).partial();

export const taskCreateSchema = z.strictObject({
  title,
  notes: z.string().max(4000).default(''),
  due_at: isoDate.nullable().default(null),
  priority: z.enum(PRIORITIES).default('medium'),
});
export const taskUpdateSchema = z.strictObject({
  title,
  notes: z.string().max(4000),
  due_at: isoDate.nullable(),
  priority: z.enum(PRIORITIES),
  status: z.enum(TASK_STATUSES),
}).partial();

export const reminderCreateSchema = z.strictObject({
  title,
  remind_at: isoDate,
  timezone: timezoneSchema,
  recurrence: z.enum(RECURRENCES).default('none'),
  task_id: z.uuid().nullable().default(null),
});
export const reminderUpdateSchema = z.strictObject({
  title,
  remind_at: isoDate,
  timezone: timezoneSchema,
  recurrence: z.enum(RECURRENCES),
  status: z.enum(['active', 'paused']),
}).partial();

export const memorySchema = z.strictObject({ content: z.string().trim().min(1).max(500) });

export const documentCreateSchema = z.strictObject({
  tool: z.string().max(40).default('draft'),
  title: z.string().trim().max(200).default(''),
  content: z.string().min(1).max(100_000),
});
export const documentUpdateSchema = z.strictObject({
  title: z.string().trim().max(200),
  content: z.string().min(1).max(100_000),
}).partial();

export const chatRequestSchema = z.strictObject({
  /** Chosen by the client and used as the message id, so a retried request cannot post twice. */
  request_id: z.uuid(),
  conversation_id: z.uuid().nullable().default(null),
  content: z.string().trim().max(32_000).default(''),
  attachment_ids: z.array(z.uuid()).max(8).default([]),
  regenerate: z.boolean().default(false),
  search: z.boolean().default(false),
  voice: z.boolean().default(false),
  mode: z.enum(MODES).default('balanced'),
  timezone: timezoneSchema.default('UTC'),
  locale: localeSchema.default('en'),
}).refine((r) => (r.regenerate ? r.conversation_id !== null : r.content.length > 0 || r.attachment_ids.length > 0), 'empty message');

/** What the assistant may propose. Nothing here runs until the user approves it. */
export const actionPayloads = {
  create_task: z.strictObject({
    title,
    notes: z.string().max(4000).default(''),
    due_at: isoDate.nullable().default(null),
    priority: z.enum(PRIORITIES).default('medium'),
  }),
  create_reminder: z.strictObject({
    title,
    remind_at: isoDate,
    timezone: timezoneSchema,
    recurrence: z.enum(RECURRENCES).default('none'),
  }),
  save_memory: memorySchema,
  draft_message: z.strictObject({
    recipient: z.string().trim().max(200).default(''),
    subject: z.string().trim().max(200).default(''),
    body: z.string().trim().min(1).max(20_000),
  }),
  github_comment: z.strictObject({
    /** owner/name#number */
    recipient: z.string().trim().regex(/^[\w.-]{1,100}\/[\w.-]{1,100}#\d{1,9}$/),
    body: z.string().trim().min(1).max(20_000),
  }),
} as const;
export type ActionType = keyof typeof actionPayloads;
/** Every detail of an action, in the order people read it before approving. */
export const ACTION_FIELDS = {
  create_task: ['title', 'due_at', 'priority', 'notes'],
  create_reminder: ['title', 'remind_at', 'recurrence', 'timezone'],
  save_memory: ['content'],
  draft_message: ['recipient', 'subject', 'body'],
  github_comment: ['recipient', 'body'],
} as const satisfies Record<ActionType, readonly string[]>;
export type ActionField = (typeof ACTION_FIELDS)[ActionType][number];
export const ACTION_TYPES = Object.keys(actionPayloads) as ActionType[];

export const decisionSchema = z.strictObject({
  decision: z.enum(['approved', 'rejected']),
  payload_hash: z.string().length(64),
});

export const STUDIO_TOOLS = [
  'article', 'email', 'post', 'product', 'summary', 'rewrite',
  'proofread', 'translate', 'report', 'plan', 'ideas', 'creative',
] as const;
export type StudioTool = (typeof STUDIO_TOOLS)[number];
export const TONES = ['neutral', 'formal', 'friendly', 'persuasive'] as const;
export const LENGTHS = ['short', 'medium', 'long'] as const;
/** Tools that work on supplied text rather than writing from a brief. */
export const STUDIO_TEXT_TOOLS: readonly StudioTool[] = ['summary', 'rewrite', 'proofread', 'translate'];

export const studioRequestSchema = z.strictObject({
  tool: z.enum(STUDIO_TOOLS),
  input: z.string().trim().min(1).max(40_000),
  audience: z.string().trim().max(200).default(''),
  tone: z.enum(TONES).default('neutral'),
  length: z.enum(LENGTHS).default('medium'),
  language: localeSchema,
});

export const DEPTHS = ['fast', 'deep'] as const;
/** How old a page may be. */
export const PERIODS = ['any', 'day', 'week', 'month', 'year'] as const;
export type Depth = (typeof DEPTHS)[number];
export type Period = (typeof PERIODS)[number];
/** The most searches one deep question uses. */
export const DEEP_SEARCHES = 6;
export const searchRequestSchema = z.strictObject({
  query: z.string().trim().min(2).max(2000),
  /** A quick answer from one search, or several searches, whole pages and a check of the citations. */
  depth: z.enum(DEPTHS).default('fast'),
  period: z.enum(PERIODS).default('any'),
  attachment_ids: z.array(z.uuid()).max(5).default([]),
  locale: localeSchema,
});
export const speakRequestSchema = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  /** Someone of the character's family, and the feeling to say it with. */
  who: z.enum(FAMILY_IDS).default('whsto'),
  mood: z.enum(REACTION_IDS as [ReactionId, ...ReactionId[]]).nullable().default(null),
});
export const pushTokenSchema = z.strictObject({
  token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]+\]$/),
  platform: z.enum(['ios', 'android']),
});

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Vision models reject larger images; clients resize before uploading. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
/** Source code that can be added as a file. It is read as text and never run. */
export const CODE_EXTENSIONS = ['js', 'jsx', 'ts', 'tsx', 'mjs', 'py', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'hpp', 'cs', 'go', 'rs', 'rb', 'php', 'dart', 'sql', 'sh', 'html', 'css', 'json', 'xml', 'yaml', 'yml', 'toml', 'log', 'diff', 'patch'] as const;
export const FILE_ACCEPT = `.pdf,.docx,.xlsx,.pptx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,${CODE_EXTENSIONS.map((e) => `.${e}`).join(',')}`;
/** Files whose sums the server can calculate exactly. */
export const TABLE_TYPES = ['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
export const isTable = (file: { mime: string }) => TABLE_TYPES.includes(file.mime);
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';
