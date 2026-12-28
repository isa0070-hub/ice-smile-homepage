-- Isolated, empty on deployment. The signed admin route is the only publisher.
-- Draft edits never modify the last approved public snapshot.
create table public.assistant_reference_rates (
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 1 check (revision > 0),
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  draft_key text not null unique,
  live jsonb,
  live_key text unique,
  updated_at timestamptz not null default now(),
  constraint assistant_rate_public_pair check (
    (live is null and live_key is null) or
    (live is not null and live_key is not null and jsonb_typeof(live) = 'object')
  )
);
alter table public.assistant_reference_rates enable row level security;
revoke all on public.assistant_reference_rates from public, anon, authenticated, service_role;
grant select, insert, update on public.assistant_reference_rates to service_role;
