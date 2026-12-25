import { z } from 'zod';
import type { UsageKind } from './types.ts';
import { platformSettings, type PlatformSettings } from './platform.ts';
import type { Subscription } from './billing.ts';

/** What people have an allowance of. `video` is counted in seconds, the others in times. */
export const USAGE_KINDS = ['message', 'image', 'file', 'voice', 'search', 'create', 'video'] as const;
/** Lowest first. The database holds the same order and makes the final decision. */
export const ROLES = ['user', 'support', 'moderator', 'admin', 'super_admin', 'platform_owner'] as const;
export type Role = (typeof ROLES)[number];
/** The lowest role allowed to do each thing. The interface uses it to hide what a person cannot do. */
export const NEEDS = {
  overview: 'support', users: 'support', suspend: 'moderator',
  limits: 'admin', models: 'admin', audit: 'admin',
  grants: 'admin',
  analytics: 'support', support: 'support', content: 'admin', storage: 'admin', faults: 'admin', security: 'admin',
  roles: 'super_admin', settings: 'super_admin', approve: 'super_admin', billing: 'super_admin',
} as const satisfies Record<string, Role>;
export type Permission = keyof typeof NEEDS;
export const rank = (role: Role) => ROLES.indexOf(role);
export const may = (role: Role | undefined, what: Permission) => !!role && rank(role) >= rank(NEEDS[what]);
/** Nobody acts on themselves or on someone of their own rank, except the owner on others. */
export const outranks = (actor: Role, target: Role) => actor === 'platform_owner' || rank(actor) > rank(target);

/** How the assistant should work on an answer. */
export const MODES = ['balanced', 'fast', 'smart', 'research', 'creative', 'coding'] as const;
export type Mode = (typeof MODES)[number];
export const STRENGTHS = [...MODES, 'voice'] as const;

export const roleChangeSchema = z.strictObject({ role: z.enum(ROLES) });
export const suspensionSchema = z.strictObject({ suspended: z.boolean(), reason: z.string().trim().max(300).default('') });
const amount = z.number().int().min(0).max(10_000_000);
export const limitSchema = z.strictObject({ kind: z.enum(USAGE_KINDS), daily: amount, monthly: amount });
/** Null for both removes a person's own limits. */
export const userLimitSchema = z.strictObject({ kind: limitSchema.shape.kind, daily: amount.nullable(), monthly: amount.nullable() })
  .refine((l) => (l.daily === null) === (l.monthly === null), 'both or neither');
export const settingSchema = z.discriminatedUnion('key', [
  ...platformSettings,
  z.strictObject({ key: z.literal('daily_budget_usd'), value: z.number().min(0).max(100_000) }),
  z.strictObject({ key: z.literal('paid_models'), value: z.boolean() }),
  z.strictObject({ key: z.literal('payments_enabled'), value: z.boolean() }),
]);
export type SettingChange = z.input<typeof settingSchema>;
const usd = z.number().min(0).max(100_000);
const words = (max: number) => z.string().trim().max(max).nullable();
export const modelUpdateSchema = z.strictObject({
  enabled: z.boolean(), approved: z.boolean(), priority: z.number().int().min(0).max(1000), tier: z.enum(['smart', 'fast']), vision: z.boolean(),
  display_name: words(120), billing: z.enum(['free', 'paid']), strengths: z.array(z.enum(STRENGTHS)).max(7),
  languages: z.array(z.string().regex(/^[a-z]{2,3}$/)).max(100),
  context_tokens: z.number().int().positive().nullable(), max_output_tokens: z.number().int().positive().nullable(),
  quality: z.number().int().min(1).max(5).nullable(), free_quota: words(200), licence: words(200), commercial_use: z.boolean().nullable(), notes: words(1000),
  input_usd_per_mtok: usd, output_usd_per_mtok: usd, cached_usd_per_mtok: usd, unit_usd: usd,
  /** The lowest plan that may use it, by rank. 0 is everybody. */
  min_rank: z.number().int().min(0).max(100),
}).partial().refine((c) => Object.keys(c).length > 0, 'nothing to change');
export type ModelUpdate = z.infer<typeof modelUpdateSchema>;

export interface AdminUser {
  id: string; email: string; display_name: string | null; role: Role;
  suspended_at: string | null; suspended_reason: string | null;
  confirmed: boolean; created_at: string; last_sign_in_at: string | null;
}
export interface AdminLimit { kind: UsageKind; daily: number; monthly: number }
export interface AdminUserDetail {
  user: AdminUser;
  limits: { kind: UsageKind; daily: number; monthly: number; /** Where it comes from: set for this person, their plan, or what everyone gets. */
    source: 'own' | 'plan' | 'everyone'; used_today: number; used_month: number }[];
  plan_id: string; subscriptions: Subscription[]; credits: number; storage_used: number;
}
export interface AdminOverview {
  users: number; new_users_7d: number; active_users_7d: number; suspended: number;
  messages_today: number; cost_today_usd: number; budget_usd: number;
  days: { day: string; messages: number; cost_usd: number }[];
  models: { provider: string; model: string; calls: number; errors: number; median_ms: number; tokens: number; cost_usd: number }[];
}
export interface AdminModel extends Required<Omit<ModelUpdate, 'approved'>> {
  id: number; provider_id: string; model: string; capability: 'text' | 'stt' | 'tts' | 'embeddings' | 'search' | 'image' | 'video';
  approved_at: string | null; last_seen_at: string | null;
  /** Its provider has a key on the server and is switched on. */
  ready: boolean;
  /** It failed a moment ago and is tried last for a few minutes. */
  resting: boolean;
}
export interface AdminProvider {
  id: string; display_name: string; enabled: boolean; billing: 'free' | 'paid'; terms_url: string | null;
  connected: boolean; can_list: boolean;
}
export interface AdminModels { providers: AdminProvider[]; models: AdminModel[] }
export interface ModelTest { ok: boolean; latency_ms: number; error: string | null }
export interface AdminSettings extends PlatformSettings { daily_budget_usd: number; paid_models: boolean; limits: AdminLimit[] }
export interface AuditEntry {
  id: number; actor_id: string | null; actor: string | null; actor_role: string; action: string;
  target_type: string; target_id: string | null; detail: Record<string, unknown>; ip: string | null; created_at: string;
}
