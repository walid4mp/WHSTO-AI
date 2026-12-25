-- Roles, suspension and the administrators' audit trail.
-- Only the API's service role can run these functions, and each one checks the acting person's role here,
-- in the database, in the same transaction as the change and its audit entry.

create table public.user_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user'
    check (role in ('user', 'support', 'moderator', 'admin', 'super_admin', 'platform_owner')),
  suspended_at timestamptz,
  suspended_reason text check (char_length(suspended_reason) <= 300),
  updated_at timestamptz not null default now()
);
create index user_access_role on public.user_access (role) where role <> 'user';
create trigger t_user_access before update on public.user_access for each row execute function public.touch_updated_at();

create table public.audit_logs (
  id bigint generated always as identity primary key,
  -- No foreign keys: entries outlive the accounts they mention.
  actor_id uuid,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id text,
  detail jsonb not null default '{}',
  ip text,
  created_at timestamptz not null default clock_timestamp()
);
create index audit_logs_target on public.audit_logs (target_type, target_id, id desc);

alter table public.user_access enable row level security;
alter table public.audit_logs enable row level security;
-- No client access. The server reads both, and can only add to the trail.
grant select on public.user_access, public.audit_logs to service_role;
revoke insert, update, delete, truncate on public.user_access, public.audit_logs from service_role;

create or replace function public.role_rank(p_role text) returns integer
language sql immutable set search_path = '' as $$
  select coalesce(array_position(array['user', 'support', 'moderator', 'admin', 'super_admin', 'platform_owner'], p_role), 1) - 1;
$$;

/* Returns the actor's role, or stops everything with a "forbidden" error. */
create or replace function public.require_role(p_actor uuid, p_role text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_role text;
begin
  select role into v_role from public.user_access where user_id = p_actor and suspended_at is null;
  if public.role_rank(coalesce(v_role, 'user')) < public.role_rank(p_role) then
    raise exception 'role % needed', p_role using errcode = '42501';
  end if;
  return v_role;
end $$;

create or replace function public.write_audit(p_actor uuid, p_role text, p_action text, p_type text, p_target text, p_detail jsonb, p_ip text)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_id, actor_role, action, target_type, target_id, detail, ip)
  values (p_actor, p_role, p_action, p_type, p_target, coalesce(p_detail, '{}'), p_ip);
$$;

/* First owner only. Nobody can call it through the API: an operator runs it on the database, by account id. */
create or replace function public.bootstrap_platform_owner(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  lock table public.user_access in share row exclusive mode;
  if exists (select 1 from public.user_access where role = 'platform_owner') then
    raise exception 'there is already a platform owner';
  end if;
  if not exists (select 1 from auth.users where id = p_user and email_confirmed_at is not null) then
    raise exception 'no confirmed account with this id';
  end if;
  insert into public.user_access (user_id, role) values (p_user, 'platform_owner')
    on conflict (user_id) do update set role = excluded.role, suspended_at = null, suspended_reason = null;
  perform public.write_audit(null, 'operator', 'role.bootstrap', 'user', p_user::text, '{"to": "platform_owner"}', null);
end $$;

create or replace function public.admin_set_role(p_actor uuid, p_target uuid, p_role text, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text; v_old text;
begin
  -- One change at a time, so two owners cannot remove each other.
  lock table public.user_access in share row exclusive mode;
  v_actor := public.require_role(p_actor, 'super_admin');
  if not exists (select 1 from auth.users where id = p_target) then raise exception 'no such user' using errcode = 'P0002'; end if;
  v_old := coalesce((select role from public.user_access where user_id = p_target), 'user');
  -- Nobody changes their own role, so an owner always remains. Others act only below their own rank.
  if p_actor = p_target or (v_actor <> 'platform_owner'
      and greatest(public.role_rank(v_old), public.role_rank(p_role)) >= public.role_rank(v_actor)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.user_access (user_id, role) values (p_target, p_role)
    on conflict (user_id) do update set role = excluded.role;
  perform public.write_audit(p_actor, v_actor, 'user.role', 'user', p_target::text, jsonb_build_object('from', v_old, 'to', p_role), p_ip);
end $$;

create or replace function public.admin_set_suspension(p_actor uuid, p_target uuid, p_suspended boolean, p_reason text, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text; v_target text;
begin
  lock table public.user_access in share row exclusive mode;
  v_actor := public.require_role(p_actor, 'moderator');
  if not exists (select 1 from auth.users where id = p_target) then raise exception 'no such user' using errcode = 'P0002'; end if;
  v_target := coalesce((select role from public.user_access where user_id = p_target), 'user');
  if p_actor = p_target or public.role_rank(v_target) >= public.role_rank(v_actor) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.user_access (user_id, suspended_at, suspended_reason)
    values (p_target, case when p_suspended then now() end, case when p_suspended then p_reason end)
    on conflict (user_id) do update set suspended_at = excluded.suspended_at, suspended_reason = excluded.suspended_reason;
  if p_suspended then delete from auth.sessions where user_id = p_target; end if;
  perform public.write_audit(p_actor, v_actor, case when p_suspended then 'user.suspend' else 'user.restore' end,
    'user', p_target::text, jsonb_build_object('reason', p_reason), p_ip);
end $$;

/* Limits for everyone, or for one person when p_target is given. Null daily and monthly remove a person's own limits. */
create or replace function public.admin_set_limit(p_actor uuid, p_kind text, p_daily integer, p_monthly integer, p_target uuid, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin'); v_old jsonb;
begin
  if p_target is null then
    select to_jsonb(l) into v_old from public.usage_limits l where kind = p_kind for update;
    update public.usage_limits set daily = p_daily, monthly = p_monthly where kind = p_kind;
    if not found then raise exception 'unknown kind' using errcode = 'P0002'; end if;
  else
    select to_jsonb(l) into v_old from public.user_usage_limits l where kind = p_kind and user_id = p_target;
    if p_daily is null and p_monthly is null then
      delete from public.user_usage_limits where user_id = p_target and kind = p_kind;
    else
      insert into public.user_usage_limits (user_id, kind, daily, monthly) values (p_target, p_kind, p_daily, p_monthly)
        on conflict (user_id, kind) do update set daily = excluded.daily, monthly = excluded.monthly;
    end if;
  end if;
  perform public.write_audit(p_actor, v_actor, 'limit.set', case when p_target is null then 'limit' else 'user' end, coalesce(p_target::text, p_kind),
    jsonb_build_object('kind', p_kind, 'daily', p_daily, 'monthly', p_monthly, 'before', v_old), p_ip);
end $$;

create or replace function public.admin_set_setting(p_actor uuid, p_key text, p_value jsonb, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin'); v_old jsonb;
begin
  select value into v_old from public.app_settings where key = p_key for update;
  if not found then raise exception 'unknown setting' using errcode = 'P0002'; end if;
  if jsonb_typeof(v_old) <> jsonb_typeof(p_value) then raise exception 'wrong type' using errcode = '22023'; end if;
  update public.app_settings set value = p_value where key = p_key;
  perform public.write_audit(p_actor, v_actor, 'setting.set', 'setting', p_key, jsonb_build_object('from', v_old, 'to', p_value), p_ip);
end $$;

create or replace function public.admin_list_users(p_actor uuid, p_query text, p_role text, p_before timestamptz, p_limit integer)
returns table (id uuid, email text, display_name text, role text, suspended_at timestamptz, suspended_reason text,
  confirmed boolean, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_pattern text := '%' || replace(replace(replace(coalesce(p_query, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform public.require_role(p_actor, 'support');
  return query
    select u.id, u.email::text, p.display_name, coalesce(a.role, 'user'), a.suspended_at, a.suspended_reason,
      u.email_confirmed_at is not null, u.created_at, u.last_sign_in_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.user_access a on a.user_id = u.id
    where (coalesce(p_query, '') = '' or u.email ilike v_pattern or p.display_name ilike v_pattern or u.id::text = p_query)
      and (p_role is null or coalesce(a.role, 'user') = p_role)
      and (p_before is null or u.created_at < p_before)
    order by u.created_at desc limit least(p_limit, 100);
end $$;

create or replace function public.admin_overview(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_day timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc'; v_week timestamptz := now() - interval '7 days';
begin
  perform public.require_role(p_actor, 'support');
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'new_users_7d', (select count(*) from auth.users where created_at > v_week),
    'active_users_7d', (select count(distinct user_id) from public.messages where role = 'user' and created_at > v_week),
    'suspended', (select count(*) from public.user_access where suspended_at is not null),
    'messages_today', (select count(*) from public.messages where role = 'user' and created_at >= v_day),
    'cost_today_usd', public.ai_spend_today(),
    'budget_usd', (select value from public.app_settings where key = 'daily_budget_usd'),
    'days', (select coalesce(jsonb_agg(d order by d.day), '[]') from (
      select to_char(g, 'YYYY-MM-DD') as day,
        (select count(*) from public.messages m where m.role = 'user' and m.created_at >= g and m.created_at < g + interval '1 day') as messages,
        (select coalesce(sum(r.cost_usd), 0) from public.usage_records r where r.created_at >= g and r.created_at < g + interval '1 day') as cost_usd
      from generate_series(v_day - interval '13 days', v_day, interval '1 day') g) d),
    'models', (select coalesce(jsonb_agg(m order by m.calls desc), '[]') from (
      select provider, model, count(*) as calls, count(*) filter (where status = 'error') as errors,
        round(percentile_cont(.5) within group (order by latency_ms))::integer as median_ms,
        sum(input_tokens + output_tokens + cached_tokens) as tokens, sum(cost_usd) as cost_usd
      from public.usage_records where created_at > v_week group by 1, 2) m));
end $$;

revoke execute on function public.role_rank(text), public.require_role(uuid, text), public.bootstrap_platform_owner(uuid),
  public.write_audit(uuid, text, text, text, text, jsonb, text), public.admin_set_role(uuid, uuid, text, text),
  public.admin_set_suspension(uuid, uuid, boolean, text, text), public.admin_set_limit(uuid, text, integer, integer, uuid, text),
  public.admin_set_setting(uuid, text, jsonb, text), public.admin_list_users(uuid, text, text, timestamptz, integer),
  public.admin_overview(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_role(uuid, uuid, text, text), public.admin_set_suspension(uuid, uuid, boolean, text, text),
  public.admin_set_limit(uuid, text, integer, integer, uuid, text), public.admin_set_setting(uuid, text, jsonb, text),
  public.admin_list_users(uuid, text, text, timestamptz, integer), public.admin_overview(uuid) to service_role;
