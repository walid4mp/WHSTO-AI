-- Providers with a free plan. Cost is recorded as zero: move these rows to real prices if
-- billing is turned on for the account behind the key.
insert into public.ai_providers (id, display_name) values
  ('gemini', 'Google Gemini'),
  ('groq', 'Groq'),
  ('openrouter', 'OpenRouter free models')
on conflict (id) do nothing;

insert into public.ai_model_catalog
  (provider_id, model, capability, tier, vision, priority, input_usd_per_mtok, output_usd_per_mtok, cached_usd_per_mtok, unit_usd) values
  ('gemini',     'gemini-3.8-flash',       'text', 'smart', true,  30, 0, 0, 0, 0),
  ('gemini',     'gemini-3.5-flash-lite',  'text', 'fast',  true,  30, 0, 0, 0, 0),
  ('groq',       'openai/gpt-oss-120b',    'text', 'smart', false, 40, 0, 0, 0, 0),
  ('groq',       'whisper-large-v3-turbo', 'stt',  'smart', false, 20, 0, 0, 0, 0),
  ('openrouter', 'openrouter/free',        'text', 'smart', true,  50, 0, 0, 0, 0)
on conflict do nothing;
