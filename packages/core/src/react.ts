import {
  keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient,
  type InfiniteData, type QueryClient, type UseQueryResult,
} from '@tanstack/react-query';
import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Api } from './api.ts';
import type {
  AdminModels, AdminOverview, AdminSettings, AdminUser, AdminUserDetail, AuditEntry, Mode, ModelTest, ModelUpdate, Role, SettingChange,
} from './admin.ts';
import { ApiError } from './api.ts';
import { MAX_CLIPS, type AudioRequest, type AudioTool, type CharacterMove, type ImageRequest, type ImageStyle, type ImageTool, type Media, type Ratio, type VideoRatio, type VideoRequest, type VideoTool, type Voice } from './media.ts';
import { uuid } from './format.ts';
import { estimate, type AdminBilling, type AdminPayment, type Billing, type CreditEntry, type OfferInput, type Payment, type Plan, type Purchase, type Quote, type Redeemed } from './billing.ts';
import type { AdminTicket, Analytics, Announcement, AnnouncementInput, AppInfo, Faults, Feature, MarkLook, SecurityReport, StorageReport, TextOverride, Ticket, TicketDetail, Topic } from './platform.ts';
import type { Campaign, CampaignInput, Summary } from './notices.ts';
import { characterOrder, DEFAULT_CHARACTER, readCharacter, type CharacterSettings, type FamilyId, type FamilyLine } from './character.ts';
import { reactionInAnswer, reactionsIn, type ReactionId } from './reactions.ts';
import type {
  ActionLog, ActionProposal, AppNotification, Attachment, Capabilities, Conversation, Doc, Doubt, GitHubCode, GitHubStatus, Locale, Memory, Message,
  Page, Profile, Reminder, ResearchStep, Session, Source, StreamEvent, Task, Usage, UsageKind,
} from './types.ts';

const ApiContext = createContext<Api | null>(null);
export function ApiProvider({ api, children }: { api: Api; children: ReactNode }) {
  return createElement(ApiContext.Provider, { value: api }, children);
}
export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) throw new Error('ApiProvider is missing');
  return api;
}

export const queryDefaults = {
  staleTime: 20_000,
  retry: (count: number, error: unknown) =>
    count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
};

// ───────── Reads ─────────
const read = <T>(key: string, path: string, options: { refetchInterval?: number } = {}) =>
  function useRead(): UseQueryResult<T> {
    const api = useApi();
    return useQuery({ queryKey: [key], queryFn: ({ signal }) => api.get<T>(path, signal), ...options });
  };
export const useCapabilities = read<Capabilities>('capabilities', '/v1/capabilities');
export const useProfile = read<Profile>('profile', '/v1/me');
export const useSessions = read<Session[]>('sessions', '/v1/me/sessions');
export const useMemories = read<Memory[]>('memories', '/v1/memories');
export const useTasks = read<Task[]>('tasks', '/v1/tasks');
export const useReminders = read<Reminder[]>('reminders', '/v1/reminders');
export const useDocuments = read<Doc[]>('documents', '/v1/documents');
export const useUsage = read<Usage>('usage', '/v1/usage');
export const useNotifications = read<AppNotification[]>('notifications', '/v1/notifications', { refetchInterval: 45_000 });

function usePaged<T>(key: readonly unknown[], path: string, every?: (items: T[]) => number | false) {
  const api = useApi();
  const query = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<T>>(path + (pageParam ? `${path.includes('?') ? '&' : '?'}before=${encodeURIComponent(pageParam)}` : ''), signal),
    getNextPageParam: (last) => last.next,
    placeholderData: keepPreviousData,
    ...(every ? { refetchInterval: (q: { state: { data?: unknown } }) => every((q.state.data as InfiniteData<Page<T>> | undefined)?.pages.flatMap((p) => p.items) ?? []) } : {}),
  });
  return { ...query, items: (query.data as InfiniteData<Page<T>> | undefined)?.pages.flatMap((p) => p.items) ?? [] };
}
export const useConversations = (search = '') =>
  usePaged<Conversation>(['conversations', search], `/v1/conversations${search ? `?q=${encodeURIComponent(search)}` : ''}`);
export const useFiles = () => usePaged<Attachment>(['files'], '/v1/files');
export const useActions = (status: 'pending' | 'decided') => usePaged<ActionProposal>(['actions', status], `/v1/actions?status=${status}`);
export function useActionLogs(id: string, enabled: boolean) {
  const api = useApi();
  return useQuery({ queryKey: ['action-logs', id], enabled, queryFn: () => api.get<ActionLog[]>(`/v1/actions/${id}/logs`) });
}

// ───────── Creations ─────────
/** Looks again every few seconds while something is still being made. */
export const useMedia = (kind: Media['kind']) => usePaged<Media>(['media', kind], `/v1/media?kind=${kind}`, (items) => items.some((m) => m.status === 'running') && 2500);
/** One of them, followed until it is finished. */
export function useCreation(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: ['media', 'one', id], queryFn: ({ signal }) => api.get<Media>(`/v1/media/${id}`, signal),
    refetchInterval: (q) => (q.state.data?.status === 'running' && !q.state.error ? 2000 : false),
  });
}
export const useCreateImage = () => useSend((api, body: ImageRequest) => api.post<Media>('/v1/media/images', body), ['media', 'usage']);
export const useCreateVideo = () => useSend((api, body: VideoRequest) => api.post<Media>('/v1/media/videos', body), ['media', 'usage']);
export const useCreateAudio = () => useSend((api, body: AudioRequest) => api.post<Media>('/v1/media/audio', body), ['media', 'usage']);
export const useAddSound = () => useSend((api, file: Upload) => api.post<Media>('/v1/media/audio/upload', uploadForm(file)), ['media']);
export const useDeleteMedia = () => useSend((api, id: string) => api.del(`/v1/media/${id}`), ['media']);
export const mediaLink = (api: Api, id: string, purpose: 'download' | 'share') => api.get<{ url: string; mime: string }>(`/v1/media/${id}/link?purpose=${purpose}`);

/** What starting something takes from the allowance. Null is nothing. */
export interface Cost { kind: UsageKind; amount: number }
const ONE: Cost = { kind: 'create', amount: 1 };

export interface ImageSource { from: 'media' | 'file'; id: string; url: string | null }
/** The image form, the same on the web and the phone. */
export function useImageForm() {
  const { data: can } = useCapabilities();
  const create = useCreateImage();
  const [form, setForm] = useState({ tool: null as ImageTool | null, prompt: '', style: 'none' as ImageStyle, ratio: '1:1' as Ratio, source: null as ImageSource | null });
  const tools: ImageTool[] = [
    ...(can?.image ? ['generate'] as const : []), ...(can?.image_edit ? ['edit', 'variation'] as const : []),
    ...(can?.image_cutout ? ['background'] as const : []), ...(can?.enlarge === false ? [] : ['enlarge'] as const),
  ];
  const tool = form.tool && tools.includes(form.tool) ? form.tool : tools[0]!;
  const uses = { source: tool !== 'generate', prompt: tool !== 'background' && tool !== 'enlarge', style: tool !== 'background' && tool !== 'enlarge', ratio: tool === 'generate' };
  const needsPrompt = tool === 'generate' || tool === 'edit';
  const ready = !create.isPending && (!uses.source || !!form.source) && (!needsPrompt || form.prompt.trim().length > 0);
  const start = () => create.mutateAsync({
    tool, prompt: uses.prompt ? form.prompt.trim() : '', style: uses.style ? form.style : 'none', ratio: form.ratio,
    source: uses.source && form.source ? { from: form.source.from, id: form.source.id } : null,
  });
  const cost = tool === 'enlarge' ? null : ONE;
  return { can, tools, tool, uses, form, cost, set: (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change })), ready, busy: create.isPending, start };
}

export interface VideoClip { from: 'media' | 'file'; id: string; url: string | null; text: string }
/** The video form, the same on the web and the phone. */
export function useVideoForm() {
  const { data: can } = useCapabilities();
  const create = useCreateVideo();
  const [form, setForm] = useState({
    tool: null as VideoTool | null, prompt: '', title: '', call: '', ratio: '9:16' as VideoRatio, seconds: 4, clips: [] as VideoClip[], sound: null as string | null, move: 'greet' as CharacterMove,
  });
  const tools: VideoTool[] = [
    ...(can?.video_tools ? ['montage', 'advert', 'character'] as const : []), ...(can?.video_animate ? ['animate'] as const : []), ...(can?.video ? ['film'] as const : []),
  ];
  const tool = form.tool && tools.includes(form.tool) ? form.tool : tools[0] ?? 'montage';
  const many = tool === 'montage' || tool === 'advert';
  const uses = { clips: many || tool === 'animate', captions: many, title: many, call: tool === 'advert', prompt: tool !== 'montage', move: tool === 'character', limit: many ? MAX_CLIPS : 1 };
  const lengths = many ? [2, 3, 4, 6] : [4, 6, 8, 10];
  const seconds = lengths.includes(form.seconds) ? form.seconds : lengths[1]!;
  const clips = uses.clips ? form.clips.slice(0, uses.limit) : [];
  const prompt = form.prompt.trim();
  const ready = tools.length > 0 && !create.isPending && (!uses.clips || clips.length > 0) && ((tool !== 'advert' && tool !== 'film') || prompt.length > 0);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const setClips = (change: (clips: VideoClip[]) => VideoClip[]) => setForm((f) => ({ ...f, clips: change(f.clips).slice(0, MAX_CLIPS) }));
  const start = () => create.mutateAsync({
    tool, prompt: uses.prompt ? prompt : '', ratio: form.ratio, seconds, title: uses.title ? form.title.trim() : '', call: uses.call ? form.call.trim() : '',
    clips: clips.map(({ from, id, text }) => ({ from, id, text: uses.captions ? text.trim() : '' })), move: uses.move ? form.move : null, sound: uses.title ? form.sound : null,
  });
  return {
    can, tools, tool, uses, lengths, cost: tool === 'film' || tool === 'animate' ? { kind: 'video', amount: seconds } satisfies Cost : ONE, form: { ...form, seconds, clips }, set, ready, busy: create.isPending, start,
    add: (clip: Omit<VideoClip, 'text'>) => setClips((all) => (uses.limit === 1 ? [{ ...clip, text: '' }] : [...all, { ...clip, text: '' }])),
    describe: (at: number, text: string) => setClips((all) => all.map((c, i) => (i === at ? { ...c, text } : c))),
    remove: (at: number) => setClips((all) => all.filter((_, i) => i !== at)),
    earlier: (at: number) => setClips((all) => all.map((c, i) => (i === at - 1 ? all[at]! : i === at ? all[at - 1]! : c))),
  };
}

/** Sounds that can be worked on or put under a video. */
export const useSounds = () => useMedia('audio').items.filter((m) => m.status === 'ready' && m.tool !== 'subtitles');
/** The sound form, the same on the web and the phone. */
export function useAudioForm() {
  const { data: can } = useCapabilities();
  const create = useCreateAudio();
  const sounds = useSounds();
  const videos = useMedia('video').items.filter((m) => m.status === 'ready');
  const [form, setForm] = useState({ tool: null as AudioTool | null, prompt: '', voice: 'warm' as Voice, sources: [] as string[], start: '0', end: '' });
  const tools: AudioTool[] = [...(can?.tts && can.audio_tools ? ['narrate'] as const : []), ...(can?.audio_tools ? ['clean', 'trim', 'join'] as const : []), ...(can?.subtitles ? ['subtitles'] as const : [])];
  const tool = form.tool && tools.includes(form.tool) ? form.tool : tools[0] ?? 'clean';
  const choices = tool === 'subtitles' ? [...sounds, ...videos] : sounds;
  const uses = { words: tool === 'narrate', source: tool !== 'narrate', many: tool === 'join', times: tool === 'trim' };
  const sources = uses.source ? form.sources.filter((id) => choices.some((c) => c.id === id)).slice(0, uses.many ? MAX_CLIPS : 1) : [];
  const [start, end] = [Number(form.start.replace(',', '.')), Number(form.end.replace(',', '.'))];
  const ready = tools.length > 0 && !create.isPending && (uses.words ? form.prompt.trim().length > 0 : sources.length >= (uses.many ? 2 : 1)) && (!uses.times || end - start >= 0.5);
  const send = () => create.mutateAsync({ tool, prompt: uses.words ? form.prompt.trim() : '', voice: form.voice, sources, ...(uses.times ? { start, end } : {}) });
  return { can, tools, tool, uses, choices, cost: tool === 'narrate' || tool === 'subtitles' ? ONE : null, form: { ...form, sources }, set: (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change })), ready, busy: create.isPending, start: send };
}

// ───────── Plans, credits and payments ─────────
export const useBilling = read<Billing>('billing', '/v1/billing');
export const useCreditHistory = () => usePaged<CreditEntry>(['billing-credits'], '/v1/billing/credits');
export const usePayments = () => usePaged<Payment>(['billing-payments'], '/v1/billing/payments');
/** Each answers with the new state of everything, or carries it. */
function useBillingSend<V, T>(call: (api: Api, vars: V) => Promise<T>, next: (result: T) => Billing) {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: V) => call(api, vars),
    onSuccess: (result) => {
      client.setQueryData(['billing'], next(result));
      for (const k of ['usage', 'billing-credits', 'billing-payments']) void client.invalidateQueries({ queryKey: [k] });
    },
  });
}
export const useCreditSwitch = () => useBillingSend((api, auto_use: boolean) => api.patch<Billing>('/v1/billing/credits', { auto_use }), (b) => b);
export const useRedeem = () => useBillingSend((api, v: { code: string } | { offer_id: string }) => api.post<Redeemed & { billing: Billing }>('/v1/billing/redeem', v), (r) => r.billing);
export const useEndPlan = () => useBillingSend((api, id: string) => api.post<Billing>(`/v1/billing/subscriptions/${id}/end`), (b) => b);
export const useCheckout = () => useSend((api, v: Purchase) => api.post<{ id: string; url: string }>('/v1/billing/checkout', v), ['billing-payments']);
/** The price of something now. A wrong code is an error of its own, so the last good price stays. */
export function useQuote(purchase: Purchase) {
  const api = useApi();
  return useQuery({ queryKey: ['quote', purchase], queryFn: () => api.post<Quote>('/v1/billing/quote', purchase), staleTime: 0, retry: false, placeholderData: keepPreviousData });
}
/** Follows a payment after its payer comes back, until the provider has decided. */
export function usePaymentCheck(id: string | null) {
  const api = useApi();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['payment-check', id], enabled: !!id, queryFn: () => api.post<Payment>(`/v1/billing/payments/${id}/check`),
    // The API allows thirty questions in five minutes.
    refetchInterval: (q) => (q.state.data?.status === 'pending' && q.state.dataUpdateCount < 25 ? 4000 : false),
  });
  const status = query.data?.status;
  useEffect(() => {
    if (status && status !== 'pending') for (const k of ['billing', 'usage', 'billing-credits', 'billing-payments']) void client.invalidateQueries({ queryKey: [k] });
  }, [status, client]);
  return query;
}
/** What something will use, or undefined until that is known. */
export function useEstimate({ kind, amount }: Cost) {
  const usage = useUsage().data;
  const billing = useBilling().data;
  return usage && billing ? estimate(usage, billing, kind, amount) : undefined;
}

// ───────── Administration ─────────
export const useAdminOverview = read<AdminOverview>('admin-overview', '/v1/admin/overview', { refetchInterval: 60_000 });
export const useAdminModels = read<AdminModels>('admin-models', '/v1/admin/models');
export const useAdminSettings = read<AdminSettings>('admin-settings', '/v1/admin/settings');
export function useAdminBilling(enabled = true) {
  const api = useApi();
  return useQuery({ queryKey: ['admin-billing'], queryFn: ({ signal }) => api.get<AdminBilling>('/v1/admin/billing', signal), enabled });
}
export const useAdminPayments = () => usePaged<AdminPayment>(['admin-payments'], '/v1/admin/payments');
export const useAdminAnnouncements = read<Announcement[]>('admin-announcements', '/v1/admin/announcements');
export const useAdminTexts = read<TextOverride[]>('admin-texts', '/v1/admin/texts');
export const useAdminStorage = read<StorageReport>('admin-storage', '/v1/admin/storage');
export const useAdminFaults = read<Faults>('admin-faults', '/v1/admin/faults', { refetchInterval: 60_000 });
export const useAdminSecurity = read<SecurityReport>('admin-security', '/v1/admin/security');
export function useAdminAnalytics(days: number) {
  const api = useApi();
  return useQuery({ queryKey: ['admin-analytics', days], queryFn: ({ signal }) => api.get<Analytics>(`/v1/admin/analytics?days=${days}`, signal), placeholderData: keepPreviousData });
}
export const useAdminTickets = (status: Ticket['status']) => usePaged<AdminTicket>(['admin-support', status], `/v1/admin/support?status=${status}`);
export function useMarkPreview(look: MarkLook) {
  const api = useApi();
  return useQuery({ queryKey: ['admin-mark', look], queryFn: () => api.post<{ url: string }>('/v1/admin/watermark/preview', look), placeholderData: keepPreviousData, staleTime: Infinity });
}
export const useAudit = () => usePaged<AuditEntry>(['admin-audit'], '/v1/admin/audit');
export const useAdminUsers = (search: string, role: Role | null) => {
  const query = new URLSearchParams({ ...(search ? { q: search } : {}), ...(role ? { role } : {}) }).toString();
  return usePaged<AdminUser>(['admin-users', search, role], `/v1/admin/users${query ? `?${query}` : ''}`);
};
export function useAdminUser(id: string) {
  const api = useApi();
  return useQuery({ queryKey: ['admin-user', id], queryFn: ({ signal }) => api.get<AdminUserDetail>(`/v1/admin/users/${id}`, signal) });
}
/** Puts the answer, which is the new state, straight into the cache. */
function useAdminSend<V, T>(call: (api: Api, vars: V) => Promise<T>, key: (vars: V) => unknown[], refresh: string[] = []) {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: V) => call(api, vars),
    onSuccess: (data, vars) => {
      client.setQueryData(key(vars), data);
      for (const k of ['admin-audit', ...refresh]) void client.invalidateQueries({ queryKey: [k] });
    },
  });
}
type UserChange = { id: string } & ({ action: 'role'; role: Role } | { action: 'suspension'; suspended: boolean; reason: string }
  | { action: 'plan'; plan_id: string; days: number | null; note: string }
  | { action: 'credits'; amount: number; note: string }
  | { action: 'end'; subscription_id: string }
  | { action: 'limits'; kind: UsageKind; daily: number | null; monthly: number | null });
export const useChangeUser = () => useAdminSend(
  (api, { id, action, ...body }: UserChange) => api.post<AdminUserDetail>(`/v1/admin/users/${id}/${action}`, body), (v) => ['admin-user', v.id], ['admin-users', 'admin-overview']);
export type PlanInput = Omit<Plan, 'id'> & { enabled: boolean };
type BillingChange = { plan: { id: string } & PlanInput } | { pack: { id: string | null; credits: number; price: number; enabled: boolean } }
  | { price: { kind: UsageKind; credits: number } } | { offer: OfferInput } | { offerSwitch: { id: string; enabled: boolean } };
export const useChangeBilling = () => useAdminSend((api, v: BillingChange) => {
  if ('plan' in v) {
    const { id, ...plan } = v.plan;
    return api.post<AdminBilling>(`/v1/admin/plans/${id}`, plan);
  }
  if ('pack' in v) return api.post<AdminBilling>('/v1/admin/packs', v.pack);
  if ('price' in v) return api.post<AdminBilling>('/v1/admin/credit-prices', v.price);
  if ('offer' in v) return api.post<AdminBilling>('/v1/admin/offers', v.offer);
  return api.patch<AdminBilling>(`/v1/admin/offers/${v.offerSwitch.id}`, { enabled: v.offerSwitch.enabled });
}, () => ['admin-billing'], ['billing', 'usage', 'admin-settings']);
export const useRefund = () => useSend((api, id: string) => api.post(`/v1/admin/payments/${id}/refund`), ['admin-payments', 'admin-billing', 'admin-audit']);
export const useChangeModel = () => useAdminSend((api, { id, ...body }: { id: number } & ModelUpdate) => api.patch<AdminModels>(`/v1/admin/models/${id}`, body), () => ['admin-models']);
export const useChangeProvider = () => useAdminSend((api, v: { id: string; enabled: boolean }) => api.patch<AdminModels>(`/v1/admin/providers/${v.id}`, { enabled: v.enabled }), () => ['admin-models']);
export const useDiscoverModels = () => useAdminSend((api, id: string) => api.post<AdminModels & { added: number }>(`/v1/admin/providers/${id}/models`), () => ['admin-models']);
export const useTestModel = () => useSend((api, id: number) => api.post<ModelTest>(`/v1/admin/models/${id}/test`), ['admin-models', 'admin-overview']);
export const useChangeSetting = () => useAdminSend((api, v: SettingChange) =>
  api.post<AdminSettings>('/v1/admin/settings', v), () => ['admin-settings'], ['admin-overview', 'admin-billing', 'billing', 'app', 'capabilities']);
export const useChangeText = () => useAdminSend((api, v: { key: string; locale: Locale; text: string | null }) => api.post<TextOverride[]>('/v1/admin/texts', v), () => ['admin-texts'], ['app']);
export const useSaveAnnouncement = () => useAdminSend((api, { id, ...body }: { id: string | null } & AnnouncementInput) =>
  api.post<Announcement[]>(`/v1/admin/announcements${id ? `/${id}` : ''}`, body), () => ['admin-announcements'], ['app']);
export const useRemoveAnnouncement = () => useAdminSend((api, id: string) => api.del<Announcement[]>(`/v1/admin/announcements/${id}`), () => ['admin-announcements'], ['app']);

// ───────── The app itself, and help ─────────
export const useAppInfo = read<AppInfo>('app', '/v1/app', { refetchInterval: 5 * 60_000 });
/** Whether a feature is on. Everything is until an administrator says otherwise. */
export function useFeature() {
  const features = useAppInfo().data?.features;
  return (feature: Feature) => features?.[feature] !== false;
}
export const useSummary = read<Summary>('summary', '/v1/me/summary');
export const useAdminCampaigns = read<Campaign[]>('admin-campaigns', '/v1/admin/campaigns');
export const useSendCampaign = () => useAdminSend((api, body: CampaignInput) => api.post<Campaign[]>('/v1/admin/campaigns', body), () => ['admin-campaigns']);
export function useCampaignReach() {
  const api = useApi();
  return (body: CampaignInput) => api.post<{ people: number }>('/v1/admin/campaigns/reach', body);
}
export const useTickets = () => usePaged<Ticket>(['support'], '/v1/support');
/** One conversation with the people who help. Staff read it from the other side. */
export function useTicket(id: string, staff = false) {
  const api = useApi();
  const client = useQueryClient();
  const path = `/v1/${staff ? 'admin/' : ''}support/${id}`;
  const key = [staff ? 'admin-ticket' : 'ticket', id];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => api.get<TicketDetail>(path, signal), refetchInterval: 30_000 });
  const send = useMutation({
    mutationFn: ({ body, close }: { body: string | null; close?: boolean }) => (staff ? api.post<TicketDetail>(path, { body, close: !!close })
      : close ? api.post<TicketDetail>(`${path}/close`) : api.post<TicketDetail>(`${path}/messages`, { body })),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      for (const k of ['support', 'admin-support']) void client.invalidateQueries({ queryKey: [k] });
    },
  });
  return { query, send };
}
export const useAskHelp = () => useSend((api, v: { topic: Topic; subject: string; body: string }) => api.post<TicketDetail>('/v1/support', v), ['support']);
export const useChangeLimit = () => useAdminSend((api, v: { kind: UsageKind; daily: number; monthly: number }) => api.post<AdminSettings>('/v1/admin/limits', v), () => ['admin-settings'], ['usage']);

// ───────── Writes ─────────
/** One mutation hook for every endpoint: performs the call, then refreshes the lists it affects. */
export function useSend<TVars, TResult = unknown>(call: (api: Api, vars: TVars) => Promise<TResult>, refresh: string[]) {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: TVars) => call(api, vars),
    onSuccess: () => Promise.all(refresh.map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}
type Patch<T> = { id: string } & Partial<T>;
const patch = <T>(path: string) => (api: Api, { id, ...body }: Patch<T>) => api.patch<T>(`${path}/${id}`, body);

export const useSaveTask = () =>
  useSend((api, { id, ...body }: Partial<Task> & { title?: string }) =>
    id ? api.patch<Task>(`/v1/tasks/${id}`, body) : api.post<Task>('/v1/tasks', body), ['tasks']);
export const useSaveReminder = () =>
  useSend((api, { id, ...body }: Partial<Reminder>) =>
    id ? api.patch<Reminder>(`/v1/reminders/${id}`, body) : api.post<Reminder>('/v1/reminders', body), ['reminders']);
export const useSaveMemory = () =>
  useSend((api, { id, content }: { id?: string; content: string }) =>
    id ? api.patch<Memory>(`/v1/memories/${id}`, { content }) : api.post<Memory>('/v1/memories', { content }), ['memories']);
export const useSaveDocument = () =>
  useSend((api, { id, ...body }: Partial<Doc>) =>
    id ? api.patch<Doc>(`/v1/documents/${id}`, body) : api.post<Doc>('/v1/documents', body), ['documents']);
export const useRenameConversation = () => useSend(patch<Conversation>('/v1/conversations'), ['conversations']);
export const useClearMemories = () => useSend((api, _: void) => api.del('/v1/memories'), ['memories']);
export const useReadNotifications = () => useSend((api, _: void) => api.post('/v1/notifications/read'), ['notifications']);

const RESOURCES = {
  tasks: ['tasks', 'reminders'], reminders: ['reminders'], memories: ['memories'], documents: ['documents'],
  conversations: ['conversations', 'actions'], files: ['files'], 'me/sessions': ['sessions'],
} as const;
export const useRemove = (resource: keyof typeof RESOURCES) =>
  useSend((api, id: string) => api.del(`/v1/${resource}/${id}`), [...RESOURCES[resource]]);

export function useUpdateProfile() {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<Omit<Profile, 'id' | 'email' | 'avatar_url'>>) => api.patch<Profile>('/v1/me', body),
    onSuccess: (profile) => client.setQueryData(['profile'], profile),
  });
}

/** The character's clothes, voice and family, and a way to change them. */
export function useCharacter() {
  const { data: profile } = useProfile();
  const update = useUpdateProfile();
  const off = useAppInfo().data?.wardrobe_off;
  const saved = readCharacter(update.isPending && update.variables.character ? update.variables.character : profile?.character);
  // An outfit that was taken out of the wardrobe is not worn until it is back.
  const settings = off?.includes(saved.outfit) ? { ...saved, outfit: DEFAULT_CHARACTER.outfit } : saved;
  return { settings, ready: !!profile, change: (part: Partial<CharacterSettings>, onError?: (e: unknown) => void) => update.mutate({ character: { ...settings, ...part } }, { onError }) };
}
const useFamilyTalk = () => useSend((api, body: { topic: string; children: number; locale: Locale }) => api.post<{ lines: FamilyLine[] }>('/v1/character/family-talk', body), ['usage']);

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});
interface Speaker { speak: (text: string, manner: { who: FamilyId; mood: ReactionId | null }) => Promise<void>; stop: () => void }
interface Room { speaking: (who: FamilyId | null) => void; set: (who: FamilyId, state: ReactionId) => void }
/** A conversation of the family: asks for it, then plays it line by line with a voice for each. The same on the web and the phone. */
export function useFamilyConversation({ speaker, room, onError }: { speaker: Speaker; room: () => Room | null; onError: (e: unknown) => void }) {
  const talk = useFamilyTalk();
  const [lines, setLines] = useState<FamilyLine[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const playing = useRef<AbortController | null>(null);
  useEffect(() => () => playing.current?.abort(), []);

  const stop = () => {
    playing.current?.abort();
    speaker.stop();
  };
  const play = async (all = lines) => {
    stop();
    const mine = playing.current = new AbortController();
    let aloud = true;
    for (const [i, line] of all.entries()) {
      if (mine.signal.aborted) break;
      setAt(i);
      room()?.speaking(line.who);
      if (line.act) room()?.set(line.who, line.act);
      // Long enough to read, even without a voice.
      const read = pause(1200 + line.text.length * 45, mine.signal);
      if (aloud) {
        try {
          await speaker.speak(line.text, { who: line.who, mood: line.act });
        } catch (e) {
          // No voice left for today: the words are still there.
          aloud = false;
          if (!mine.signal.aborted) onError(e);
        }
      }
      await read;
      await pause(300, mine.signal);
    }
    if (playing.current !== mine) return;
    setAt(null);
    room()?.speaking(null);
  };
  const ask = (body: { topic: string; children: number; locale: Locale }) => {
    stop();
    talk.mutate(body, { onSuccess: ({ lines: all }) => { setLines(all); void play(all); }, onError });
  };
  return { lines, at, ask, play: () => void play(), stop, busy: talk.isPending };
}

/** A file to upload: a File on web; on React Native, a description whose bytes are read when it is sent. */
export type Upload = Blob | { name: string; type: string; bytes: () => Promise<Uint8Array> };
export function uploadForm(file: Upload, name?: string): FormData {
  const form = new FormData();
  if (typeof Blob !== 'undefined' && file instanceof Blob) form.append('file', file, name ?? (file as File).name ?? 'file');
  else {
    // Native file names are percent-encoded in the multipart header, so the readable one travels beside it.
    form.append('name', (file as { name: string }).name);
    form.append('file', file as unknown as Blob);
  }
  return form;
}
export const useUploadFile = () =>
  useSend((api, file: Upload) => api.post<Attachment>('/v1/files', uploadForm(file)), ['files', 'usage']);

const afterDecision = ['actions', 'tasks', 'reminders', 'memories', 'documents', 'action-logs'];
export const useDecideAction = () =>
  useSend((api, v: { id: string; decision: 'approved' | 'rejected'; payload_hash: string }) =>
    api.post<ActionProposal>(`/v1/actions/${v.id}/decision`, { decision: v.decision, payload_hash: v.payload_hash }), afterDecision);
export const useEditAction = () =>
  useSend((api, v: { id: string; payload: Record<string, unknown> }) =>
    api.patch<ActionProposal>(`/v1/actions/${v.id}`, { payload: v.payload }), ['actions', 'action-logs']);
export const useExtractTasks = () =>
  useSend((api, v: { from: 'conversations' | 'files'; id: string; timezone: string; locale: Locale }) =>
    api.post<ActionProposal[]>(`/v1/${v.from}/${v.id}/tasks`, { timezone: v.timezone, locale: v.locale }), ['actions', 'usage']);

// ───────── Streaming ─────────
/** Joins small deltas so long answers don't re-render the page for every token. */
function createBatcher(flush: (text: string) => void, delay = 40) {
  let buffer = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    timer = null;
    if (!buffer) return;
    const text = buffer;
    buffer = '';
    flush(text);
  };
  return {
    push(text: string) {
      buffer += text;
      timer ??= setTimeout(run, delay);
    },
    flush() {
      if (timer) clearTimeout(timer);
      run();
    },
  };
}

export type ChatPhase = 'idle' | 'thinking' | 'searching' | 'reading' | 'proposing' | 'drawing' | 'writing';
export interface SendInput { content: string; attachments?: Attachment[]; search?: boolean; voice?: boolean; mode?: Mode }

/** Left out when it is the usual one, so an older server still understands the request. */
const withMode = (mode: Mode) => (mode === 'balanced' ? {} : { mode });

export function useChat(options: {
  conversationId: string | null;
  locale: Locale;
  timezone: string;
  onCreated?: (id: string) => void;
  /** The character should act this out: the person sent it, or the answer did. */
  onReaction?: (...ids: ReactionId[]) => void;
}) {
  const { conversationId, locale, timezone } = options;
  const api = useApi();
  const client = useQueryClient();
  const [messages, setMessages] = useState<Message[]>([]);
  const [older, setOlder] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [phase, setPhase] = useState<ChatPhase>('idle');
  const [loading, setLoading] = useState(conversationId !== null);
  const [error, setError] = useState<unknown>(null);
  const mode = useRef<Mode>('balanced');
  const activeId = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const run = useRef(0);
  const onCreated = useRef(options.onCreated);
  const onReaction = useRef(options.onReaction);
  useEffect(() => {
    onCreated.current = options.onCreated;
    onReaction.current = options.onReaction;
  });

  const load = useCallback(async (id: string, before: string | null) => {
    const page = await api.get<Page<Message> & { conversation: Conversation }>(
      `/v1/conversations/${id}/messages${before ? `?before=${encodeURIComponent(before)}` : ''}`);
    return page;
  }, [api]);

  useEffect(() => {
    if (conversationId === activeId.current) return;
    // Leaving a conversation does not cancel its answer; the server finishes and saves it.
    const mine = ++run.current;
    activeId.current = conversationId;
    controller.current = null;
    setMessages([]);
    setOlder(null);
    setTitle('');
    setError(null);
    setPhase('idle');
    setLoading(conversationId !== null);
    if (!conversationId) return;
    load(conversationId, null).then(
      (page) => {
        if (run.current !== mine) return;
        setMessages([...page.items].reverse());
        setOlder(page.next);
        setTitle(page.conversation.title);
        setLoading(false);
      },
      (e: unknown) => {
        if (run.current !== mine) return;
        setError(e);
        setLoading(false);
      },
    );
  }, [conversationId, load]);

  const request = useCallback(async (body: Record<string, unknown>, assistant: Message, reacted: ReactionId | null = null): Promise<string | null> => {
    const mine = run.current;
    const live = () => run.current === mine;
    const abort = new AbortController();
    controller.current = abort;
    let text = '';
    let assistantId = assistant.id;
    const update = (change: (m: Message) => Message) => {
      if (live()) setMessages((list) => list.map((m) => (m.id === assistantId ? change(m) : m)));
    };
    const batch = createBatcher((chunk) => update((m) => ({ ...m, content: m.content + chunk })));
    setError(null);
    setPhase('thinking');

    const handle = (event: StreamEvent) => {
      switch (event.type) {
        case 'start': {
          const previous = assistantId;
          assistantId = event.assistant_id;
          if (!live()) return;
          setMessages((list) => list.map((m) => (m.id === previous ? { ...m, id: event.assistant_id } : m)));
          setTitle(event.conversation.title);
          if (activeId.current !== event.conversation.id) {
            activeId.current = event.conversation.id;
            onCreated.current?.(event.conversation.id);
          }
          return;
        }
        case 'delta':
          text += event.text;
          if (live()) setPhase('writing');
          return batch.push(event.text);
        case 'tool':
          if (live()) setPhase(event.name === 'web_search' ? 'searching' : event.name === 'create_image' ? 'drawing' : /^(read_page|ask_table|github_(files|file|pull))$/.test(event.name) ? 'reading' : 'proposing');
          return;
        case 'sources':
          return update((m) => ({ ...m, sources: event.sources }));
        case 'action':
          return update((m) => ({ ...m, actions: [...m.actions, event.action] }));
        case 'creation':
          return update((m) => ({ ...m, creations: [...m.creations ?? [], event.creation] }));
        case 'title':
          if (live()) setTitle(event.title);
          return;
        case 'done':
          batch.flush();
          return update((m) => ({ ...m, status: event.status }));
        case 'error':
          throw new ApiError(0, event.code);
      }
    };

    try {
      for await (const event of api.stream('/v1/chat', { ...body, locale, timezone }, abort.signal)) handle(event);
      const back = live() ? reactionInAnswer(text) : null;
      if (back && back !== reacted) onReaction.current?.(back);
      return text;
    } catch (e) {
      batch.flush();
      if (abort.signal.aborted) update((m) => ({ ...m, status: 'stopped' }));
      else {
        const code = e instanceof ApiError ? e.code : 'server_error';
        update((m) => ({ ...m, status: 'error', error_code: code }));
      }
      return null;
    } finally {
      batch.flush();
      if (live()) setPhase('idle');
      for (const key of ['conversations', 'usage', 'actions', 'files']) void client.invalidateQueries({ queryKey: [key] });
      // The list only: the pictures shown in the chat follow themselves.
      void client.invalidateQueries({ queryKey: ['media', 'image'] });
    }
  }, [api, client, locale, timezone]);

  const blank = (role: Message['role'], id: string): Message => ({
    id, role, conversation_id: activeId.current ?? '', content: '', status: role === 'user' ? 'complete' : 'streaming',
    error_code: null, model: null, provider: null, sources: [], created_at: new Date().toISOString(), attachments: [], actions: [],
  });

  /** Resolves with the full answer, or null if it was stopped or failed. */
  const send = useCallback((input: SendInput) => {
    const id = uuid();
    const assistant = blank('assistant', uuid());
    const reactions = reactionsIn(input.content);
    if (reactions.length) onReaction.current?.(...reactions);
    setMessages((list) => [...list, { ...blank('user', id), content: input.content, attachments: input.attachments ?? [] }, assistant]);
    return request({
      request_id: id,
      conversation_id: activeId.current,
      content: input.content,
      attachment_ids: (input.attachments ?? []).map((a) => a.id),
      search: input.search ?? false,
      voice: input.voice ?? false,
      ...withMode(mode.current = input.mode ?? 'balanced'),
    }, assistant, reactions[0]).finally(() => {
      // The server changed its clothes.
      if (characterOrder(input.content, 'classic')) void client.invalidateQueries({ queryKey: ['profile'] });
    });
  }, [request, client]);

  const regenerate = useCallback(() => {
    if (!activeId.current) return Promise.resolve(null);
    const assistant = blank('assistant', uuid());
    setMessages((list) => {
      const last = list.at(-1);
      return [...(last?.role === 'assistant' ? list.slice(0, -1) : list), assistant];
    });
    return request({ request_id: uuid(), conversation_id: activeId.current, regenerate: true, ...withMode(mode.current) }, assistant);
  }, [request]);

  const stop = useCallback(() => controller.current?.abort(), []);

  const loadOlder = useCallback(async () => {
    const id = activeId.current;
    if (!id || !older) return;
    const mine = run.current;
    const page = await load(id, older);
    if (run.current !== mine) return;
    setMessages((list) => [...[...page.items].reverse(), ...list]);
    setOlder(page.next);
  }, [load, older]);

  const setAction = useCallback((action: ActionProposal) => {
    setMessages((list) => list.map((m) =>
      m.actions.some((a) => a.id === action.id) ? { ...m, actions: m.actions.map((a) => (a.id === action.id ? action : a)) } : m));
  }, []);

  return {
    messages, title, setTitle, phase, busy: phase !== 'idle', loading, error,
    hasOlder: older !== null, loadOlder, send, regenerate, stop, setAction,
  };
}

/** Shared by Studio and Search: streams one answer into local state. */
export function useTextStream(path: string) {
  const api = useApi();
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [sources, setSources] = useState<Source[] | null>(null);
  const [steps, setSteps] = useState<{ step: ResearchStep; details: string[] }[]>([]);
  const [check, setCheck] = useState<{ claims: number; doubts: Doubt[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback(async (body: unknown) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const live = () => controller.current === abort;
    const batch = createBatcher((chunk) => {
      if (live()) setText((t) => t + chunk);
    });
    setText('');
    setSources(null);
    setSteps([]);
    setCheck(null);
    setError(null);
    setBusy(true);
    try {
      for await (const event of api.stream(path, body, abort.signal)) {
        if (event.type === 'delta') batch.push(event.text);
        else if (event.type === 'sources' && live()) setSources(event.sources);
        else if (event.type === 'step' && live()) setSteps((list) => [...list, { step: event.step, details: event.details }]);
        else if (event.type === 'check' && live()) setCheck({ claims: event.claims, doubts: event.doubts });
        else if (event.type === 'error') throw new ApiError(0, event.code);
      }
    } catch (e) {
      if (!abort.signal.aborted && live()) setError(e);
    } finally {
      batch.flush();
      if (live()) setBusy(false);
      void client.invalidateQueries({ queryKey: ['usage'] });
    }
  }, [api, client, path]);

  const stop = useCallback(() => controller.current?.abort(), []);
  return { text, setText, sources, steps, check, busy, error, start, stop };
}

export const useGitHub = read<GitHubStatus>('github', '/v1/github');
/** Connecting a GitHub account: the person types a short code on github.com while this waits for the answer. */
export function useGitHubConnect() {
  const api = useApi();
  const client = useQueryClient();
  const [code, setCode] = useState<GitHubCode | null>(null);
  const [ended, setEnded] = useState<'expired' | 'denied' | null>(null);
  const connect = useSend(async (a, _: void) => {
    setEnded(null);
    setCode(await a.post<GitHubCode>('/v1/github/connect'));
  }, []);
  const disconnect = useSend((a, _: void) => a.del('/v1/github'), ['github']);
  useEffect(() => {
    if (!code) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + code.expires_in * 1000;
    const ask = async () => {
      // One lost request is no reason to give up.
      const { state } = await api.post<{ state: 'waiting' | 'expired' | 'denied' | 'connected' }>('/v1/github/finish', { handle: code.handle }).catch(() => ({ state: 'waiting' as const }));
      if (!live) return;
      if (state === 'waiting' && Date.now() < until) {
        timer = setTimeout(() => void ask(), code.interval * 1000);
        return;
      }
      setCode(null);
      if (state === 'connected') void client.invalidateQueries({ queryKey: ['github'] });
      else setEnded(state === 'denied' ? 'denied' : 'expired');
    };
    timer = setTimeout(() => void ask(), code.interval * 1000);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, client, code]);
  return { code, ended, connect, disconnect, cancel: () => setCode(null) };
}

/** Clears one account's data from memory before another signs in. */
export const resetCache = (client: QueryClient) => client.clear();
