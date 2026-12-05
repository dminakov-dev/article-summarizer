-- Applied to the Supabase project through the Supabase MCP (apply_migration).
-- Kept here as a record of the schema.
create table public.summaries (
  id bigint generated always as identity primary key,
  url text not null,
  summary text not null,
  created_at timestamptz not null default now()
);
alter table public.summaries enable row level security;
-- No public policies: only the server, using the secret key, can read or write.
