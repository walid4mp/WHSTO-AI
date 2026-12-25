-- A person's own GitHub account, connected so the assistant can read the repositories they choose.
-- The tokens are encrypted by the API; nobody but the API reads this table, not even its owner.
create table public.github_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  login text not null check (length(login) between 1 and 100),
  token text not null,
  refresh_token text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.github_connections enable row level security;
revoke all on public.github_connections from anon, authenticated;
grant all on public.github_connections to service_role;

-- A comment on a pull request is posted by the API after the approval is recorded here.
alter table public.action_proposals drop constraint action_proposals_type_check;
alter table public.action_proposals add constraint action_proposals_type_check
  check (type in ('create_task', 'create_reminder', 'save_memory', 'draft_message', 'github_comment'));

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

  if a.type = 'github_comment' then
    -- Counted as failed until the API confirms it, so whatever goes wrong it is never posted twice.
    update public.action_proposals set status = 'failed' where id = a.id;
    return jsonb_build_object('status', 'approved', 'type', a.type, 'payload', a.payload);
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
