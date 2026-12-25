-- Profiles with a username, notices about more than reminders, and messages from administrators with consent.

alter table public.profiles
  add column username text unique check (username ~ '^[a-z][a-z0-9_]{2,19}$' and username not in ('admin', 'administrator', 'whsto', 'whsto_ai', 'whstoai', 'support', 'official', 'moderator', 'owner', 'system')),
  add column notify_creations boolean not null default true,
  add column notify_account boolean not null default true,
  add column notify_news boolean not null default true,
  -- Offers need a clear yes, and the moment of that yes is kept.
  add column notify_promos boolean not null default false,
  add column promos_agreed_at timestamptz;
grant update (username, notify_creations, notify_account, notify_news, notify_promos) on public.profiles to authenticated;

create or replace function public.keep_consent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.notify_promos is distinct from old.notify_promos then new.promos_agreed_at := case when new.notify_promos then now() end; end if;
  return new;
end $$;
create trigger keep_consent before update on public.profiles for each row execute function public.keep_consent();

/* Notices the app words itself carry a code and its details, so each person reads them in the language they use now. */
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('news', 'promo')),
  audience text not null check (audience in ('all', 'free', 'plan', 'new', 'inactive', 'selected')),
  plan_id text references public.plans (id),
  title jsonb not null,
  body jsonb not null default '{}',
  link text check (link ~ '^(/[a-z]|https://)' and char_length(link) <= 500),
  recipients integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index campaigns_plan on public.campaigns (plan_id);
create index campaigns_author on public.campaigns (created_by);

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check check (type in ('reminder', 'system', 'creation', 'account', 'security', 'support', 'news', 'promo')),
  add column code text,
  add column data jsonb not null default '{}',
  add column link text,
  add column campaign_id uuid references public.campaigns (id) on delete set null,
  add column pushed_at timestamptz;
create index notifications_campaign on public.notifications (campaign_id);
-- Reminders are pushed by their own worker; nothing old is sent again.
update public.notifications set pushed_at = created_at;
create index notifications_unpushed on public.notifications (created_at) where pushed_at is null and type <> 'reminder';

create or replace function public.notify(p_user uuid, p_type text, p_code text, p_data jsonb, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, type, title, code, data, link)
    select id, p_type, '', p_code, p_data, p_link from public.profiles
    where id = p_user and case p_type when 'creation' then notify_creations when 'account' then notify_account else true end;
end $$;

-- A creation that took a moment, or that failed. One that is ready at once is already in front of the person.
create or replace function public.notice_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'running' and (new.status = 'failed' or new.status = 'ready' and now() - new.created_at > interval '8 seconds') then
    perform public.notify(new.user_id, 'creation', case new.status when 'ready' then 'media_ready' else 'media_failed' end, jsonb_build_object('kind', new.kind), '/create');
  end if;
  return null;
end $$;
create trigger notice_media after update of status on public.media for each row execute function public.notice_media();

create or replace function public.notice_support() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.staff then
    perform public.notify(t.user_id, 'support', 'support_answer', jsonb_build_object('subject', t.subject), '/help') from public.support_tickets t where t.id = new.ticket_id;
  end if;
  return null;
end $$;
create trigger notice_support after insert on public.support_messages for each row execute function public.notice_support();

create or replace function public.notice_credits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.reason in ('grant', 'payment') and new.amount > 0 then
    perform public.notify(new.user_id, 'account', 'credits_added', jsonb_build_object('n', new.amount), '/plans');
  elsif new.reason = 'use' and new.balance < 10 and new.balance - new.amount >= 10 then
    perform public.notify(new.user_id, 'account', 'credits_low', jsonb_build_object('n', new.balance), '/plans');
  end if;
  return null;
end $$;
create trigger notice_credits after insert on public.credit_entries for each row execute function public.notice_credits();

alter table public.subscriptions add column warned_at timestamptz, add column over_at timestamptz;
create or replace function public.notice_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.source in ('grant', 'payment') then perform public.notify(new.user_id, 'account', 'plan_started', jsonb_build_object('plan', (select name from public.plans where id = new.plan_id)), '/plans'); end if;
  return null;
end $$;
create trigger notice_plan after insert on public.subscriptions for each row execute function public.notice_plan();

/* Run by the server every few minutes. Each plan is announced once, however many servers there are. */
create or replace function public.notice_expiry() returns integer
language plpgsql security definer set search_path = '' as $$
declare s record; v_count integer := 0;
begin
  for s in
    update public.subscriptions set warned_at = now()
      where warned_at is null and ended_at is null and ends_at between now() and now() + interval '3 days' and ends_at - starts_at > interval '4 days' returning *
  loop
    perform public.notify(s.user_id, 'account', 'plan_ending', jsonb_build_object('plan', (select name from public.plans where id = s.plan_id), 'at', s.ends_at), '/plans');
    v_count := v_count + 1;
  end loop;
  for s in
    update public.subscriptions set over_at = now()
      where over_at is null and coalesce(ended_at, ends_at) between now() - interval '3 days' and now() returning *
  loop
    -- Someone who has the same plan from elsewhere did not lose it.
    if (public.current_plan(s.user_id)).id <> s.plan_id then
      perform public.notify(s.user_id, 'account', 'plan_ended', jsonb_build_object('plan', (select name from public.plans where id = s.plan_id)), '/plans');
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;
create index subscriptions_unannounced on public.subscriptions (ends_at) where over_at is null;

-- A notice must never stop someone from changing a password.
create or replace function public.notice_security() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if old.encrypted_password <> '' and new.encrypted_password is distinct from old.encrypted_password then perform public.notify(new.id, 'security', 'password_changed', '{}', '/settings'); end if;
    if old.email is not null and new.email is distinct from old.email then perform public.notify(new.id, 'security', 'email_changed', '{}', '/settings'); end if;
  exception when others then raise warning 'notice_security: %', sqlerrm;
  end;
  return null;
end $$;
create trigger notice_security after update of encrypted_password, email on auth.users for each row execute function public.notice_security();

/* Who a campaign reaches. Offers go only to people who asked for them, news to people who did not say no. */
create or replace function public.campaign_people(p_campaign public.campaigns, p_users uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p join auth.users u on u.id = p.id left join public.user_access a on a.user_id = p.id
  where u.email_confirmed_at is not null and a.suspended_at is null
    and case p_campaign.kind when 'promo' then p.notify_promos else p.notify_news end
    and case p_campaign.audience
      when 'all' then true
      when 'free' then (public.current_plan(p.id)).id = 'free'
      when 'plan' then (public.current_plan(p.id)).id = p_campaign.plan_id
      when 'new' then u.created_at > now() - interval '7 days'
      when 'inactive' then coalesce(u.last_sign_in_at, u.created_at) < now() - interval '30 days'
      when 'selected' then p.id = any (p_users) else false end
$$;
create or replace function public.admin_campaign_reach(p_actor uuid, p_data jsonb, p_users uuid[]) returns integer
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role(p_actor, 'admin');
  return (select count(*) from public.campaign_people(jsonb_populate_record(null::public.campaigns, p_data), p_users));
end $$;
create or replace function public.admin_send_campaign(p_actor uuid, p_data jsonb, p_users uuid[], p_ip text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin'); v public.campaigns; v_count integer;
begin
  v := jsonb_populate_record(null::public.campaigns, p_data);
  insert into public.campaigns (kind, audience, plan_id, title, body, link, created_by)
    values (v.kind, v.audience, v.plan_id, v.title, coalesce(v.body, '{}'), v.link, p_actor) returning * into v;
  insert into public.notifications (user_id, type, title, body, link, campaign_id)
    select p.id, v.kind, coalesce(v.title ->> p.locale, v.title ->> 'en'), coalesce(v.body ->> p.locale, v.body ->> 'en', ''), v.link, v.id
    from public.campaign_people(v, p_users) c join public.profiles p on p.id = c;
  get diagnostics v_count = row_count;
  update public.campaigns set recipients = v_count where id = v.id;
  perform public.write_audit(p_actor, v_actor, 'campaign.send', 'campaign', v.id::text, jsonb_build_object('kind', v.kind, 'audience', v.audience, 'recipients', v_count), p_ip);
  return v.id;
end $$;

/* Hands each notice to one server, once: a lost push is better than two. */
create or replace function public.claim_pushes(p_limit integer) returns table (id uuid, user_id uuid, type text, code text, data jsonb, title text, body text, link text, locale text, tokens text[])
language sql security definer set search_path = '' as $$
  with taken as (
    update public.notifications n set pushed_at = now() where n.id in (
      select x.id from public.notifications x where x.pushed_at is null and x.type <> 'reminder' and x.created_at > now() - interval '1 hour'
      order by x.created_at limit p_limit for update skip locked) returning n.*)
  select n.id, n.user_id, n.type, n.code, n.data, n.title, n.body, n.link, p.locale,
    case when p.notifications_enabled and n.read_at is null then array(select t.token from public.push_tokens t where t.user_id = n.user_id) else '{}' end
  from taken n join public.profiles p on p.id = n.user_id
$$;

alter table public.campaigns enable row level security;
revoke all on public.campaigns from anon, authenticated, service_role;
grant select on public.campaigns to service_role;
do $$
declare f text;
begin
  foreach f in array array['notice_expiry()', 'claim_pushes(integer)', 'admin_campaign_reach(uuid, jsonb, uuid[])', 'admin_send_campaign(uuid, jsonb, uuid[], text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['keep_consent()', 'notify(uuid, text, text, jsonb, text)', 'notice_media()', 'notice_support()', 'notice_credits()', 'notice_plan()', 'notice_security()',
    'campaign_people(public.campaigns, uuid[])'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
