-- ───────────── Usage limits ─────────────
-- Atomic check-and-increment, safe across API instances.
create or replace function public.consume_usage(p_user uuid, p_kind text, p_amount integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_daily integer; v_monthly integer; v_used_day integer; v_used_month integer;
begin
  if p_amount < 1 then raise exception 'invalid amount'; end if;
  select coalesce(u.daily, l.daily), coalesce(u.monthly, l.monthly) into v_daily, v_monthly
    from public.usage_limits l
    left join public.user_usage_limits u on u.kind = l.kind and u.user_id = p_user
    where l.kind = p_kind;
  if not found then raise exception 'unknown usage kind %', p_kind; end if;

  -- Always day then month, so concurrent calls lock in the same order.
  insert into public.usage_counters as c (user_id, kind, period, period_start)
    values (p_user, p_kind, 'day', v_day)
    on conflict (user_id, kind, period, period_start) do update set used = c.used returning used into v_used_day;
  insert into public.usage_counters as c (user_id, kind, period, period_start)
    values (p_user, p_kind, 'month', v_month)
    on conflict (user_id, kind, period, period_start) do update set used = c.used returning used into v_used_month;

  if v_used_day + p_amount > v_daily then
    return jsonb_build_object('allowed', false, 'period', 'day', 'limit', v_daily);
  end if;
  if v_used_month + p_amount > v_monthly then
    return jsonb_build_object('allowed', false, 'period', 'month', 'limit', v_monthly);
  end if;

  update public.usage_counters set used = used + p_amount
    where user_id = p_user and kind = p_kind
      and ((period = 'day' and period_start = v_day) or (period = 'month' and period_start = v_month));
  return jsonb_build_object('allowed', true);
end $$;

-- Gives back quota when a request fails before producing anything.
create or replace function public.release_usage(p_user uuid, p_kind text, p_amount integer default 1)
returns void language sql security definer set search_path = '' as $$
  update public.usage_counters set used = greatest(0, used - p_amount)
  where user_id = p_user and kind = p_kind
    and ((period = 'day' and period_start = (now() at time zone 'utc')::date)
      or (period = 'month' and period_start = date_trunc('month', now() at time zone 'utc')::date));
$$;

create or replace function public.ai_spend_today() returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(cost_usd), 0) from public.usage_records
  where created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
$$;

-- ───────────── Actions ─────────────
-- Decides and executes in one transaction. An approval counts only for the exact
-- payload the user saw: any edit changes the hash and voids it.
create or replace function public.decide_action(p_user uuid, p_proposal uuid, p_hash text, p_decision text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.action_proposals; v_id uuid; v_result jsonb;
begin
  if p_decision not in ('approved', 'rejected') then raise exception 'invalid decision'; end if;
  select * into a from public.action_proposals where id = p_proposal and user_id = p_user for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if a.status <> 'pending' then return jsonb_build_object('error', 'action_already_decided'); end if;
  if a.expires_at < now() then return jsonb_build_object('error', 'action_expired'); end if;
  if a.payload_hash is distinct from p_hash then return jsonb_build_object('error', 'action_changed'); end if;

  insert into public.action_approvals (proposal_id, user_id, decision, payload_hash)
    values (a.id, p_user, p_decision, a.payload_hash);
  insert into public.action_logs (proposal_id, user_id, event, payload_hash, detail)
    values (a.id, p_user, p_decision, a.payload_hash, a.payload);

  if p_decision = 'rejected' then
    update public.action_proposals set status = 'rejected' where id = a.id;
    return jsonb_build_object('status', 'rejected');
  end if;

  begin
    case a.type
      when 'create_task' then
        insert into public.tasks (user_id, title, notes, due_at, priority, source)
        values (p_user, a.payload ->> 'title', coalesce(a.payload ->> 'notes', ''),
          (a.payload ->> 'due_at')::timestamptz, coalesce(a.payload ->> 'priority', 'medium'), 'action')
        returning id into v_id;
      when 'create_reminder' then
        insert into public.reminders (user_id, title, anchor_at, remind_at, timezone, recurrence, source)
        values (p_user, a.payload ->> 'title', (a.payload ->> 'remind_at')::timestamptz,
          (a.payload ->> 'remind_at')::timestamptz, a.payload ->> 'timezone',
          coalesce(a.payload ->> 'recurrence', 'none'), 'action')
        returning id into v_id;
      when 'save_memory' then
        insert into public.memories (user_id, content, source)
        values (p_user, a.payload ->> 'content', 'action') returning id into v_id;
      when 'draft_message' then
        insert into public.documents (user_id, tool, title, content, source)
        values (p_user, 'draft', left(coalesce(a.payload ->> 'subject', a.payload ->> 'recipient', ''), 200),
          a.payload ->> 'body', 'action')
        returning id into v_id;
    end case;
    v_result := jsonb_build_object('id', v_id);
    update public.action_proposals set status = 'executed', result = v_result where id = a.id;
    insert into public.action_logs (proposal_id, user_id, event, payload_hash, detail)
      values (a.id, p_user, 'executed', a.payload_hash, v_result);
    return jsonb_build_object('status', 'executed', 'result', v_result);
  exception when others then
    update public.action_proposals set status = 'failed' where id = a.id;
    insert into public.action_logs (proposal_id, user_id, event, payload_hash, detail)
      values (a.id, p_user, 'failed', a.payload_hash, jsonb_build_object('sqlstate', sqlstate));
    return jsonb_build_object('status', 'failed');
  end;
end $$;

-- ───────────── Reminder worker ─────────────
-- A claim expires after two minutes, so a crashed worker's reminders are retried.
create or replace function public.claim_due_reminders(p_limit integer default 100)
returns setof public.reminders language sql security definer set search_path = '' as $$
  update public.reminders r set claimed_at = now()
  where r.id in (
    select id from public.reminders
    where status = 'active' and remind_at <= now()
      and (claimed_at is null or claimed_at < now() - interval '2 minutes')
    order by remind_at limit p_limit for update skip locked)
  returning r.*;
$$;

-- ───────────── Search (runs as the caller, so RLS applies) ─────────────
create or replace function public.search_conversations(p_query text)
returns table (id uuid, title text, snippet text, updated_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select '%' || replace(replace(replace(p_query, '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
  )
  select c.id, c.title,
    (select substr(m.content, greatest(1, position(lower(p_query) in lower(m.content)) - 40), 140)
      from public.messages m, q
      where m.conversation_id = c.id and m.content ilike q.pat
      order by m.created_at desc limit 1),
    c.updated_at
  from public.conversations c, q
  where c.title ilike q.pat
    or exists (select 1 from public.messages m where m.conversation_id = c.id and m.content ilike q.pat)
  order by c.updated_at desc limit 30;
$$;

-- ───────────── Sessions ─────────────
create or replace function public.list_my_sessions()
returns table (id uuid, created_at timestamptz, last_active_at timestamptz, user_agent text, ip text, is_current boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, coalesce(s.refreshed_at at time zone 'utc', s.updated_at, s.created_at),
    s.user_agent, host(s.ip), s.id::text = (auth.jwt() ->> 'session_id')
  from auth.sessions s
  where s.user_id = (select auth.uid()) and (s.not_after is null or s.not_after > now())
  order by 3 desc;
$$;

create or replace function public.revoke_my_session(p_session uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions where id = p_session and user_id = (select auth.uid());
  return found;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.consume_usage(uuid, text, integer), public.release_usage(uuid, text, integer),
  public.ai_spend_today(), public.decide_action(uuid, uuid, text, text), public.claim_due_reminders(integer)
  to service_role;
grant execute on function public.search_conversations(text), public.list_my_sessions(),
  public.revoke_my_session(uuid) to authenticated;
