-- Isolated 7-day model-free AI Desk tickets. No changes to legacy intake, chat,
-- security metadata, Telegram routing, SEO, or the existing owner review schema.
create table if not exists public.assistant_async_followups (
  id uuid primary key default gen_random_uuid(),
  request_hash text not null unique check (request_hash ~ '^[0-9a-f]{64}$'),
  access_hash text not null check (access_hash ~ '^[0-9a-f]{64}$'),
  branch text not null check (branch in ('gangbyeon','seolleung','sindorim')),
  device text not null check (char_length(device) between 1 and 50),
  model text not null check (char_length(model) between 1 and 100),
  question text not null check (char_length(question) between 6 and 1000),
  actor text not null check (actor in ('self','customer_ai')),
  privacy_consent boolean not null check (privacy_consent = true),
  telegram_consent boolean not null check (telegram_consent = true),
  status text not null default 'pending' check (status in ('pending','answered')),
  answer text check (answer is null or char_length(answer) between 1 and 1600),
  answered_at timestamptz,
  notification_state text not null default 'pending' check (notification_state in ('pending','reserved','sent')),
  telegram_message_id bigint unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  constraint assistant_async_answer_consistency check (
    (status='pending' and answer is null and answered_at is null) or
    (status='answered' and answer is not null and answered_at is not null)
  ),
  constraint assistant_async_expiry_bounds check (expires_at>created_at and expires_at<=created_at+interval '7 days 1 minute')
);
alter table public.assistant_async_followups enable row level security;
revoke all on public.assistant_async_followups from public,anon,authenticated;
grant select,insert,update,delete on public.assistant_async_followups to service_role;
create index if not exists assistant_async_pending_idx on public.assistant_async_followups (created_at desc) where status='pending';
create index if not exists assistant_async_expiry_idx on public.assistant_async_followups (expires_at);
-- Expired tickets never become public. A separate maintenance task can purge
-- expired rows; APIs enforce expiry regardless of cleanup delay.
