-- Pictures, videos and sound people make. The file they see is always the watermarked copy.

alter table public.ai_model_catalog drop constraint ai_model_catalog_capability_check;
alter table public.ai_model_catalog add constraint ai_model_catalog_capability_check
  check (capability in ('text', 'stt', 'tts', 'embeddings', 'search', 'image', 'video'));
-- Spending is limited by counting it, so a paid model without a price must not run.
alter table public.ai_model_catalog add constraint paid_needs_price
  check (not enabled or billing = 'free' or input_usd_per_mtok + output_usd_per_mtok + unit_usd > 0);

alter table public.usage_limits drop constraint usage_limits_kind_check;
alter table public.usage_limits add constraint usage_limits_kind_check check (kind in ('message', 'image', 'file', 'voice', 'search', 'create'));
insert into public.usage_limits (kind, daily, monthly) values ('create', 10, 150) on conflict (kind) do nothing;

create table public.media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('image', 'video', 'audio')),
  tool text not null check (char_length(tool) between 1 and 40),
  prompt text not null default '' check (char_length(prompt) <= 4000),
  options jsonb not null default '{}',
  parent_id uuid references public.media (id) on delete set null,
  provider text,
  model text,
  status text not null default 'running' check (status in ('running', 'ready', 'failed')),
  error_code text,
  -- Without the watermark. No client can read this column or its bucket.
  original_path text unique,
  path text unique,
  mime text,
  size_bytes integer check (size_bytes > 0),
  width integer,
  height integer,
  seconds numeric(8, 2),
  -- Of the watermarked file, to recognise it later.
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  charged boolean not null default false,
  created_at timestamptz not null default now(),
  check (status <> 'ready' or (path is not null and sha256 is not null))
);
create index media_user on public.media (user_id, created_at desc);
create index media_running on public.media (created_at) where status = 'running';
create index media_parent on public.media (parent_id);

alter table public.media enable row level security;
revoke all on public.media from anon, authenticated;
grant select (id, user_id, kind, tool, prompt, options, parent_id, provider, model, status, error_code, mime, size_bytes, width, height, seconds, sha256, created_at)
  on public.media to authenticated;
create policy read_own on public.media for select to authenticated using (user_id = (select auth.uid()));

-- Neither bucket has a client policy: files leave only through links the API signs, and it signs only `media`.
insert into storage.buckets (id, name, public, file_size_limit) values
  ('media', 'media', false, 52428800), ('originals', 'originals', false, 52428800)
on conflict (id) do nothing;

insert into public.ai_providers (id, display_name, billing, terms_url) values
  ('cloudflare', 'Cloudflare Workers AI', 'free', 'https://www.cloudflare.com/service-specific-terms-developer-platform/')
on conflict (id) do nothing;
-- They wait for approval. For images, `vision` means the model can also change a picture it is given.
insert into public.ai_model_catalog (provider_id, model, capability, tier, vision, priority, enabled, billing, display_name, free_quota, licence, notes) values
  ('cloudflare', '@cf/black-forest-labs/flux-2-klein-4b', 'image', 'smart', true, 10, false, 'free', 'FLUX.2 klein 4B', '10,000 neurons a day, shared by all Cloudflare models', null,
    'Free only while the Cloudflare account is on the Workers Free plan. On a paid plan, use beyond the daily allowance is charged.'),
  ('cloudflare', '@cf/black-forest-labs/flux-1-schnell', 'image', 'fast', false, 20, false, 'free', 'FLUX.1 schnell', '10,000 neurons a day, shared by all Cloudflare models', 'Apache-2.0',
    'Free only while the Cloudflare account is on the Workers Free plan. On a paid plan, use beyond the daily allowance is charged.'),
  ('openai', 'gpt-image-2.6-flare', 'image', 'smart', true, 30, false, 'paid', 'GPT Image 2.6 flare', null, null,
    'Fill in the price from the provider''s page before switching it on.')
on conflict do nothing;
