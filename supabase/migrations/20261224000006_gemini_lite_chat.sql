-- The free Gemini Flash is often over capacity. Its lighter sibling answers chats when it is.
insert into public.ai_model_catalog
  (provider_id, model, capability, tier, vision, priority, input_usd_per_mtok, output_usd_per_mtok, cached_usd_per_mtok, unit_usd) values
  ('gemini', 'gemini-3.5-flash-lite', 'text', 'smart', true, 35, 0, 0, 0, 0)
on conflict do nothing;
