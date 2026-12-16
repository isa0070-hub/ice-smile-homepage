-- Only the verified server-side Telegram consumer may call this service-role RPC.
-- Does not install/set/change an existing Telegram webhook or Telegram bot.
begin;

create or replace function public.assistant_chat_owner_telegram_lookup(p_inquiry_id bigint)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $fn$
  select coalesce((
    select jsonb_build_object('ok', true, 'reviewId', r.id)
    from private.assistant_chat_owner_reviews r
    join public.online_inquiries i on i.id = r.inquiry_id
    join private.assistant_chat_sessions s on s.id = r.session_id
    where r.inquiry_id = p_inquiry_id
      and r.status = 'pending'
      and s.status = 'open'
      and s.expires_at > clock_timestamp()
      and i.telegram_consent is true
      and i.telegram_consent_at is not null
    limit 1
  ), '{"ok":false,"code":"not_found"}'::jsonb);
$fn$;

revoke all on function public.assistant_chat_owner_telegram_lookup(bigint)
  from public, anon, authenticated;
grant execute on function public.assistant_chat_owner_telegram_lookup(bigint)
  to service_role;

comment on function public.assistant_chat_owner_telegram_lookup(bigint) is
  'Service-role-only lookup of a consented, linked, pending AI Desk owner review from an existing Telegram intake receipt. Caller must independently authenticate Telegram webhook secret, room and sender.';

commit;
