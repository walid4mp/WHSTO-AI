-- WHSTO AI: core schema.
-- Ownership is enforced twice: by RLS policies (next migration) and by composite
-- foreign keys, so a row can never point at another user's parent row.

create extension if not exists pg_trgm with schema extensions;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────── Profiles ─────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  avatar_path text,
  locale text not null default 'en' check (locale ~ '^[a-z]{2}$'),
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  timezone text not null default 'UTC' check (char_length(timezone) <= 64),
  memory_enabled boolean not null default true,
  notifications_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, locale)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80),
    case when new.raw_user_meta_data ->> 'locale' in ('ar', 'en', 'fr')
      then new.raw_user_meta_data ->> 'locale' else 'en' end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────── Conversations ─────────────
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index conversations_user_recent on public.conversations (user_id, updated_at desc);
create index conversations_title_trgm on public.conversations using gin (title extensions.gin_trgm_ops);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '' check (char_length(content) <= 400000),
  status text not null default 'complete' check (status in ('streaming', 'complete', 'stopped', 'error')),
  error_code text,
  provider text,
  model text,
  sources jsonb not null default '[]',
  created_at timestamptz not null default clock_timestamp(),
  unique (id, user_id),
  foreign key (conversation_id, user_id) references public.conversations (id, user_id) on delete cascade
);
create index messages_conversation on public.messages (conversation_id, created_at desc);
create index messages_content_trgm on public.messages using gin (content extensions.gin_trgm_ops);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null,
  size_bytes integer not null check (size_bytes > 0),
  kind text not null check (kind in ('image', 'document')),
  status text not null default 'ready' check (status in ('ready', 'no_text', 'failed')),
  extracted_text text,
  truncated boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index attachments_user on public.attachments (user_id, created_at desc);

-- One file can be used in many messages.
create table public.message_attachments (
  message_id uuid not null,
  attachment_id uuid not null,
  user_id uuid not null,
  position smallint not null default 0,
  primary key (message_id, attachment_id),
  foreign key (message_id, user_id) references public.messages (id, user_id) on delete cascade,
  foreign key (attachment_id, user_id) references public.attachments (id, user_id) on delete cascade
);
create index message_attachments_attachment on public.message_attachments (attachment_id);

-- ───────────── Memory ─────────────
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  source text not null default 'user' check (source in ('user', 'action')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index memories_user on public.memories (user_id, created_at desc);

-- ───────────── Productivity ─────────────
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  notes text not null default '' check (char_length(notes) <= 4000),
  due_at timestamptz,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  source text not null default 'user' check (source in ('user', 'action')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index tasks_user_due on public.tasks (user_id, status, due_at);

create or replace function public.sync_task_completion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end $$;
create trigger tasks_completion before insert or update on public.tasks
  for each row execute function public.sync_task_completion();

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  -- First occurrence. Recurrences are computed from it so "the 31st" never drifts.
  anchor_at timestamptz not null,
  remind_at timestamptz not null,
  timezone text not null default 'UTC' check (char_length(timezone) <= 64),
  recurrence text not null default 'none'
    check (recurrence in ('none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly')),
  status text not null default 'active' check (status in ('active', 'paused', 'completed')),
  source text not null default 'user' check (source in ('user', 'action')),
  last_fired_at timestamptz,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);
create index reminders_user on public.reminders (user_id, status, remind_at);
create index reminders_due on public.reminders (remind_at) where status = 'active';

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('reminder', 'system')),
  title text not null,
  body text not null default '',
  reminder_id uuid references public.reminders (id) on delete set null,
  fire_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  -- A crashed worker can retry a reminder without notifying twice.
  unique (reminder_id, fire_at)
);
create index notifications_user on public.notifications (user_id, created_at desc);

create table public.push_tokens (
  token text primary key check (char_length(token) <= 200),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now()
);
create index push_tokens_user on public.push_tokens (user_id);

-- Saved Studio results and message drafts.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tool text not null default 'draft' check (char_length(tool) <= 40),
  title text not null default '' check (char_length(title) <= 200),
  content text not null check (char_length(content) <= 100000),
  source text not null default 'user' check (source in ('user', 'action')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_user on public.documents (user_id, updated_at desc);

-- ───────────── Actions: propose → approve → execute → audit ─────────────
create table public.action_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid,
  message_id uuid,
  type text not null check (type in ('create_task', 'create_reminder', 'save_memory', 'draft_message')),
  payload jsonb not null,
  payload_hash text not null default '',
  origin text not null check (origin in ('chat', 'file')),
  status text not null default 'pending' check (status in ('pending', 'executed', 'rejected', 'failed')),
  result jsonb,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (conversation_id, user_id) references public.conversations (id, user_id)
    on delete set null (conversation_id),
  foreign key (message_id, user_id) references public.messages (id, user_id)
    on delete set null (message_id)
);
create index action_proposals_user on public.action_proposals (user_id, status, created_at desc);
create index action_proposals_message on public.action_proposals (message_id);

-- The database, not the caller, derives the hash an approval is bound to.
create or replace function public.hash_action_payload() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.payload_hash := encode(sha256(convert_to(new.type || ':' || new.payload::text, 'UTF8')), 'hex');
  return new;
end $$;
create trigger action_proposals_hash before insert or update on public.action_proposals
  for each row execute function public.hash_action_payload();

create table public.action_approvals (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null unique references public.action_proposals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  decision text not null check (decision in ('approved', 'rejected')),
  payload_hash text not null,
  created_at timestamptz not null default now()
);
create index action_approvals_user on public.action_approvals (user_id);

create table public.action_logs (
  id bigint generated always as identity primary key,
  proposal_id uuid not null references public.action_proposals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  event text not null check (event in ('proposed', 'edited', 'approved', 'rejected', 'executed', 'failed')),
  payload_hash text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp()
);
create index action_logs_user on public.action_logs (user_id, created_at desc);
create index action_logs_proposal on public.action_logs (proposal_id, id);

-- ───────────── AI routing and usage ─────────────
create table public.ai_providers (
  id text primary key,
  display_name text not null,
  enabled boolean not null default true
);

create table public.ai_model_catalog (
  id bigint generated always as identity primary key,
  provider_id text not null references public.ai_providers (id) on delete cascade,
  model text not null,
  capability text not null check (capability in ('text', 'stt', 'tts', 'embeddings', 'search')),
  tier text not null default 'smart' check (tier in ('smart', 'fast')),
  vision boolean not null default false,
  priority integer not null default 100, -- lowest first; the rest are fallbacks
  enabled boolean not null default true,
  input_usd_per_mtok numeric(10, 4) not null default 0,
  output_usd_per_mtok numeric(10, 4) not null default 0,
  cached_usd_per_mtok numeric(10, 4) not null default 0,
  unit_usd numeric(10, 6) not null default 0, -- per search, per audio request
  unique (provider_id, model, capability, tier)
);

create table public.usage_records (
  id bigint generated always as identity primary key,
  -- Kept without the owner after account deletion so the daily budget stays correct.
  user_id uuid references auth.users (id) on delete set null,
  task text not null,
  provider text not null,
  model text not null,
  status text not null check (status in ('ok', 'error', 'aborted')),
  error_code text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  latency_ms integer not null default 0,
  created_at timestamptz not null default now()
);
create index usage_records_user on public.usage_records (user_id, created_at desc);
create index usage_records_time on public.usage_records (created_at);

create table public.usage_limits (
  kind text primary key check (kind in ('message', 'image', 'file', 'voice', 'search')),
  daily integer not null check (daily >= 0),
  monthly integer not null check (monthly >= 0)
);

create table public.user_usage_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null references public.usage_limits (kind) on delete cascade,
  daily integer check (daily >= 0),
  monthly integer check (monthly >= 0),
  primary key (user_id, kind)
);

create table public.usage_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null references public.usage_limits (kind) on delete cascade,
  period text not null check (period in ('day', 'month')),
  period_start date not null,
  used integer not null default 0 check (used >= 0),
  primary key (user_id, kind, period, period_start)
);

create table public.app_settings (
  key text primary key,
  value jsonb not null
);

create trigger t_profiles before update on public.profiles for each row execute function public.touch_updated_at();
create trigger t_conversations before update on public.conversations for each row execute function public.touch_updated_at();
create trigger t_memories before update on public.memories for each row execute function public.touch_updated_at();
create trigger t_tasks before update on public.tasks for each row execute function public.touch_updated_at();
create trigger t_reminders before update on public.reminders for each row execute function public.touch_updated_at();
create trigger t_documents before update on public.documents for each row execute function public.touch_updated_at();
create trigger t_proposals before update on public.action_proposals for each row execute function public.touch_updated_at();
