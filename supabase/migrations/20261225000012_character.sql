-- What a person chose for the character: clothes, voice and whether its family is shown. Not a memory, and never read by the AI.
-- The API reads it through a schema, so anything unknown that a client writes here falls back to the usual.
alter table public.profiles add column character jsonb not null default '{}'
  check (jsonb_typeof(character) = 'object' and pg_column_size(character) < 1000);
grant update (character) on public.profiles to authenticated;
