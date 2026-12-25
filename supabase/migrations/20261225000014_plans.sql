-- Plans, credits, offers and payments.
-- No client can read or write these tables: the API reads them for the signed-in person, and every change is one of
-- the functions below, so a balance, a plan and their history can never disagree.

-- ───────────── What each call used ─────────────
-- Tokens were already kept. Everything else is counted in its own unit.
alter table public.usage_records add column unit text check (unit in ('image', 'video_second', 'audio_second', 'speech_char', 'search'));
alter table public.usage_records add column units numeric(12, 2) not null default 0 check (units >= 0);

-- Films made by a model are counted in seconds, apart from other creations.
alter table public.usage_limits drop constraint usage_limits_kind_check;
alter table public.usage_limits add constraint usage_limits_kind_check
  check (kind in ('message', 'image', 'file', 'voice', 'search', 'create', 'video'));
insert into public.usage_limits (kind, daily, monthly) values ('video', 24, 240) on conflict (kind) do nothing;

-- ───────────── Plans ─────────────
-- `usage_limits` holds what everyone gets, which is the free plan. The other plans have their own limits.
create table public.plans (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,29}$'),
  rank integer not null check (rank between 0 and 100),
  -- One text per language: {"en": …, "ar": …, "fr": …}
  name jsonb not null,
  description jsonb not null default '{}',
  -- Null until an administrator sets one. A plan without a price cannot be bought, only given.
  price numeric(10, 2) check (price > 0),
  days integer not null default 30 check (days between 1 and 366),
  storage_mb integer not null check (storage_mb between 1 and 1000000),
  -- Shown to people and open to purchases and offers. People who already have the plan keep it either way.
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  check ((id = 'free') = (rank = 0)),
  check (id <> 'free' or (enabled and price is null))
);
create trigger t_plans before update on public.plans for each row execute function public.touch_updated_at();

create table public.plan_limits (
  plan_id text not null references public.plans (id) on delete cascade,
  kind text not null references public.usage_limits (kind) on delete cascade,
  daily integer not null check (daily >= 0),
  monthly integer not null check (monthly >= 0),
  primary key (plan_id, kind)
);

insert into public.plans (id, rank, name, description, storage_mb) values
  ('free', 0, '{"en": "Free", "ar": "المجانية", "fr": "Gratuit"}',
    '{"en": "Everything in WHSTO AI, with everyday limits.", "ar": "كل ما في WHSTO AI بحدود يومية مناسبة.", "fr": "Tout WHSTO AI, avec des limites quotidiennes."}', 200),
  ('plus', 10, '{"en": "Plus", "ar": "بلس", "fr": "Plus"}',
    '{"en": "For people who use it every day.", "ar": "لمن يستخدمه كل يوم.", "fr": "Pour un usage quotidien."}', 500),
  ('pro', 20, '{"en": "Pro", "ar": "برو", "fr": "Pro"}',
    '{"en": "For work, study and making things.", "ar": "للعمل والدراسة وصنع المحتوى.", "fr": "Pour travailler, étudier et créer."}', 1000),
  ('vip', 30, '{"en": "VIP", "ar": "VIP", "fr": "VIP"}',
    '{"en": "The highest limits we offer.", "ar": "أعلى الحدود المتاحة لدينا.", "fr": "Nos limites les plus élevées."}', 2000);
insert into public.plan_limits (plan_id, kind, daily, monthly) values
  ('plus', 'message', 150, 3000), ('plus', 'image', 40, 600), ('plus', 'file', 30, 400), ('plus', 'voice', 100, 1800),
  ('plus', 'search', 40, 600), ('plus', 'create', 25, 400), ('plus', 'video', 60, 600),
  ('pro', 'message', 400, 8000), ('pro', 'image', 100, 1500), ('pro', 'file', 80, 1000), ('pro', 'voice', 250, 4500),
  ('pro', 'search', 100, 1500), ('pro', 'create', 60, 1000), ('pro', 'video', 180, 1800),
  ('vip', 'message', 1000, 20000), ('vip', 'image', 250, 4000), ('vip', 'file', 200, 2500), ('vip', 'voice', 600, 10000),
  ('vip', 'search', 250, 4000), ('vip', 'create', 150, 2500), ('vip', 'video', 600, 6000);

-- A model can be kept for a plan and those above it. Everyone may use the models that exist today.
alter table public.ai_model_catalog add column min_rank integer not null default 0 check (min_rank between 0 and 100);

-- ───────────── Payments ─────────────
create table public.credit_packs (
  id uuid primary key default gen_random_uuid(),
  credits integer not null check (credits between 1 and 1000000),
  price numeric(10, 2) not null check (price > 0),
  enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  -- For administrators.
  title text not null check (char_length(title) between 1 and 120),
  -- Without a code, everyone it is for sees it.
  code text unique check (code ~ '^[A-Z0-9][A-Z0-9-]{3,39}$'),
  kind text not null check (kind in ('plan', 'credits', 'discount')),
  plan_id text references public.plans (id),
  days integer check (days between 1 and 366),
  credits integer check (credits between 1 and 1000000),
  percent integer check (percent between 1 and 90),
  audience text not null default 'all' check (audience in ('all', 'new', 'free')),
  user_id uuid references auth.users (id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  max_uses integer check (max_uses > 0),
  uses integer not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  check (case kind
    when 'plan' then plan_id is not null and plan_id <> 'free' and days is not null and credits is null and percent is null
    when 'credits' then credits is not null and plan_id is null and days is null and percent is null
    else percent is not null and credits is null and days is null end)
);
create index offers_plan on public.offers (plan_id);
create index offers_user on public.offers (user_id);
create table public.offer_uses (
  offer_id uuid not null references public.offers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  used_at timestamptz not null default now(),
  primary key (offer_id, user_id)
);
create index offer_uses_user on public.offer_uses (user_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  -- Kept for the accounts after a person deletes theirs.
  user_id uuid references auth.users (id) on delete set null,
  provider text not null,
  provider_ref text,
  -- False for a payment made with the provider's test keys.
  live boolean not null,
  plan_id text references public.plans (id),
  days integer,
  credits integer,
  offer_id uuid references public.offers (id) on delete set null,
  list_price numeric(10, 2) not null,
  amount numeric(10, 2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- `review`: the provider reported another amount, so nothing was given.
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'canceled', 'refunded', 'review')),
  invoice bigint unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  refunded_at timestamptz,
  unique (provider, provider_ref),
  check ((plan_id is not null and days is not null and credits is null) or (plan_id is null and credits is not null))
);
create index payments_user on public.payments (user_id, created_at desc);
create index payments_time on public.payments (created_at desc);
create index payments_plan on public.payments (plan_id);
create index payments_offer on public.payments (offer_id);
create sequence public.invoice_numbers;

-- ───────────── Subscriptions and credits ─────────────
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null references public.plans (id),
  source text not null check (source in ('grant', 'offer', 'payment')),
  starts_at timestamptz not null default now(),
  -- Null: until an administrator ends it.
  ends_at timestamptz,
  -- Set when it was stopped early.
  ended_at timestamptz,
  payment_id uuid unique references public.payments (id) on delete set null,
  offer_id uuid references public.offers (id) on delete set null,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create index subscriptions_user on public.subscriptions (user_id, ends_at desc);
create index subscriptions_plan on public.subscriptions (plan_id);
create index subscriptions_offer on public.subscriptions (offer_id);

create table public.credit_wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  -- Whether credits are used by themselves once a limit is reached.
  auto_use boolean not null default true
);
create table public.credit_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount <> 0),
  balance integer not null check (balance >= 0),
  reason text not null check (reason in ('grant', 'offer', 'payment', 'use', 'return', 'refund')),
  -- What they were spent on.
  kind text,
  payment_id uuid references public.payments (id) on delete set null,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default clock_timestamp()
);
create index credit_entries_user on public.credit_entries (user_id, id desc);
create index credit_entries_payment on public.credit_entries (payment_id);

-- What one of each costs in credits once the plan's allowance is used up.
create table public.credit_prices (
  kind text primary key references public.usage_limits (kind) on delete cascade,
  credits integer not null check (credits between 1 and 10000)
);
insert into public.credit_prices (kind, credits) values
  ('message', 1), ('image', 1), ('file', 2), ('voice', 1), ('search', 2), ('create', 5), ('video', 5);

insert into public.app_settings (key, value) values ('payments_enabled', 'false'), ('currency', '"DZD"') on conflict (key) do nothing;

do $$
declare t text;
begin
  foreach t in array array['plans', 'plan_limits', 'credit_packs', 'offers', 'offer_uses', 'payments', 'subscriptions',
    'credit_wallets', 'credit_entries', 'credit_prices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;

-- ───────────── What a person has ─────────────
/* The best plan somebody has now. */
create or replace function public.current_plan(p_user uuid) returns public.plans
language sql stable security definer set search_path = '' as $$
  select p.* from public.plans p
  left join public.subscriptions s on s.plan_id = p.id and s.user_id = p_user
    and s.ended_at is null and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
  where p.id = 'free' or s.id is not null
  order by p.rank desc limit 1;
$$;
create or replace function public.plan_rank(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$ select (public.current_plan(p_user)).rank $$;

/* A person's own limits win, then their plan's, then everybody's. */
create or replace function public.user_limits(p_user uuid)
returns table (kind text, daily integer, monthly integer, source text)
language sql stable security definer set search_path = '' as $$
  select l.kind, coalesce(u.daily, p.daily, l.daily), coalesce(u.monthly, p.monthly, l.monthly),
    case when u.kind is not null then 'own' when p.kind is not null then 'plan' else 'everyone' end
  from public.usage_limits l
  left join public.user_usage_limits u on u.kind = l.kind and u.user_id = p_user
  left join public.plan_limits p on p.kind = l.kind and p.plan_id = (public.current_plan(p_user)).id;
$$;

create or replace function public.plan_people() returns table (plan_id text, people bigint)
language sql stable security definer set search_path = '' as $$
  select plan_id, count(distinct user_id) from public.subscriptions
  where ended_at is null and starts_at <= now() and (ends_at is null or ends_at > now()) group by plan_id;
$$;

create or replace function public.storage_used(p_user uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(size_bytes) from public.attachments where user_id = p_user), 0)
    + coalesce((select sum(size_bytes) from public.media where user_id = p_user), 0);
$$;

create or replace function public.usage_totals(p_user uuid, p_since timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tokens', coalesce(sum(input_tokens + output_tokens + cached_tokens), 0),
    'images', coalesce(sum(units) filter (where unit = 'image'), 0),
    'video_seconds', coalesce(sum(units) filter (where unit = 'video_second'), 0),
    'audio_seconds', coalesce(sum(units) filter (where unit = 'audio_second'), 0),
    'speech_chars', coalesce(sum(units) filter (where unit = 'speech_char'), 0),
    'searches', coalesce(sum(units) filter (where unit = 'search'), 0))
  from public.usage_records where user_id = p_user and created_at >= p_since;
$$;

-- ───────────── Changing what a person has (only from the functions below) ─────────────
/* Adds or takes credits and writes it down. Fails instead of going below zero. */
create or replace function public.move_credits(p_user uuid, p_amount integer, p_reason text, p_kind text, p_payment uuid, p_note text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_balance integer;
begin
  insert into public.credit_wallets (user_id) values (p_user) on conflict do nothing;
  update public.credit_wallets set balance = balance + p_amount where user_id = p_user returning balance into v_balance;
  insert into public.credit_entries (user_id, amount, balance, reason, kind, payment_id, note)
    values (p_user, p_amount, v_balance, p_reason, p_kind, p_payment, coalesce(p_note, ''));
  return v_balance;
end $$;

/* Time on a plan somebody already has is added after it, so none is lost. */
create or replace function public.start_subscription(p_user uuid, p_plan text, p_days integer, p_source text, p_payment uuid, p_offer uuid, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_from timestamptz := now(); v_last timestamptz; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('subscription:' || p_user, 0));
  if exists (select 1 from public.subscriptions where user_id = p_user and plan_id = p_plan and ended_at is null and ends_at is null) then
    raise exception 'this plan has no end already' using errcode = '23505';
  end if;
  select max(ends_at) into v_last from public.subscriptions where user_id = p_user and plan_id = p_plan and ended_at is null and ends_at > now();
  if v_last is not null and p_days is not null then v_from := v_last; end if;
  insert into public.subscriptions (user_id, plan_id, source, starts_at, ends_at, payment_id, offer_id, note)
    values (p_user, p_plan, p_source, v_from, v_from + make_interval(days => p_days), p_payment, p_offer, coalesce(p_note, ''))
    returning id into v_id;
  return v_id;
end $$;

-- ───────────── Using things ─────────────
create or replace function public.consume_usage(p_user uuid, p_kind text, p_amount integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_daily integer; v_monthly integer; v_used_day integer; v_used_month integer; v_cost integer; v_period text;
begin
  if p_amount < 1 then raise exception 'invalid amount'; end if;
  select l.daily, l.monthly into v_daily, v_monthly from public.user_limits(p_user) l where l.kind = p_kind;
  if not found then raise exception 'unknown usage kind %', p_kind; end if;

  -- Always day then month, so concurrent calls lock in the same order.
  insert into public.usage_counters as c (user_id, kind, period, period_start)
    values (p_user, p_kind, 'day', v_day)
    on conflict (user_id, kind, period, period_start) do update set used = c.used returning used into v_used_day;
  insert into public.usage_counters as c (user_id, kind, period, period_start)
    values (p_user, p_kind, 'month', v_month)
    on conflict (user_id, kind, period, period_start) do update set used = c.used returning used into v_used_month;

  v_period := case when v_used_day + p_amount > v_daily then 'day' when v_used_month + p_amount > v_monthly then 'month' end;
  if v_period is not null then
    -- The allowance is used up. Credits pay for the whole of it, if there are enough and their owner lets them.
    select credits * p_amount into v_cost from public.credit_prices where kind = p_kind;
    perform 1 from public.credit_wallets where user_id = p_user and auto_use and balance >= v_cost for update;
    if found then
      perform public.move_credits(p_user, -v_cost, 'use', p_kind, null, '');
      return jsonb_build_object('allowed', true, 'credits', v_cost);
    end if;
    return jsonb_build_object('allowed', false, 'period', v_period, 'limit', case v_period when 'day' then v_daily else v_monthly end);
  end if;

  update public.usage_counters set used = used + p_amount
    where user_id = p_user and kind = p_kind
      and ((period = 'day' and period_start = v_day) or (period = 'month' and period_start = v_month));
  return jsonb_build_object('allowed', true, 'credits', 0);
end $$;

/* Gives back what a failed request used: its credits if it was paid with them, its share of the allowance if not. */
drop function public.release_usage(uuid, text, integer);
create function public.release_usage(p_user uuid, p_kind text, p_amount integer default 1, p_credits integer default 0)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_credits > 0 then
    perform public.move_credits(p_user, p_credits, 'return', p_kind, null, '');
    return;
  end if;
  update public.usage_counters set used = greatest(0, used - p_amount)
  where user_id = p_user and kind = p_kind
    and ((period = 'day' and period_start = (now() at time zone 'utc')::date)
      or (period = 'month' and period_start = date_trunc('month', now() at time zone 'utc')::date));
end $$;
-- What each creation used, to give exactly that back if its server stops.
alter table public.media add column charge jsonb;

create or replace function public.set_credit_use(p_user uuid, p_auto boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.credit_wallets (user_id, auto_use) values (p_user, p_auto) on conflict (user_id) do update set auto_use = excluded.auto_use;
$$;

-- ───────────── Offers ─────────────
/* Whether somebody can use an offer now: null when they can, or why not. */
create or replace function public.offer_problem(p_offer public.offers, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_offer.id is null or not p_offer.enabled or p_offer.starts_at > now()
      or (p_offer.user_id is not null and p_offer.user_id <> p_user) then 'offer_unknown'
    when exists (select 1 from public.offer_uses where offer_id = p_offer.id and user_id = p_user) then 'offer_used'
    when p_offer.ends_at <= now() or p_offer.uses >= p_offer.max_uses then 'offer_ended'
    when p_offer.audience = 'new' and (select created_at from auth.users where id = p_user) < now() - interval '14 days' then 'offer_not_for_you'
    when p_offer.audience = 'free' and public.plan_rank(p_user) > 0 then 'offer_not_for_you'
    when p_offer.kind = 'plan' and exists (select 1 from public.subscriptions
      where user_id = p_user and plan_id = p_offer.plan_id and ended_at is null and ends_at is null) then 'offer_not_for_you'
  end;
$$;

create or replace function public.offers_for(p_user uuid) returns setof public.offers
language sql stable security definer set search_path = '' as $$
  select o.* from public.offers o
  where o.code is null and public.offer_problem(o, p_user) is null
  order by o.ends_at nulls last, o.created_at desc limit 20;
$$;

/* Takes a plan or credits from an offer, once per person. A discount is used when paying. */
create or replace function public.redeem_offer(p_user uuid, p_code text, p_offer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.offers; v_problem text;
begin
  select * into v from public.offers
    where case when p_code is not null then code = upper(btrim(p_code)) else id = p_offer and code is null end for update;
  v_problem := public.offer_problem(v, p_user);
  if v_problem is not null then return jsonb_build_object('problem', v_problem); end if;
  if v.kind = 'discount' then return jsonb_build_object('problem', 'offer_at_checkout'); end if;
  insert into public.offer_uses (offer_id, user_id) values (v.id, p_user);
  update public.offers set uses = uses + 1 where id = v.id;
  if v.kind = 'plan' then
    perform public.start_subscription(p_user, v.plan_id, v.days, 'offer', null, v.id, '');
  else
    perform public.move_credits(p_user, v.credits, 'offer', null, null, '');
  end if;
  return jsonb_build_object('kind', v.kind, 'plan_id', v.plan_id, 'days', v.days, 'credits', v.credits);
end $$;

-- ───────────── Buying ─────────────
/* The price for one person now, with the best discount they can have. Prices never come from the client. */
create or replace function public.quote(p_user uuid, p_plan text, p_pack uuid, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_price numeric; v_days integer; v_credits integer; v_offer public.offers; v_problem text;
  v_currency text := (select value #>> '{}' from public.app_settings where key = 'currency');
begin
  if p_plan is not null then
    select price, days into v_price, v_days from public.plans where id = p_plan and enabled and price is not null;
  else
    select price, credits into v_price, v_credits from public.credit_packs where id = p_pack and enabled;
  end if;
  if v_price is null then raise exception 'not for sale' using errcode = 'P0002'; end if;
  if nullif(btrim(p_code), '') is not null then
    select * into v_offer from public.offers where code = upper(btrim(p_code));
    v_problem := public.offer_problem(v_offer, p_user);
    if v_problem is null and (v_offer.kind <> 'discount' or (v_offer.plan_id is not null and v_offer.plan_id is distinct from p_plan)) then
      v_problem := 'offer_not_for_you';
    end if;
    if v_problem is not null then return jsonb_build_object('problem', v_problem); end if;
  else
    select * into v_offer from public.offers o
      where o.kind = 'discount' and o.code is null and (o.plan_id is null or o.plan_id = p_plan) and public.offer_problem(o, p_user) is null
      order by o.percent desc limit 1;
  end if;
  return jsonb_build_object('list_price', v_price, 'amount', round(v_price * (100 - coalesce(v_offer.percent, 0)) / 100, case v_currency when 'DZD' then 0 else 2 end),
    'percent', coalesce(v_offer.percent, 0), 'offer_id', v_offer.id, 'days', v_days, 'credits', v_credits,
    'currency', v_currency);
end $$;

/* Writes down a purchase before its payer is sent to the provider. It gives nothing. */
create or replace function public.create_payment(p_user uuid, p_provider text, p_live boolean, p_plan text, p_pack uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.quote(p_user, p_plan, p_pack, p_code); v_payment public.payments;
begin
  if v ? 'problem' then return v; end if;
  if p_plan is not null and exists (select 1 from public.subscriptions where user_id = p_user and plan_id = p_plan and ended_at is null and ends_at is null) then
    raise exception 'this plan has no end already' using errcode = '23505';
  end if;
  insert into public.payments (user_id, provider, live, plan_id, days, credits, offer_id, list_price, amount, currency)
    values (p_user, p_provider, p_live, p_plan, (v ->> 'days')::integer, (v ->> 'credits')::integer, (v ->> 'offer_id')::uuid,
      (v ->> 'list_price')::numeric, (v ->> 'amount')::numeric, v ->> 'currency') returning * into v_payment;
  return to_jsonb(v_payment);
end $$;

create or replace function public.set_payment_ref(p_id uuid, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.payments set provider_ref = p_ref where id = p_id and provider_ref is null;
  if not found then raise exception 'payment already has a reference' using errcode = '23505'; end if;
end $$;

/* Applies what the provider itself said about a payment. Safe to repeat: a payment gives what was bought once. */
create or replace function public.settle_payment(p_provider text, p_ref text, p_status text, p_amount numeric, p_currency text, p_live boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.payments;
begin
  select * into v from public.payments where provider = p_provider and provider_ref = p_ref for update;
  if not found then raise exception 'no such payment' using errcode = 'P0002'; end if;
  if v.status in ('paid', 'refunded', 'review') or p_status = 'pending' or p_status = v.status then return v.status; end if;
  if p_status in ('failed', 'canceled') then
    update public.payments set status = p_status where id = v.id;
    return p_status;
  end if;
  if p_status <> 'paid' then raise exception 'unknown status' using errcode = '22023'; end if;
  if p_amount is distinct from v.amount or upper(p_currency) is distinct from v.currency or p_live is distinct from v.live then
    update public.payments set status = 'review' where id = v.id;
    return 'review';
  end if;
  update public.payments set status = 'paid', paid_at = now(), invoice = nextval('public.invoice_numbers') where id = v.id;
  if v.user_id is null then return 'paid'; end if;
  if v.plan_id is not null then
    perform public.start_subscription(v.user_id, v.plan_id, v.days, 'payment', v.id, v.offer_id, '');
  else
    perform public.move_credits(v.user_id, v.credits, 'payment', null, v.id, '');
  end if;
  if v.offer_id is not null then
    insert into public.offer_uses (offer_id, user_id) values (v.offer_id, v.user_id) on conflict do nothing;
    if found then update public.offers set uses = uses + 1 where id = v.offer_id; end if;
  end if;
  return 'paid';
end $$;

/* A person stops a plan of their own early. */
create or replace function public.end_subscription(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.subscriptions set ended_at = now() where id = p_id and user_id = p_user and ended_at is null and (ends_at is null or ends_at > now());
  if not found then raise exception 'no such subscription' using errcode = 'P0002'; end if;
end $$;

-- ───────────── Administrators ─────────────
/* Nobody but the owner gives things to their own account. */
create or replace function public.require_giver(p_actor uuid, p_target uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin');
begin
  if not exists (select 1 from auth.users where id = p_target) then raise exception 'no such user' using errcode = 'P0002'; end if;
  if p_actor = p_target and v_actor <> 'platform_owner' then raise exception 'not allowed' using errcode = '42501'; end if;
  return v_actor;
end $$;

create or replace function public.admin_grant_plan(p_actor uuid, p_target uuid, p_plan text, p_days integer, p_note text, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_giver(p_actor, p_target); v_id uuid;
begin
  if p_plan = 'free' or not exists (select 1 from public.plans where id = p_plan) then raise exception 'no such plan' using errcode = 'P0002'; end if;
  v_id := public.start_subscription(p_target, p_plan, p_days, 'grant', null, null, p_note);
  perform public.write_audit(p_actor, v_actor, 'grant.plan', 'user', p_target::text,
    jsonb_build_object('plan', p_plan, 'days', p_days, 'note', p_note, 'subscription', v_id), p_ip);
end $$;

create or replace function public.admin_grant_credits(p_actor uuid, p_target uuid, p_amount integer, p_note text, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_giver(p_actor, p_target); v_balance integer;
begin
  v_balance := public.move_credits(p_target, p_amount, 'grant', null, null, p_note);
  perform public.write_audit(p_actor, v_actor, 'grant.credits', 'user', p_target::text,
    jsonb_build_object('amount', p_amount, 'balance', v_balance, 'note', p_note), p_ip);
end $$;

create or replace function public.admin_end_subscription(p_actor uuid, p_id uuid, p_ip text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin'); v public.subscriptions;
begin
  select * into v from public.subscriptions where id = p_id;
  if not found then raise exception 'no such subscription' using errcode = 'P0002'; end if;
  perform public.require_giver(p_actor, v.user_id);
  perform public.end_subscription(v.user_id, p_id);
  perform public.write_audit(p_actor, v_actor, 'subscription.end', 'user', v.user_id::text, jsonb_build_object('plan', v.plan_id, 'subscription', p_id), p_ip);
  return v.user_id;
end $$;

/* Creates or changes a plan, with its limits. The free plan's limits are everybody's. */
create or replace function public.admin_save_plan(p_actor uuid, p_id text, p_plan jsonb, p_limits jsonb, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin'); v_old public.plans; v public.plans; l record;
begin
  select * into v_old from public.plans where id = p_id for update;
  if found then v := v_old;
  else v := jsonb_populate_record(null::public.plans, '{"days": 30, "enabled": false, "description": {}}');
  end if;
  v := jsonb_populate_record(v, p_plan - 'id' - 'updated_at');
  insert into public.plans (id, rank, name, description, price, days, storage_mb, enabled)
    values (p_id, v.rank, v.name, v.description, v.price, v.days, v.storage_mb, v.enabled)
    on conflict (id) do update set rank = excluded.rank, name = excluded.name, description = excluded.description, price = excluded.price,
      days = excluded.days, storage_mb = excluded.storage_mb, enabled = excluded.enabled;
  for l in select * from jsonb_to_recordset(p_limits) as x(kind text, daily integer, monthly integer) loop
    if p_id = 'free' then
      update public.usage_limits set daily = l.daily, monthly = l.monthly where kind = l.kind;
    else
      insert into public.plan_limits (plan_id, kind, daily, monthly) values (p_id, l.kind, l.daily, l.monthly)
        on conflict (plan_id, kind) do update set daily = excluded.daily, monthly = excluded.monthly;
    end if;
  end loop;
  perform public.write_audit(p_actor, v_actor, case when v_old.id is null then 'plan.create' else 'plan.update' end, 'plan', p_id,
    p_plan || jsonb_build_object('limits', p_limits, 'before', to_jsonb(v_old)), p_ip);
end $$;

create or replace function public.admin_save_pack(p_actor uuid, p_id uuid, p_credits integer, p_price numeric, p_enabled boolean, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin'); v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  insert into public.credit_packs (id, credits, price, enabled) values (v_id, p_credits, p_price, p_enabled)
    on conflict (id) do update set credits = excluded.credits, price = excluded.price, enabled = excluded.enabled;
  perform public.write_audit(p_actor, v_actor, 'pack.save', 'pack', v_id::text, jsonb_build_object('credits', p_credits, 'price', p_price, 'enabled', p_enabled), p_ip);
end $$;

create or replace function public.admin_set_credit_price(p_actor uuid, p_kind text, p_credits integer, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin'); v_old integer;
begin
  select credits into v_old from public.credit_prices where kind = p_kind for update;
  if not found then raise exception 'unknown kind' using errcode = 'P0002'; end if;
  update public.credit_prices set credits = p_credits where kind = p_kind;
  perform public.write_audit(p_actor, v_actor, 'credit.price', 'limit', p_kind, jsonb_build_object('from', v_old, 'to', p_credits), p_ip);
end $$;

create or replace function public.admin_create_offer(p_actor uuid, p_offer jsonb, p_ip text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin'); v public.offers; v_id uuid;
begin
  v := jsonb_populate_record(null::public.offers, p_offer);
  insert into public.offers (title, code, kind, plan_id, days, credits, percent, audience, user_id, starts_at, ends_at, max_uses)
    values (v.title, v.code, v.kind, v.plan_id, v.days, v.credits, v.percent, v.audience, v.user_id, coalesce(v.starts_at, now()), v.ends_at, v.max_uses)
    returning id into v_id;
  perform public.write_audit(p_actor, v_actor, 'offer.create', 'offer', v_id::text, jsonb_strip_nulls(p_offer), p_ip);
  return v_id;
end $$;

create or replace function public.admin_set_offer(p_actor uuid, p_id uuid, p_enabled boolean, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin'); v_title text;
begin
  update public.offers set enabled = p_enabled where id = p_id returning title into v_title;
  if not found then raise exception 'no such offer' using errcode = 'P0002'; end if;
  perform public.write_audit(p_actor, v_actor, 'offer.set', 'offer', p_id::text, jsonb_build_object('title', v_title, 'enabled', p_enabled), p_ip);
end $$;

/* Records money given back in the provider's own dashboard, and takes back what was bought: the plan, or the credits still there. */
create or replace function public.admin_refund_payment(p_actor uuid, p_id uuid, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin'); v public.payments; v_take integer := 0;
begin
  select * into v from public.payments where id = p_id for update;
  if not found then raise exception 'no such payment' using errcode = 'P0002'; end if;
  if v.status not in ('paid', 'review') then raise exception 'not paid' using errcode = '23514'; end if;
  update public.payments set status = 'refunded', refunded_at = now() where id = p_id;
  if v.status = 'paid' and v.user_id is not null then
    update public.subscriptions set ended_at = now() where payment_id = p_id and ended_at is null;
    if v.credits is not null then
      select least(balance, v.credits) into v_take from public.credit_wallets where user_id = v.user_id for update;
      if v_take > 0 then perform public.move_credits(v.user_id, -v_take, 'refund', null, p_id, ''); end if;
    end if;
  end if;
  perform public.write_audit(p_actor, v_actor, 'payment.refund', 'payment', p_id::text,
    jsonb_build_object('user', v.user_id, 'amount', v.amount, 'currency', v.currency, 'credits_taken', v_take), p_ip);
end $$;

/* Payments open only after one has gone through from end to end. */
create or replace function public.check_payments_tested() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.key = 'payments_enabled' and new.value = 'true' and not exists (select 1 from public.payments where status in ('paid', 'refunded')) then
    raise exception 'no payment was tested yet' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger t_payments_tested before insert or update on public.app_settings for each row execute function public.check_payments_tested();

create or replace function public.admin_update_model(p_actor uuid, p_id bigint, p_patch jsonb, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor text := public.require_role(p_actor, 'admin'); v_old public.ai_model_catalog; v_new public.ai_model_catalog;
  v_allowed text[] := array['enabled', 'approved', 'priority', 'tier', 'vision', 'display_name', 'billing', 'strengths', 'languages',
    'context_tokens', 'max_output_tokens', 'quality', 'free_quota', 'licence', 'commercial_use', 'notes',
    'input_usd_per_mtok', 'output_usd_per_mtok', 'cached_usd_per_mtok', 'unit_usd', 'min_rank'];
begin
  if exists (select 1 from jsonb_object_keys(p_patch) k where k <> all (v_allowed)) then raise exception 'unknown field' using errcode = '22023'; end if;
  select * into v_old from public.ai_model_catalog where id = p_id for update;
  if not found then raise exception 'no such model' using errcode = 'P0002'; end if;
  v_new := jsonb_populate_record(v_old, p_patch - 'approved');
  if p_patch ? 'approved' then
    if (p_patch ->> 'approved')::boolean then
      v_new.approved_at := coalesce(v_old.approved_at, now());
      v_new.approved_by := coalesce(v_old.approved_by, p_actor);
    else
      v_new.approved_at := null; v_new.approved_by := null; v_new.enabled := false;
    end if;
  end if;
  if (v_old.approved_at is null and v_new.approved_at is not null)
    or (v_new.enabled and v_new.billing = 'paid' and not (v_old.enabled and v_old.billing = 'paid')) 
    or (v_old.billing <> v_new.billing) then
    perform public.require_role(p_actor, 'super_admin');
  end if;
  update public.ai_model_catalog set (enabled, approved_at, approved_by, priority, tier, vision, display_name, billing, strengths, languages,
      context_tokens, max_output_tokens, quality, free_quota, licence, commercial_use, notes,
      input_usd_per_mtok, output_usd_per_mtok, cached_usd_per_mtok, unit_usd, min_rank)
    = (v_new.enabled, v_new.approved_at, v_new.approved_by, v_new.priority, v_new.tier, v_new.vision, v_new.display_name, v_new.billing, v_new.strengths, v_new.languages,
      v_new.context_tokens, v_new.max_output_tokens, v_new.quality, v_new.free_quota, v_new.licence, v_new.commercial_use, v_new.notes,
      v_new.input_usd_per_mtok, v_new.output_usd_per_mtok, v_new.cached_usd_per_mtok, v_new.unit_usd, v_new.min_rank)
    where id = p_id;
  perform public.write_audit(p_actor, v_actor, 'model.update', 'model', v_old.provider_id || '/' || v_old.model, p_patch, p_ip);
end $$;

do $$
declare f text;
begin
  foreach f in array array['current_plan(uuid)', 'plan_rank(uuid)', 'user_limits(uuid)', 'storage_used(uuid)', 'plan_people()', 'usage_totals(uuid, timestamptz)',
    'consume_usage(uuid, text, integer)', 'release_usage(uuid, text, integer, integer)', 'set_credit_use(uuid, boolean)', 'offers_for(uuid)',
    'redeem_offer(uuid, text, uuid)', 'quote(uuid, text, uuid, text)', 'create_payment(uuid, text, boolean, text, uuid, text)',
    'set_payment_ref(uuid, text)', 'settle_payment(text, text, text, numeric, text, boolean)', 'end_subscription(uuid, uuid)',
    'admin_grant_plan(uuid, uuid, text, integer, text, text)', 'admin_grant_credits(uuid, uuid, integer, text, text)',
    'admin_end_subscription(uuid, uuid, text)', 'admin_save_plan(uuid, text, jsonb, jsonb, text)',
    'admin_save_pack(uuid, uuid, integer, numeric, boolean, text)', 'admin_set_credit_price(uuid, text, integer, text)',
    'admin_create_offer(uuid, jsonb, text)', 'admin_set_offer(uuid, uuid, boolean, text)', 'admin_refund_payment(uuid, uuid, text)',
    'admin_update_model(uuid, bigint, jsonb, text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- Only the functions above may call these.
  foreach f in array array['move_credits(uuid, integer, text, text, uuid, text)', 'start_subscription(uuid, text, integer, text, uuid, uuid, text)',
    'offer_problem(public.offers, uuid)', 'require_giver(uuid, uuid)', 'check_payments_tested()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
