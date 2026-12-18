-- Read-only shop-admin monitoring plus date-only lifetime counters.
-- Apply after 20261215120000_assistant_chat.sql. This file has not been applied
-- to a remote database by its author. It does not change public chat access,
-- the seven-day expiry, worker permissions, or the original cleanup process.
--
-- Counts mean accepted questions and saved replies, not unique people,
-- customer views, successful repairs, or model/API usage. Empty rooms do not
-- count. No transcript, room ID, token/hash, IP, or reference is kept in the
-- permanent aggregates. Existing, still-present messages are backfilled once;
-- history already deleted before this migration cannot be reconstructed.

begin;

create table if not exists private.assistant_chat_daily_totals (
  day date primary key,
  conversations bigint not null default 0 check (conversations >= 0),
  questions bigint not null default 0 check (questions >= 0),
  replies bigint not null default 0 check (replies >= 0),
  check (conversations <= questions)
);

create table if not exists private.assistant_chat_tracking (
  singleton boolean primary key default true check (singleton),
  started_at timestamptz not null,
  backfilled_from timestamptz
);

alter table private.assistant_chat_daily_totals enable row level security;
alter table private.assistant_chat_tracking enable row level security;
revoke all privileges on table
  private.assistant_chat_daily_totals,
  private.assistant_chat_tracking
  from public, anon, authenticated;
grant select, insert, update, delete on table
  private.assistant_chat_daily_totals,
  private.assistant_chat_tracking
  to service_role;

-- Writers already lock their room before inserting a message. Holding the
-- message table lock through backfill and trigger installation prevents a gap
-- or double count when an existing installation applies this migration live.
lock table private.assistant_chat_messages in share row exclusive mode;

do $backfill$
declare
  v_started_at timestamptz := clock_timestamp();
begin
  if not exists (select 1 from private.assistant_chat_tracking where singleton) then
    insert into private.assistant_chat_tracking(singleton, started_at, backfilled_from)
      select true, v_started_at, min(created_at)
      from private.assistant_chat_messages where role = 'user';

    with first_questions as (
      select distinct on (session_id) created_at
      from private.assistant_chat_messages where role = 'user'
      order by session_id, ordinal
    ), events as (
      select (created_at at time zone 'Asia/Seoul')::date as day,
        1::bigint as conversations, 0::bigint as questions, 0::bigint as replies
      from first_questions
      union all
      select (created_at at time zone 'Asia/Seoul')::date,
        0::bigint, case when role = 'user' then 1::bigint else 0::bigint end,
        case when role = 'assistant' then 1::bigint else 0::bigint end
      from private.assistant_chat_messages
    )
    insert into private.assistant_chat_daily_totals(day, conversations, questions, replies)
      select day, sum(conversations), sum(questions), sum(replies)
      from events group by day;
  end if;
end;
$backfill$;

create or replace function private.assistant_chat_count_message()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_first integer := 0;
begin
  -- Reuses the original room -> message -> aggregate lock order. The parent
  -- transaction rolls these counters back if saving the question/job fails.
  perform 1 from private.assistant_chat_sessions
    where id = new.session_id for update;
  if new.role = 'user' and not exists (
    select 1 from private.assistant_chat_messages
    where session_id = new.session_id and role = 'user' and id <> new.id
  ) then
    v_first := 1;
  end if;
  insert into private.assistant_chat_daily_totals(day, conversations, questions, replies)
    values (
      (new.created_at at time zone 'Asia/Seoul')::date,
      v_first,
      case when new.role = 'user' then 1 else 0 end,
      case when new.role = 'assistant' then 1 else 0 end
    )
    on conflict (day) do update set
      conversations = private.assistant_chat_daily_totals.conversations + excluded.conversations,
      questions = private.assistant_chat_daily_totals.questions + excluded.questions,
      replies = private.assistant_chat_daily_totals.replies + excluded.replies;
  return new;
end;
$function$;

-- This migration creates the counting trigger once. An unexpected existing
-- trigger must fail the transaction rather than be silently replaced.
create trigger assistant_chat_count_message
  after insert on private.assistant_chat_messages
  for each row execute function private.assistant_chat_count_message();

-- Admin reads do not perform maintenance. Display a stale job as failed even
-- while its stored state awaits a worker/customer reconciliation operation.
create or replace function private.assistant_chat_admin_message_state(
  p_state text, p_job_state text, p_created_at timestamptz,
  p_lease_expires_at timestamptz, p_now timestamptz
)
returns text
language sql
immutable
security invoker
set search_path = ''
as $function$
  select case when p_state in ('queued', 'processing') and (
    p_job_state = 'failed'
    or (p_job_state = 'queued' and p_created_at <= p_now - interval '15 minutes')
    or (p_job_state = 'processing' and p_lease_expires_at <= p_now)
  ) then 'failed' else p_state end;
$function$;

create or replace function private.assistant_chat_admin_session_view(
  p_session private.assistant_chat_sessions, p_now timestamptz
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select jsonb_build_object(
    'id', (p_session).id,
    'createdAt', (p_session).created_at,
    'startedAt', first_question.created_at,
    'expiresAt', (p_session).expires_at,
    'closedAt', (p_session).closed_at,
    'status', (p_session).status,
    'context', (p_session).context,
    'questionCount', totals.questions,
    'replyCount', totals.replies,
    'lastActivityAt', totals.last_activity_at,
    'lastQuestionState', latest_question.state,
    'firstQuestion', left(first_question.content, 160)
  )
  from (
    select count(*) filter (where role = 'user') as questions,
      count(*) filter (where role = 'assistant') as replies,
      max(created_at) as last_activity_at
    from private.assistant_chat_messages where session_id = (p_session).id
  ) totals
  cross join lateral (
    select content, created_at from private.assistant_chat_messages
    where session_id = (p_session).id and role = 'user'
    order by ordinal limit 1
  ) first_question
  cross join lateral (
    select private.assistant_chat_admin_message_state(
      m.state, j.state, j.created_at, j.lease_expires_at, p_now
    ) as state
    from private.assistant_chat_messages m
    left join private.assistant_chat_jobs j
      on j.session_id = m.session_id and j.message_id = m.id
    where m.session_id = (p_session).id and m.role = 'user'
    order by m.ordinal desc limit 1
  ) latest_question
  where (p_session).expires_at > p_now;
$function$;

create or replace function public.assistant_chat_admin(
  p_action text, p_payload jsonb
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_today date := (v_now at time zone 'Asia/Seoul')::date;
  v_month date := date_trunc('month', v_today::timestamp)::date;
  v_offset integer := 0;
  v_id uuid;
  v_session private.assistant_chat_sessions%rowtype;
  v_tracking private.assistant_chat_tracking%rowtype;
  v_summary jsonb;
  v_daily jsonb;
  v_sessions jsonb;
  v_messages jsonb;
  v_retained bigint;
  v_has_more boolean;
begin
  if p_action is null or p_action not in ('overview', 'read')
    or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text) > 1024 then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;

  if p_action = 'read' then
    if (p_payload - array['id']) <> '{}'::jsonb
      or jsonb_typeof(p_payload->'id') is distinct from 'string'
      or (p_payload->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'code', 'invalid_request');
    end if;
    v_id := (p_payload->>'id')::uuid;
    select * into v_session from private.assistant_chat_sessions s
      where s.id = v_id and s.expires_at > v_now
        and exists (select 1 from private.assistant_chat_messages m
          where m.session_id = s.id and m.role = 'user');
    if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'role', m.role, 'content', m.content,
      'state', private.assistant_chat_admin_message_state(
        m.state, j.state, j.created_at, j.lease_expires_at, v_now
      ),
      'createdAt', m.created_at, 'replyTo', m.reply_to
    ) order by m.ordinal), '[]'::jsonb)
      into v_messages from private.assistant_chat_messages m
      left join private.assistant_chat_jobs j
        on j.session_id = m.session_id and j.message_id = m.id
      where m.session_id = v_id;
    return jsonb_build_object('ok', true,
      'session', private.assistant_chat_admin_session_view(v_session, v_now),
      'messages', v_messages);
  end if;

  if (p_payload - array['offset']) <> '{}'::jsonb
    or (p_payload ? 'offset' and (
      jsonb_typeof(p_payload->'offset') is distinct from 'number'
      or (p_payload->>'offset') !~ '^(0|[1-9][0-9]{0,4})$'
    )) then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;
  if p_payload ? 'offset' then v_offset := (p_payload->>'offset')::integer; end if;
  if v_offset > 10000 then return jsonb_build_object('ok', false, 'code', 'invalid_request'); end if;

  select * into v_tracking from private.assistant_chat_tracking where singleton;
  if not found then return jsonb_build_object('ok', false, 'code', 'backend_unavailable'); end if;
  select jsonb_build_object(
    'today', jsonb_build_object(
      'conversations', coalesce(sum(conversations) filter (where day = v_today), 0),
      'questions', coalesce(sum(questions) filter (where day = v_today), 0),
      'replies', coalesce(sum(replies) filter (where day = v_today), 0)
    ),
    'month', jsonb_build_object(
      'conversations', coalesce(sum(conversations) filter (where day >= v_month and day <= v_today), 0),
      'questions', coalesce(sum(questions) filter (where day >= v_month and day <= v_today), 0),
      'replies', coalesce(sum(replies) filter (where day >= v_month and day <= v_today), 0)
    ),
    'allTime', jsonb_build_object(
      'conversations', coalesce(sum(conversations) filter (where day <= v_today), 0),
      'questions', coalesce(sum(questions) filter (where day <= v_today), 0),
      'replies', coalesce(sum(replies) filter (where day <= v_today), 0)
    )
  ) into v_summary from private.assistant_chat_daily_totals;

  select jsonb_agg(jsonb_build_object(
    'date', days.day::text,
    'conversations', coalesce(t.conversations, 0),
    'questions', coalesce(t.questions, 0),
    'replies', coalesce(t.replies, 0)
  ) order by days.day) into v_daily
  from (select v_today - 6 + n as day from generate_series(0, 6) n) days
  left join private.assistant_chat_daily_totals t on t.day = days.day;

  select count(*) into v_retained from private.assistant_chat_sessions s
    where s.expires_at > v_now and exists (
      select 1 from private.assistant_chat_messages m
      where m.session_id = s.id and m.role = 'user'
    );
  with candidates as (
    select s.id, (select max(m.created_at) from private.assistant_chat_messages m
      where m.session_id = s.id) as last_activity_at
    from private.assistant_chat_sessions s
    where s.expires_at > v_now and exists (
      select 1 from private.assistant_chat_messages m
      where m.session_id = s.id and m.role = 'user'
    )
    order by last_activity_at desc, s.id
    offset v_offset limit 26
  ), numbered as (
    select c.*, row_number() over (order by c.last_activity_at desc, c.id) as row_number
    from candidates c
  )
  select coalesce(jsonb_agg(private.assistant_chat_admin_session_view(s, v_now)
      order by n.last_activity_at desc, n.id) filter (where n.row_number <= 25), '[]'::jsonb),
    count(*) > 25
    into v_sessions, v_has_more
    from numbered n join private.assistant_chat_sessions s on s.id = n.id;

  return jsonb_build_object(
    'ok', true, 'asOf', v_now, 'timezone', 'Asia/Seoul',
    'trackingStartedAt', v_tracking.started_at,
    'historyCompleteFrom', v_tracking.started_at,
    'backfilledFrom', v_tracking.backfilled_from,
    'summary', v_summary, 'daily', v_daily,
    'retainedSessions', v_retained, 'sessions', v_sessions,
    'page', jsonb_build_object('offset', v_offset, 'limit', 25, 'hasMore', v_has_more)
  );
end;
$function$;

revoke all privileges on function private.assistant_chat_count_message()
  from public, anon, authenticated;
revoke all privileges on function private.assistant_chat_admin_message_state(text, text, timestamptz, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all privileges on function private.assistant_chat_admin_session_view(private.assistant_chat_sessions, timestamptz)
  from public, anon, authenticated;
revoke all privileges on function public.assistant_chat_admin(text, jsonb)
  from public, anon, authenticated;
grant execute on function private.assistant_chat_count_message() to service_role;
grant execute on function private.assistant_chat_admin_message_state(text, text, timestamptz, timestamptz, timestamptz)
  to service_role;
grant execute on function private.assistant_chat_admin_session_view(private.assistant_chat_sessions, timestamptz)
  to service_role;
grant execute on function public.assistant_chat_admin(text, jsonb) to service_role;

comment on table private.assistant_chat_daily_totals is
  'Permanent Asia/Seoul day-only counts: first accepted question per room, accepted questions, saved replies. No room identifiers, content, credentials or visitor identity. Raw cleanup does not subtract counts.';
comment on table private.assistant_chat_tracking is
  'One-time migration coverage receipt. Complete counting begins at started_at; backfilled_from covers only messages still present, not previously deleted history.';
comment on function public.assistant_chat_admin(text, jsonb) is
  'Service-role-only read-only admin overview/transcripts. The website must separately authenticate its administrator. Raw details and listings honor the original seven-day hard expiry even before cleanup.';

commit;
