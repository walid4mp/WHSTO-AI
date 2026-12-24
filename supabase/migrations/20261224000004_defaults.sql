-- Server-side configuration. Change these rows to re-route models or adjust limits;
-- the API picks changes up within a minute, with no redeploy.

insert into public.ai_providers (id, display_name) values
  ('anthropic', 'Anthropic Claude'),
  ('openai', 'OpenAI (or any OpenAI-compatible endpoint)'),
  ('tavily', 'Tavily Search')
on conflict (id) do nothing;

-- Prices are used for cost monitoring. Check them against each provider's price list before launch.
insert into public.ai_model_catalog
  (provider_id, model, capability, tier, vision, priority, input_usd_per_mtok, output_usd_per_mtok, cached_usd_per_mtok, unit_usd) values
  ('anthropic', 'claude-opus-5-6',        'text',       'smart', true,  10, 4.00, 20.00, 0.20, 0),
  ('anthropic', 'claude-haiku-5-5',       'text',       'fast',  true,  10, 0.10,  0.50, 0.01, 0),
  ('openai',    'gpt-5.4',                'text',       'smart', true,  20, 2.50, 15.00, 0.25, 0),
  ('openai',    'gpt-5.4-mini',           'text',       'fast',  true,  20, 0.75,  4.50, 0.08, 0),
  ('openai',    'gpt-4o-mini-transcribe', 'stt',        'smart', false, 10, 0, 0, 0, 0.003),
  ('openai',    'gpt-4o-mini-tts',        'tts',        'smart', false, 10, 0, 0, 0, 0.015),
  ('openai',    'text-embedding-3-small', 'embeddings', 'smart', false, 10, 0.02, 0, 0, 0),
  ('tavily',    'basic',                  'search',     'smart', false, 10, 0, 0, 0, 0.008),
  ('anthropic', 'claude-haiku-5-5',       'search',     'smart', false, 20, 0.10,  0.50, 0.01, 0.010)
on conflict do nothing;

insert into public.usage_limits (kind, daily, monthly) values
  ('message', 60, 1000),
  ('image', 15, 200),
  ('file', 10, 120),
  ('voice', 40, 600),
  ('search', 15, 200)
on conflict (kind) do nothing;

-- When the day's model spend reaches this, AI requests stop until midnight UTC.
insert into public.app_settings (key, value) values ('daily_budget_usd', '10')
on conflict (key) do nothing;
