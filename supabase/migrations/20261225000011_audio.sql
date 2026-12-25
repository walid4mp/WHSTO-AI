-- Voices. They wait for approval like every new model.
insert into public.ai_model_catalog (provider_id, model, capability, tier, vision, priority, enabled, billing, display_name, free_quota, notes) values
  ('gemini', 'gemini-3.8-flash-tts', 'tts', 'smart', false, 20, false, 'free', 'Gemini 3.8 Flash TTS', 'Shown in Google AI Studio',
    'Speaks Arabic, French and English. Free only while billing is off on the Google account, and Google may use what is sent.')
on conflict do nothing;
