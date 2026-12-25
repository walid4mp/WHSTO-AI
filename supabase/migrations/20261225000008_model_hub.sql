-- The model catalogue becomes a hub: what each model is, what it costs, and who approved it.

alter table public.ai_providers
  add column billing text not null default 'paid' check (billing in ('free', 'paid')),
  add column terms_url text;
update public.ai_providers set billing = 'free' where id in ('gemini', 'groq', 'openrouter', 'tavily');
update public.ai_providers set terms_url = v.url from (values
  ('anthropic', 'https://www.anthropic.com/legal/commercial-terms'), ('openai', 'https://openai.com/policies/'),
  ('gemini', 'https://ai.google.dev/gemini-api/terms'), ('groq', 'https://groq.com/terms-of-use'),
  ('openrouter', 'https://openrouter.ai/terms'), ('tavily', 'https://tavily.com/terms')) v (id, url) where v.id = ai_providers.id;

alter table public.ai_model_catalog
  add column display_name text check (char_length(display_name) <= 120),
  -- 'free' is a promise: a request that starts on a free model never moves to a paid one.
  add column billing text not null default 'paid' check (billing in ('free', 'paid')),
  add column strengths text[] not null default '{}'
    check (strengths <@ array['fast', 'balanced', 'smart', 'research', 'creative', 'coding', 'voice']),
  add column languages text[] not null default '{}',
  add column context_tokens integer check (context_tokens > 0),
  add column max_output_tokens integer check (max_output_tokens > 0),
  -- Unknown stays empty. Only an administrator fills these in, after reading the provider's page.
  add column quality smallint check (quality between 1 and 5),
  add column free_quota text check (char_length(free_quota) <= 200),
  add column licence text check (char_length(licence) <= 200),
  add column commercial_use boolean,
  add column notes text check (char_length(notes) <= 1000),
  add column approved_at timestamptz,
  add column approved_by uuid,
  add column last_seen_at timestamptz;
update public.ai_model_catalog c set approved_at = now(), billing = p.billing from public.ai_providers p where p.id = c.provider_id;
alter table public.ai_model_catalog add constraint enabled_needs_approval check (not enabled or approved_at is not null);
alter table public.ai_model_catalog alter column enabled set default false;

insert into public.app_settings (key, value) values ('paid_models', 'true') on conflict (key) do nothing;

/* Changes chosen fields of a model. Approving, or switching on a paid model, is for super administrators. */
create or replace function public.admin_update_model(p_actor uuid, p_id bigint, p_patch jsonb, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor text := public.require_role(p_actor, 'admin'); v_old public.ai_model_catalog; v_new public.ai_model_catalog;
  v_allowed text[] := array['enabled', 'approved', 'priority', 'tier', 'vision', 'display_name', 'billing', 'strengths', 'languages',
    'context_tokens', 'max_output_tokens', 'quality', 'free_quota', 'licence', 'commercial_use', 'notes',
    'input_usd_per_mtok', 'output_usd_per_mtok', 'cached_usd_per_mtok', 'unit_usd'];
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
      input_usd_per_mtok, output_usd_per_mtok, cached_usd_per_mtok, unit_usd)
    = (v_new.enabled, v_new.approved_at, v_new.approved_by, v_new.priority, v_new.tier, v_new.vision, v_new.display_name, v_new.billing, v_new.strengths, v_new.languages,
      v_new.context_tokens, v_new.max_output_tokens, v_new.quality, v_new.free_quota, v_new.licence, v_new.commercial_use, v_new.notes,
      v_new.input_usd_per_mtok, v_new.output_usd_per_mtok, v_new.cached_usd_per_mtok, v_new.unit_usd)
    where id = p_id;
  perform public.write_audit(p_actor, v_actor, 'model.update', 'model', v_old.provider_id || '/' || v_old.model, p_patch, p_ip);
end $$;

create or replace function public.admin_set_provider(p_actor uuid, p_id text, p_enabled boolean, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'super_admin');
begin
  update public.ai_providers set enabled = p_enabled where id = p_id;
  if not found then raise exception 'no such provider' using errcode = 'P0002'; end if;
  perform public.write_audit(p_actor, v_actor, 'provider.set', 'provider', p_id, jsonb_build_object('enabled', p_enabled), p_ip);
end $$;

/* Adds models a provider lists itself. They wait, switched off, until somebody approves them. Returns how many are new. */
create or replace function public.admin_add_models(p_actor uuid, p_provider text, p_models jsonb, p_ip text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_actor text := public.require_role(p_actor, 'admin'); v_count integer;
begin
  update public.ai_model_catalog c set last_seen_at = now(), context_tokens = coalesce(c.context_tokens, m.context_tokens)
    from jsonb_to_recordset(p_models) m (model text, context_tokens integer) where c.provider_id = p_provider and c.model = m.model;
  insert into public.ai_model_catalog (provider_id, model, capability, tier, vision, priority, enabled, display_name, billing,
      context_tokens, max_output_tokens, input_usd_per_mtok, output_usd_per_mtok, last_seen_at)
    select p_provider, m.model, 'text', 'smart', coalesce(m.vision, false), 100, false, left(m.display_name, 120),
      case when coalesce(m.input_usd, 0) + coalesce(m.output_usd, 0) > 0 then 'paid' else p.billing end,
      m.context_tokens, m.max_output_tokens, coalesce(m.input_usd, 0), coalesce(m.output_usd, 0), now()
    from jsonb_to_recordset(p_models) m (model text, display_name text, vision boolean, context_tokens integer, max_output_tokens integer, input_usd numeric, output_usd numeric)
    join public.ai_providers p on p.id = p_provider
    where not exists (select 1 from public.ai_model_catalog c where c.provider_id = p_provider and c.model = m.model);
  get diagnostics v_count = row_count;
  perform public.write_audit(p_actor, v_actor, 'model.discover', 'provider', p_provider, jsonb_build_object('new', v_count), p_ip);
  return v_count;
end $$;

revoke execute on function public.admin_update_model(uuid, bigint, jsonb, text), public.admin_set_provider(uuid, text, boolean, text),
  public.admin_add_models(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.admin_update_model(uuid, bigint, jsonb, text), public.admin_set_provider(uuid, text, boolean, text),
  public.admin_add_models(uuid, text, jsonb, text) to service_role;
