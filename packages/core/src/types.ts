import type { PRIORITIES, RECURRENCES, TASK_STATUSES, ActionType, LOCALES } from './schemas.ts';
import type { Role, USAGE_KINDS } from './admin.ts';
import type { Media } from './media.ts';
import type { CharacterSettings } from './character.ts';

export type Locale = (typeof LOCALES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type Recurrence = (typeof RECURRENCES)[number];
export type UsageKind = (typeof USAGE_KINDS)[number];

export interface Capabilities {
  text: boolean;
  vision: boolean;
  stt: boolean;
  tts: boolean;
  search: boolean;
  /** Making pictures, changing one, and leaving out its background. */
  image: boolean;
  image_edit: boolean;
  image_cutout: boolean;
  /** Enlarging needs no model. Missing on older servers, which always allow it. */
  enlarge?: boolean;
  /** Cleaning, cutting and joining sound, which need no model. */
  audio_tools: boolean;
  /** Transcripts with times. */
  subtitles: boolean;
  /** Montage, adverts and character scenes, which need no model. */
  video_tools: boolean;
  /** Films from words, and pictures brought to life. */
  video: boolean;
  video_animate: boolean;
  /** True when answers come from the built-in test provider instead of a real model. */
  mock: boolean;
}
export interface Profile {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  locale: Locale;
  theme: 'dark' | 'light' | 'system';
  timezone: string;
  memory_enabled: boolean;
  notifications_enabled: boolean;
  username: string | null;
  notify_creations: boolean;
  notify_account: boolean;
  notify_news: boolean;
  /** Offers are sent only after a clear yes. */
  notify_promos: boolean;
  character: CharacterSettings;
  role: Role;
}
export interface Session {
  id: string;
  created_at: string;
  last_active_at: string;
  user_agent: string | null;
  ip: string | null;
  is_current: boolean;
}
export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  snippet?: string | null;
}
export interface Source {
  title: string;
  url: string;
  snippet: string;
  published_at: string | null;
  /** What sort of site it is on. Missing on answers from before this was recorded. */
  kind?: SourceKind;
  /** Whether the answer cites it. */
  cited?: boolean;
}
export const SOURCE_KINDS = ['official', 'academic', 'reference', 'news', 'web', 'community', 'file'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const RESEARCH_STEPS = ['plan', 'search', 'read', 'write', 'check'] as const;
export type ResearchStep = (typeof RESEARCH_STEPS)[number];
export interface GitHubStatus { available: boolean; login: string | null }
export interface GitHubCode { handle: string; code: string; url: string; expires_in: number; interval: number }
/** A sentence that its own sources do not clearly support. */
export interface Doubt { claim: string; reason: string }
export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size_bytes: number;
  kind: 'image' | 'document';
  status: 'ready' | 'no_text' | 'failed';
  truncated: boolean;
  created_at: string;
  url?: string | null;
}
export interface ActionProposal {
  id: string;
  type: ActionType;
  payload: Record<string, unknown>;
  payload_hash: string;
  origin: 'chat' | 'file';
  status: 'pending' | 'executed' | 'rejected' | 'failed';
  message_id: string | null;
  expires_at: string;
  created_at: string;
}
export interface ActionLog {
  id: number;
  event: 'proposed' | 'edited' | 'approved' | 'rejected' | 'executed' | 'failed';
  payload_hash: string;
  detail: Record<string, unknown>;
  created_at: string;
}
export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'streaming' | 'complete' | 'stopped' | 'error';
  error_code: string | null;
  model: string | null;
  provider: string | null;
  sources: Source[];
  created_at: string;
  attachments: Attachment[];
  actions: ActionProposal[];
  /** Pictures made for this answer. Missing from servers that cannot. */
  creations?: Creation[];
}
/** Enough to look the picture up; its link comes from `/v1/media/:id`. */
export type Creation = Pick<Media, 'id' | 'prompt' | 'status'>;
export interface Memory { id: string; content: string; source: 'user' | 'action'; created_at: string; updated_at: string }
export interface Task {
  id: string;
  title: string;
  notes: string;
  due_at: string | null;
  priority: Priority;
  status: TaskStatus;
  source: 'user' | 'action';
  completed_at: string | null;
  created_at: string;
}
export interface Reminder {
  id: string;
  title: string;
  task_id: string | null;
  remind_at: string;
  timezone: string;
  recurrence: Recurrence;
  status: 'active' | 'paused' | 'completed';
  last_fired_at: string | null;
}
export interface Doc { id: string; tool: string; title: string; content: string; source: 'user' | 'action'; updated_at: string }
export interface AppNotification {
  id: string;
  type: 'reminder' | 'system' | 'creation' | 'account' | 'security' | 'support' | 'news' | 'promo';
  /** Set when the app words the notice itself, see `noticeText`. */
  code: string | null;
  data: Record<string, unknown>;
  /** A page of the app or an https address. */
  link: string | null;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}
export interface UsageRow {
  kind: UsageKind;
  day: { used: number; limit: number };
  month: { used: number; limit: number };
}
export interface Usage {
  rows: UsageRow[]; day_resets_at: string; month_resets_at: string;
  /** What models did for this person this month, each in its own unit. */
  totals: { tokens: number; images: number; video_seconds: number; audio_seconds: number; speech_chars: number; searches: number };
}
export interface Page<T> { items: T[]; next: string | null }

export type StreamEvent =
  | { type: 'start'; conversation: Conversation; user_message_id: string; assistant_id: string }
  | { type: 'delta'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'sources'; sources: Source[] }
  | { type: 'step'; step: ResearchStep; details: string[] }
  | { type: 'check'; claims: number; doubts: Doubt[] }
  | { type: 'action'; action: ActionProposal }
  | { type: 'creation'; creation: Creation }
  | { type: 'title'; title: string }
  | { type: 'done'; status: Message['status'] }
  | { type: 'error'; code: string };
