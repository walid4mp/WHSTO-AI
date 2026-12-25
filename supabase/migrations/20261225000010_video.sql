-- A still from the marked video, shown before it plays.
alter table public.media add column poster_path text unique;

insert into public.ai_model_catalog (provider_id, model, capability, tier, vision, priority, enabled, billing, display_name, notes) values
  ('gemini', 'gemini-omni-1.2-flash', 'video', 'smart', true, 10, false, 'paid', 'Gemini Omni 1.2 Flash',
    'Needs billing on the Google account; there is no free plan for video. Fill in the output price per million tokens from Google''s page before switching it on.')
on conflict do nothing;
