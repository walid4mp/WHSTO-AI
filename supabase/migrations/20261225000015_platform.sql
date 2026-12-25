-- What administrators run the whole product with: switches, the look of the mark, words, announcements, help and faults.

/* ───────── Switches ───────── */

/* A feature is on unless it is listed here as false. */
insert into public.app_settings (key, value) values
  ('features', '{}'), ('maintenance', 'false'),
  ('watermark', '{"corner": "bottom-right", "size": 1, "opacity": 0.9}'),
  ('wardrobe_off', '[]'), ('support_open', 'true')
on conflict (key) do nothing;

/* The mark can be moved and resized within bounds that keep it readable. Nothing here can remove it. */
create or replace function public.check_app_setting() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.key = 'watermark' and not coalesce(
      new.value ->> 'corner' in ('bottom-right', 'bottom-left', 'top-right', 'top-left')
      and (new.value ->> 'size')::numeric between 0.8 and 1.6
      and (new.value ->> 'opacity')::numeric between 0.7 and 1, false) then
    raise exception 'the mark must stay readable' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger t_app_setting before insert or update on public.app_settings for each row execute function public.check_app_setting();

/* ───────── Words and announcements ───────── */

/* Replaces one text of the app in one language. The app's own text is used where there is no row. */
create table public.text_overrides (
  key text not null check (key ~ '^[a-z][a-zA-Z0-9_.]{1,79}$'),
  locale text not null check (locale in ('ar', 'en', 'fr')),
  text text not null check (char_length(text) between 1 and 1000),
  updated_at timestamptz not null default now(),
  primary key (key, locale)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  -- {"ar": "…", "en": "…", "fr": "…"}. Every language is needed, so nobody reads a language they did not choose.
  title jsonb not null check (jsonb_typeof(title) = 'object' and title ?& array['ar', 'en', 'fr']),
  body jsonb not null default '{}' check (jsonb_typeof(body) = 'object'),
  tone text not null default 'info' check (tone in ('info', 'warning')),
  link text check (link ~ '^(/[a-z]|https://)' and char_length(link) <= 500),
  starts_at timestamptz not null default now(),
  ends_at timestamptz check (ends_at > starts_at),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

/* ───────── Faults ───────── */

/* Server faults, without what people wrote: a route pattern and the kind of error. */
create table public.error_logs (
  id bigint generated always as identity primary key,
  method text not null,
  route text not null check (char_length(route) <= 200),
  name text not null check (char_length(name) <= 100),
  message text not null check (char_length(message) <= 500),
  place text check (char_length(place) <= 300),
  times integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index error_logs_last on public.error_logs (last_at desc);

/* The same fault within a day is counted, not repeated. Old ones go after 30 days. */
create or replace function public.log_error(p_method text, p_route text, p_name text, p_message text, p_place text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('log_error'));
  update public.error_logs set times = times + 1, last_at = now()
    where method = p_method and route = left(p_route, 200) and name = left(p_name, 100) and message = left(p_message, 500) and first_at > now() - interval '1 day';
  if not found then
    insert into public.error_logs (method, route, name, message, place) values (p_method, left(p_route, 200), left(p_name, 100), left(p_message, 500), left(p_place, 300));
    delete from public.error_logs where last_at < now() - interval '30 days';
  end if;
end $$;

/* ───────── Help ───────── */

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic text not null check (topic in ('problem', 'account', 'billing', 'content', 'idea', 'other')),
  subject text not null check (char_length(subject) between 1 and 150),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_user on public.support_tickets (user_id, updated_at desc);
create index support_tickets_time on public.support_tickets (updated_at desc);
create table public.support_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  staff boolean not null,
  -- Kept without the name when the person who answered is gone.
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index support_messages_ticket on public.support_messages (ticket_id, id);

/* Opens a request, or adds to one's own. Writing again reopens it. */
create or replace function public.ask_support(p_user uuid, p_ticket uuid, p_topic text, p_subject text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('support:' || p_user::text, 0));
  if p_ticket is null then
    if (select count(*) from public.support_tickets where user_id = p_user and status <> 'closed') >= 5 then
      raise exception 'too many open requests' using errcode = '23514', hint = 'support_many';
    end if;
    insert into public.support_tickets (user_id, topic, subject) values (p_user, p_topic, p_subject) returning id into v_id;
  else
    update public.support_tickets set status = 'open', updated_at = clock_timestamp() where id = p_ticket and user_id = p_user returning id into v_id;
    if v_id is null then raise exception 'no such request' using errcode = 'P0002'; end if;
    if (select count(*) from public.support_messages where ticket_id = v_id) >= 200 then raise exception 'too long' using errcode = '23514'; end if;
  end if;
  insert into public.support_messages (ticket_id, staff, author_id, body) values (v_id, false, p_user, p_body);
  return v_id;
end $$;

create or replace function public.close_support(p_user uuid, p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.support_tickets set status = 'closed', updated_at = clock_timestamp() where id = p_ticket and user_id = p_user;
  if not found then raise exception 'no such request' using errcode = 'P0002'; end if;
end $$;

/* ───────── Administration ───────── */

create or replace function public.admin_answer_support(p_actor uuid, p_ticket uuid, p_body text, p_close boolean, p_ip text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'support'); v_user uuid;
begin
  update public.support_tickets set status = case when p_close then 'closed' else 'answered' end, updated_at = clock_timestamp()
    where id = p_ticket returning user_id into v_user;
  if v_user is null then raise exception 'no such request' using errcode = 'P0002'; end if;
  if p_body is not null then insert into public.support_messages (ticket_id, staff, author_id, body) values (p_ticket, true, p_actor, p_body); end if;
  -- What was written stays in the conversation, not in the trail.
  perform public.write_audit(p_actor, v_actor, case when p_body is null then 'support.close' else 'support.answer' end, 'support', p_ticket::text, jsonb_build_object('closed', p_close), p_ip);
  return v_user;
end $$;

create or replace function public.admin_set_text(p_actor uuid, p_key text, p_locale text, p_text text, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin'); v_old text;
begin
  select text into v_old from public.text_overrides where key = p_key and locale = p_locale for update;
  if p_text is null then delete from public.text_overrides where key = p_key and locale = p_locale;
  else
    insert into public.text_overrides (key, locale, text) values (p_key, p_locale, p_text)
      on conflict (key, locale) do update set text = excluded.text, updated_at = now();
  end if;
  perform public.write_audit(p_actor, v_actor, 'text.set', 'text', p_key || '/' || p_locale, jsonb_build_object('from', v_old, 'to', p_text), p_ip);
end $$;

create or replace function public.admin_save_announcement(p_actor uuid, p_id uuid, p_data jsonb, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin'); v public.announcements; v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  v := jsonb_populate_record(null::public.announcements, p_data);
  insert into public.announcements (id, title, body, tone, link, starts_at, ends_at, enabled)
    values (v_id, v.title, coalesce(v.body, '{}'), v.tone, v.link, coalesce(v.starts_at, now()), v.ends_at, v.enabled)
    on conflict (id) do update set title = excluded.title, body = excluded.body, tone = excluded.tone, link = excluded.link,
      starts_at = excluded.starts_at, ends_at = excluded.ends_at, enabled = excluded.enabled;
  perform public.write_audit(p_actor, v_actor, 'announcement.save', 'announcement', v_id::text, p_data, p_ip);
end $$;
create or replace function public.admin_delete_announcement(p_actor uuid, p_id uuid, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin'); v public.announcements;
begin
  delete from public.announcements where id = p_id returning * into v;
  if v.id is null then raise exception 'no such announcement' using errcode = 'P0002'; end if;
  perform public.write_audit(p_actor, v_actor, 'announcement.delete', 'announcement', p_id::text, jsonb_build_object('title', v.title), p_ip);
end $$;

/* Only counts: nobody's words, pictures or names. */
create or replace function public.admin_analytics(p_actor uuid, p_days integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc' - make_interval(days => p_days - 1);
begin
  perform public.require_role(p_actor, 'support');
  return jsonb_build_object(
    'days', (select jsonb_agg(d order by d.day) from (
      select to_char(g, 'YYYY-MM-DD') as day,
        (select count(*) from auth.users where created_at >= g and created_at < g + interval '1 day') as signups,
        (select count(distinct user_id) from public.usage_records where user_id is not null and created_at >= g and created_at < g + interval '1 day') as active,
        (select count(*) from public.messages where role = 'user' and created_at >= g and created_at < g + interval '1 day') as messages,
        (select count(*) from public.media where created_at >= g and created_at < g + interval '1 day') as creations
      from generate_series(v_from, now(), interval '1 day') g) d),
    'locales', (select coalesce(jsonb_object_agg(locale, n), '{}') from (select locale, count(*) as n from public.profiles group by 1) x),
    'plans', (select coalesce(jsonb_object_agg(plan_id, n), '{}') from (
      select plan_id, count(distinct user_id) as n from public.subscriptions where ended_at is null and starts_at <= now() and (ends_at is null or ends_at > now()) group by 1) x),
    -- Every kind of work, by the name the server gives it.
    'tasks', (select coalesce(jsonb_agg(x order by x.calls desc), '[]') from (
      select task, count(*) as calls, count(*) filter (where status = 'error') as failed, count(distinct user_id) as people,
        sum(input_tokens + output_tokens + cached_tokens) as tokens, sum(cost_usd) as cost_usd,
        round(percentile_cont(.5) within group (order by latency_ms))::integer as median_ms
      from public.usage_records where created_at >= v_from group by 1) x),
    'creations', (select coalesce(jsonb_agg(x order by x.total desc), '[]') from (
      select kind, tool, count(*) as total, count(*) filter (where status = 'failed') as failed, count(distinct user_id) as people,
        coalesce(sum(seconds) filter (where status = 'ready'), 0) as seconds, coalesce(sum(size_bytes), 0) as bytes
      from public.media where created_at >= v_from group by 1, 2) x),
    'family_on', (select count(*) from public.profiles where character ->> 'family' = 'true'),
    'outfits', (select coalesce(jsonb_object_agg(outfit, n), '{}') from (select coalesce(character ->> 'outfit', 'classic') as outfit, count(*) as n from public.profiles group by 1) x));
end $$;

create or replace function public.admin_storage(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role(p_actor, 'admin');
  return jsonb_build_object(
    'kinds', (select jsonb_agg(x) from (
      select 'files' as kind, count(*) as items, coalesce(sum(size_bytes), 0) as bytes from public.attachments
      union all select kind, count(*), coalesce(sum(size_bytes), 0) from public.media where status = 'ready' group by kind) x),
    'buckets', (select coalesce(jsonb_agg(x order by x.bytes desc), '[]') from (
      select bucket_id as bucket, count(*) as items, coalesce(sum((metadata ->> 'size')::bigint), 0) as bytes from storage.objects group by 1) x),
    'people', (select coalesce(jsonb_agg(x order by x.bytes desc), '[]') from (
      select s.user_id as id, p.display_name as name, sum(s.bytes) as bytes from (
        select user_id, size_bytes::bigint as bytes from public.attachments union all select user_id, coalesce(size_bytes, 0) from public.media) s
      join public.profiles p on p.id = s.user_id group by 1, 2 order by 3 desc limit 10) x));
end $$;

create or replace function public.admin_faults(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role(p_actor, 'admin');
  return jsonb_build_object(
    'server', (select coalesce(jsonb_agg(x order by x.last_at desc), '[]') from (select * from public.error_logs order by last_at desc limit 100) x),
    'models', (select coalesce(jsonb_agg(x order by x.last_at desc), '[]') from (
      select provider, model, task, coalesce(error_code, 'error') as code, count(*) as times, max(created_at) as last_at
      from public.usage_records where status = 'error' and created_at > now() - interval '7 days' group by 1, 2, 3, 4 order by 6 desc limit 100) x),
    'creations', (select coalesce(jsonb_agg(x order by x.last_at desc), '[]') from (
      select kind, tool, coalesce(error_code, 'error') as code, count(*) as times, max(created_at) as last_at
      from public.media where status = 'failed' and created_at > now() - interval '7 days' group by 1, 2, 3 order by 5 desc limit 100) x));
end $$;

create or replace function public.admin_security(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role(p_actor, 'admin');
  return jsonb_build_object(
    'staff', (select coalesce(jsonb_agg(x order by public.role_rank(x.role) desc, x.last_sign_in_at desc nulls last), '[]') from (
      select u.id, u.email, p.display_name, a.role, a.suspended_at, u.last_sign_in_at
      from public.user_access a join auth.users u on u.id = a.user_id left join public.profiles p on p.id = u.id where a.role <> 'user') x),
    'suspended', (select coalesce(jsonb_agg(x order by x.suspended_at desc), '[]') from (
      select u.id, u.email, p.display_name, a.suspended_at, a.suspended_reason as reason
      from public.user_access a join auth.users u on u.id = a.user_id left join public.profiles p on p.id = u.id where a.suspended_at is not null order by 4 desc limit 100) x),
    'unconfirmed', (select count(*) from auth.users where email_confirmed_at is null),
    'sessions', (select count(*) from auth.sessions),
    'open_tables', (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity));
end $$;

do $$
declare t text; f text;
begin
  foreach t in array array['text_overrides', 'announcements', 'error_logs', 'support_tickets', 'support_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
  foreach f in array array['log_error(text, text, text, text, text)', 'ask_support(uuid, uuid, text, text, text)', 'close_support(uuid, uuid)',
    'admin_answer_support(uuid, uuid, text, boolean, text)', 'admin_set_text(uuid, text, text, text, text)',
    'admin_save_announcement(uuid, uuid, jsonb, text)', 'admin_delete_announcement(uuid, uuid, text)', 'admin_analytics(uuid, integer)',
    'admin_storage(uuid)', 'admin_faults(uuid)', 'admin_security(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  execute 'revoke execute on function public.check_app_setting() from public, anon, authenticated, service_role';
end $$;
