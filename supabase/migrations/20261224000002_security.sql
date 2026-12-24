-- WHSTO AI: access control. Default deny, then grant exactly what each role needs.
-- Clients hold a publishable key, so assume every user can call PostgREST directly.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
-- The audit trail is append-only, even for the server.
revoke update, delete, truncate on public.action_logs from service_role;
revoke update, delete, truncate on public.action_approvals from service_role;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Users manage these rows themselves.
grant select, insert, update, delete on
  public.conversations, public.memories, public.tasks, public.reminders, public.documents
  to authenticated;

do $$
declare t text;
begin
  foreach t in array array['conversations', 'memories', 'tasks', 'reminders', 'documents'] loop
    execute format('create policy own_rows on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Users may read these; only the server writes them, because they carry validated
-- uploads, model output, approvals, or quota state.
grant select on
  public.messages, public.attachments, public.message_attachments, public.action_proposals, public.action_approvals,
  public.action_logs, public.usage_records, public.user_usage_limits, public.usage_counters,
  public.notifications
  to authenticated;

do $$
declare t text;
begin
  foreach t in array array['messages', 'attachments', 'message_attachments', 'action_proposals', 'action_approvals', 'action_logs',
    'usage_records', 'user_usage_limits', 'usage_counters', 'notifications'] loop
    execute format('create policy read_own on public.%I for select to authenticated
      using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

grant select on public.usage_limits to authenticated;
create policy read_all on public.usage_limits for select to authenticated using (true);

grant select on public.profiles to authenticated;
grant update (display_name, locale, theme, timezone, memory_enabled, notifications_enabled)
  on public.profiles to authenticated;
create policy read_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant update (read_at) on public.notifications to authenticated;
create policy mark_read on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ai_providers, ai_model_catalog, app_settings, push_tokens: no client access at all.

-- ───────────── Storage ─────────────
insert into storage.buckets (id, name, public, file_size_limit) values
  ('attachments', 'attachments', false, 20971520),
  ('avatars', 'avatars', false, 5242880)
on conflict (id) do nothing;

-- Read own folder only. No insert/update/delete policy: uploads go through the API,
-- which checks type, size and quota first.
create policy whsto_read_own_files on storage.objects for select to authenticated
  using (bucket_id in ('attachments', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text);
