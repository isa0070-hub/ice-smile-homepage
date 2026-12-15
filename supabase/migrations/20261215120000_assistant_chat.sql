-- Apply before enabling ASSISTANT_CHAT_ENABLED in the application.
-- This migration has NOT been applied to a remote database by its author.
-- All operations run as the server's service_role. Customer/worker capability
-- tokens are hashed before this RPC; raw tokens and model credentials stay out.
-- Hard access expiry is seven days. Physical deletion happens only when a
-- worker successfully runs heartbeat/claim maintenance, in bounded batches.
-- A claimed model job has ONE attempt. Expired leases are failed, never retried
-- automatically. Re-sending an already completed result is idempotent.

begin;

create schema if not exists private;

create table if not exists private.assistant_chat_sessions (
  id uuid primary key,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  context jsonb not null default '{}'::jsonb
    check (jsonb_typeof(context) = 'object'),
  privacy_version text not null check (privacy_version = '2026-12-15'),
  status text not null default 'open' check (status in ('open', 'closed')),
  turn_count integer not null default 0 check (turn_count between 0 and 20),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  closed_at timestamptz
);

create index if not exists assistant_chat_sessions_expiry_idx
  on private.assistant_chat_sessions (expires_at);

create table if not exists private.assistant_chat_messages (
  session_id uuid not null
    references private.assistant_chat_sessions(id) on delete cascade,
  id uuid not null,
  ordinal bigint generated always as identity,
  client_message_id uuid,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  state text not null check (state in ('queued', 'processing', 'completed', 'failed')),
  created_at timestamptz not null default clock_timestamp(),
  reply_to uuid,
  primary key (session_id, id),
  foreign key (session_id, reply_to)
    references private.assistant_chat_messages(session_id, id) on delete cascade,
  check (
    (role = 'user' and client_message_id is not null and client_message_id = id and reply_to is null
      and char_length(content) between 1 and 4000)
    or
    (role = 'assistant' and client_message_id is null and reply_to is not null
      and state = 'completed' and char_length(content) between 1 and 8000)
  )
);

create unique index if not exists assistant_chat_messages_client_id_idx
  on private.assistant_chat_messages (session_id, client_message_id)
  where client_message_id is not null;
create unique index if not exists assistant_chat_messages_reply_idx
  on private.assistant_chat_messages (session_id, reply_to)
  where role = 'assistant';
create index if not exists assistant_chat_messages_order_idx
  on private.assistant_chat_messages (session_id, ordinal);

create table if not exists private.assistant_chat_workers (
  worker_id text primary key check (worker_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  last_seen_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp()
);

create table if not exists private.assistant_chat_jobs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null
    references private.assistant_chat_sessions(id) on delete cascade,
  message_id uuid not null,
  state text not null default 'queued'
    check (state in ('queued', 'processing', 'completed', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 1),
  worker_id text,
  lease_hash text check (lease_hash is null or lease_hash ~ '^[0-9a-f]{64}$'),
  lease_expires_at timestamptz,
  response_hash text check (response_hash is null or response_hash ~ '^[0-9a-f]{64}$'),
  response_message_id uuid,
  failure_code text check (
    failure_code is null or failure_code in (
      'generation_failed', 'invalid_answer', 'timeout', 'adapter_unavailable',
      'session_closed', 'processing_timeout'
    )
  ),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  unique (session_id, message_id),
  foreign key (session_id, message_id)
    references private.assistant_chat_messages(session_id, id) on delete cascade,
  foreign key (session_id, response_message_id)
    references private.assistant_chat_messages(session_id, id),
  check (
    state <> 'processing'
    or (attempts = 1 and worker_id is not null
      and lease_hash is not null and lease_expires_at is not null)
  ),
  check (
    state <> 'completed'
    or (attempts = 1 and response_hash is not null
      and response_message_id is not null and completed_at is not null)
  )
);

create unique index if not exists assistant_chat_jobs_pending_session_idx
  on private.assistant_chat_jobs (session_id)
  where state in ('queued', 'processing');
create unique index if not exists assistant_chat_jobs_processing_worker_idx
  on private.assistant_chat_jobs (worker_id)
  where state = 'processing';
create index if not exists assistant_chat_jobs_queue_idx
  on private.assistant_chat_jobs (created_at, id)
  where state = 'queued';
create index if not exists assistant_chat_jobs_lease_idx
  on private.assistant_chat_jobs (lease_expires_at)
  where state = 'processing';

create table if not exists private.assistant_chat_budgets (
  scope text not null check (
    scope in ('create_global', 'create_ip', 'send_global', 'send_room')
  ),
  key_hash text not null check (char_length(key_hash) between 1 and 80),
  reset_at timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (scope, key_hash)
);

create index if not exists assistant_chat_budgets_expiry_idx
  on private.assistant_chat_budgets (reset_at);

alter table private.assistant_chat_sessions enable row level security;
alter table private.assistant_chat_messages enable row level security;
alter table private.assistant_chat_jobs enable row level security;
alter table private.assistant_chat_workers enable row level security;
alter table private.assistant_chat_budgets enable row level security;

revoke all privileges on table
  private.assistant_chat_sessions,
  private.assistant_chat_messages,
  private.assistant_chat_jobs,
  private.assistant_chat_workers,
  private.assistant_chat_budgets
  from public, anon, authenticated;
revoke all privileges on sequence private.assistant_chat_messages_ordinal_seq
  from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on table
  private.assistant_chat_sessions,
  private.assistant_chat_messages,
  private.assistant_chat_jobs,
  private.assistant_chat_workers,
  private.assistant_chat_budgets
  to service_role;
grant usage, select on sequence private.assistant_chat_messages_ordinal_seq
  to service_role;

create or replace function private.assistant_chat_error(
  p_code text,
  p_retry_after integer default null
)
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'ok', false,
    'code', p_code,
    'message', case p_code
      when 'not_found' then 'This chat is unavailable or has expired.'
      when 'closed' then 'This chat is closed.'
      when 'worker_offline' then 'The reply worker is currently unavailable.'
      when 'rate_limited' then 'Please wait before trying again.'
      when 'limit_reached' then 'This chat has reached its message limit.'
      when 'pending_message' then 'Please wait for the current question to finish.'
      when 'conflict' then 'This identifier was already used with different content.'
      when 'lease_lost' then 'This job is no longer assigned to this worker.'
      when 'backend_unavailable' then 'The chat service could not be reached. Please try again later.'
      else 'The chat request is invalid.'
    end,
    'retryAfter', p_retry_after
  ));
$function$;

create or replace function private.assistant_chat_session_view(
  p_session private.assistant_chat_sessions
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select jsonb_build_object(
    'id', (p_session).id,
    'status', (p_session).status,
    'expiresAt', (p_session).expires_at,
    'context', (p_session).context
  );
$function$;

-- Match encodeURIComponent for a validated public case slug. This allows the
-- SQL boundary to verify the application-supplied href/url without trusting an
-- arbitrary URL. No SQL is assembled or executed dynamically.
create or replace function private.assistant_chat_reference_path(
  p_kind text,
  p_slug text
)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $function$
declare
  v_bytes bytea;
  v_byte integer;
  v_index integer;
  v_path text := '/repair-cases/';
begin
  if p_kind = 'repair_service' then
    return '/repair-services/' || p_slug;
  end if;
  if p_kind <> 'repair_case' or p_slug is null or p_slug = '' then
    return null;
  end if;
  v_bytes := convert_to(p_slug, 'UTF8');
  for v_index in 0..octet_length(v_bytes) - 1 loop
    v_byte := get_byte(v_bytes, v_index);
    if v_byte between 48 and 57 or v_byte between 65 and 90
      or v_byte between 97 and 122 or v_byte in (33,39,40,41,42,45,46,95,126) then
      v_path := v_path || chr(v_byte);
    else
      v_path := v_path || '%' || upper(lpad(to_hex(v_byte), 2, '0'));
    end if;
  end loop;
  return v_path;
end;
$function$;

-- Reserve both counters together. A rejected secondary limit does not consume
-- global capacity. Callers acquire their session lock before reserving a send.
create or replace function private.assistant_chat_budget(
  p_kind text,
  p_key text,
  p_now timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_global_scope text;
  v_subject_scope text;
  v_global_limit integer;
  v_subject_limit integer := 5;
  v_subject_window interval;
  v_global private.assistant_chat_budgets%rowtype;
  v_subject private.assistant_chat_budgets%rowtype;
  v_global_count integer;
  v_subject_count integer;
  v_global_reset timestamptz;
  v_subject_reset timestamptz;
begin
  if p_kind = 'create' then
    v_global_scope := 'create_global';
    v_subject_scope := 'create_ip';
    v_global_limit := 30;
    v_subject_window := interval '10 minutes';
  elsif p_kind = 'send' then
    v_global_scope := 'send_global';
    v_subject_scope := 'send_room';
    v_global_limit := 120;
    v_subject_window := interval '30 seconds';
  else
    return jsonb_build_object('allowed', false, 'retryAfter', 60);
  end if;

  insert into private.assistant_chat_budgets(scope, key_hash, reset_at, request_count)
  values (v_global_scope, 'global', p_now + interval '1 hour', 0)
  on conflict (scope, key_hash) do nothing;
  select * into v_global from private.assistant_chat_budgets
  where scope = v_global_scope and key_hash = 'global' for update;
  v_global_count := case when v_global.reset_at <= p_now then 0 else v_global.request_count end;
  v_global_reset := case when v_global.reset_at <= p_now
    then p_now + interval '1 hour' else v_global.reset_at end;
  if v_global_count >= v_global_limit then
    return jsonb_build_object('allowed', false, 'retryAfter',
      greatest(1, ceil(extract(epoch from (v_global_reset - p_now)))::integer));
  end if;

  insert into private.assistant_chat_budgets(scope, key_hash, reset_at, request_count)
  values (v_subject_scope, p_key, p_now + v_subject_window, 0)
  on conflict (scope, key_hash) do nothing;
  select * into v_subject from private.assistant_chat_budgets
  where scope = v_subject_scope and key_hash = p_key for update;
  v_subject_count := case when v_subject.reset_at <= p_now then 0 else v_subject.request_count end;
  v_subject_reset := case when v_subject.reset_at <= p_now
    then p_now + v_subject_window else v_subject.reset_at end;
  if v_subject_count >= v_subject_limit then
    return jsonb_build_object('allowed', false, 'retryAfter',
      greatest(1, ceil(extract(epoch from (v_subject_reset - p_now)))::integer));
  end if;

  update private.assistant_chat_budgets
    set request_count = v_global_count + 1, reset_at = v_global_reset
    where scope = v_global_scope and key_hash = 'global';
  update private.assistant_chat_budgets
    set request_count = v_subject_count + 1, reset_at = v_subject_reset
    where scope = v_subject_scope and key_hash = p_key;
  return jsonb_build_object('allowed', true);
end;
$function$;

-- Never acquire a job lock before its session lock. SKIP LOCKED makes bounded
-- maintenance yield to active send/close/complete operations.
create or replace function private.assistant_chat_maintain(p_now timestamptz)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_session_id uuid;
  v_candidate record;
  v_job private.assistant_chat_jobs%rowtype;
begin
  for v_session_id in
    select s.id from private.assistant_chat_sessions s
    where s.expires_at <= p_now
    order by s.expires_at, s.id limit 100 for update skip locked
  loop
    delete from private.assistant_chat_sessions where id = v_session_id;
  end loop;

  for v_candidate in
    select j.id, j.session_id from private.assistant_chat_jobs j
    where j.state in ('queued', 'processing') and (
      (j.state = 'queued' and j.created_at <= p_now - interval '15 minutes')
      or (j.state = 'processing' and j.lease_expires_at <= p_now)
    )
    order by j.created_at, j.id limit 100
  loop
    perform 1 from private.assistant_chat_sessions
      where id = v_candidate.session_id for update skip locked;
    if not found then continue; end if;
    select * into v_job from private.assistant_chat_jobs
      where id = v_candidate.id for update skip locked;
    if not found then continue; end if;
    if v_job.state in ('queued', 'processing') and (
      (v_job.state = 'queued' and v_job.created_at <= p_now - interval '15 minutes')
      or (v_job.state = 'processing' and v_job.lease_expires_at <= p_now)
    ) then
      update private.assistant_chat_jobs set
        state = 'failed', failure_code = 'processing_timeout', updated_at = p_now
        where id = v_job.id;
      update private.assistant_chat_messages set state = 'failed'
        where session_id = v_job.session_id and id = v_job.message_id
          and state in ('queued', 'processing');
    end if;
  end loop;

  -- Keep the two fixed global rows. Removing only unlocked, expired subject
  -- rows cannot invert the reservation lock order (global before subject).
  delete from private.assistant_chat_budgets b
  using (
    select scope, key_hash from private.assistant_chat_budgets
    where scope in ('create_ip', 'send_room') and reset_at <= p_now
    order by reset_at, scope, key_hash limit 1000 for update skip locked
  ) expired
  where b.scope = expired.scope and b.key_hash = expired.key_hash;
end;
$function$;

create or replace function public.assistant_chat_operation(
  p_action text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_uuid_pattern constant text :=
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$';
  v_allowed_keys text[];
  v_id uuid;
  v_message_id uuid;
  v_job_id uuid;
  v_reply_id uuid;
  v_token_hash text;
  v_ip_hash text;
  v_worker_id text;
  v_lease_hash text;
  v_text text;
  v_text_hash text;
  v_code text;
  v_branch text;
  v_context jsonb;
  v_reference jsonb;
  v_kind text;
  v_slug text;
  v_path text;
  v_ready boolean;
  v_has_active boolean;
  v_has_lease boolean;
  v_budget jsonb;
  v_messages jsonb;
  v_history jsonb;
  v_candidate record;
  v_session private.assistant_chat_sessions%rowtype;
  v_message private.assistant_chat_messages%rowtype;
  v_job private.assistant_chat_jobs%rowtype;
begin
  if p_action is null or p_action not in (
    'status', 'create', 'read', 'send', 'close', 'heartbeat', 'claim', 'complete', 'fail'
  ) or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text) > 65536 then
    return private.assistant_chat_error('invalid_request');
  end if;

  v_allowed_keys := case p_action
    when 'status' then array[]::text[]
    when 'create' then array['id','tokenHash','ipHash','context','privacyVersion']
    when 'read' then array['id','tokenHash']
    when 'send' then array['id','tokenHash','messageId','text']
    when 'close' then array['id','tokenHash']
    when 'heartbeat' then array['workerId','activeJobId','leaseHash']
    when 'claim' then array['workerId','leaseHash']
    when 'complete' then array['workerId','jobId','leaseHash','text','textHash']
    when 'fail' then array['workerId','jobId','leaseHash','code']
  end;
  if (p_payload - v_allowed_keys) <> '{}'::jsonb then
    return private.assistant_chat_error('invalid_request');
  end if;

  select exists (
    select 1 from private.assistant_chat_workers
    where last_seen_at > v_now - interval '90 seconds'
  ) into v_ready;

  if p_action = 'status' then
    return jsonb_build_object('ok', true, 'available', v_ready,
      'reason', case when v_ready then 'ready' else 'worker_offline' end);
  end if;

  if p_action in ('create', 'read', 'send', 'close') then
    if jsonb_typeof(p_payload->'id') is distinct from 'string'
      or (p_payload->>'id') !~ v_uuid_pattern
      or jsonb_typeof(p_payload->'tokenHash') is distinct from 'string'
      or (p_payload->>'tokenHash') !~ '^[0-9a-f]{64}$' then
      return private.assistant_chat_error('invalid_request');
    end if;
    v_id := (p_payload->>'id')::uuid;
    v_token_hash := p_payload->>'tokenHash';
  end if;

  if p_action = 'create' then
    if jsonb_typeof(p_payload->'ipHash') is distinct from 'string'
      or (p_payload->>'ipHash') !~ '^[0-9a-f]{64}$'
      or jsonb_typeof(p_payload->'privacyVersion') is distinct from 'string'
      or (p_payload->>'privacyVersion') <> '2026-12-15'
      or jsonb_typeof(p_payload->'context') is distinct from 'object' then
      return private.assistant_chat_error('invalid_request');
    end if;
    v_ip_hash := p_payload->>'ipHash';
    v_context := p_payload->'context';
    if (v_context - array['branch','reference']) <> '{}'::jsonb
      or octet_length(v_context::text) > 16384
      or (v_context ? 'branch' and jsonb_typeof(v_context->'branch') <> 'string') then
      return private.assistant_chat_error('invalid_request');
    end if;
    v_branch := coalesce(v_context->>'branch', '');
    if v_branch not in ('', 'gangbyeon', 'seolleung', 'sindorim') then
      return private.assistant_chat_error('invalid_request');
    end if;
    v_reference := coalesce(v_context->'reference', 'null'::jsonb);
    if v_reference <> 'null'::jsonb then
      if jsonb_typeof(v_reference) is distinct from 'object'
        or (v_reference - array['kind','slug','label','href','url','branchSlug']) <> '{}'::jsonb
        or jsonb_typeof(v_reference->'kind') is distinct from 'string'
        or jsonb_typeof(v_reference->'slug') is distinct from 'string'
        or jsonb_typeof(v_reference->'label') is distinct from 'string'
        or jsonb_typeof(v_reference->'href') is distinct from 'string'
        or jsonb_typeof(v_reference->'url') is distinct from 'string'
        or jsonb_typeof(v_reference->'branchSlug') is distinct from 'string' then
        return private.assistant_chat_error('invalid_request');
      end if;
      v_kind := v_reference->>'kind';
      v_slug := v_reference->>'slug';
      if v_kind not in ('repair_case', 'repair_service')
        or char_length(v_slug) not between 1 and 160
        or v_slug <> btrim(v_slug) or v_slug in ('.','..')
        or v_slug ~ '[[:cntrl:]]'
        or position('/' in v_slug) > 0 or position(chr(92) in v_slug) > 0
        or position('%' in v_slug) > 0 or position('?' in v_slug) > 0
        or position('#' in v_slug) > 0
        or char_length(v_reference->>'label') not between 1 and 140
        or char_length(v_reference->>'href') not between 1 and 2000
        or char_length(v_reference->>'url') not between 1 and 2100
        or (v_reference->>'branchSlug') not in ('', 'gangbyeon', 'seolleung', 'sindorim')
        or (v_kind = 'repair_service' and v_slug not in (
          'iphone', 'ipad', 'macbook', 'lenovo', 'apple', 'surface', 'notebook-tablet'
        )) then
        return private.assistant_chat_error('invalid_request');
      end if;
      v_path := private.assistant_chat_reference_path(v_kind, v_slug);
      if (v_reference->>'href') <> v_path
        or (v_reference->>'url') <> ('https://www.ismileagain.co.kr' || v_path) then
        return private.assistant_chat_error('invalid_request');
      end if;
    end if;
    v_context := jsonb_build_object('branch', v_branch, 'reference', v_reference);

    select * into v_session from private.assistant_chat_sessions
      where id = v_id for update;
    v_now := clock_timestamp();
    if found then
      if v_session.token_hash <> v_token_hash or v_session.expires_at <= v_now then
        return private.assistant_chat_error('not_found');
      end if;
      return jsonb_build_object('ok', true,
        'session', private.assistant_chat_session_view(v_session));
    end if;
    select exists (select 1 from private.assistant_chat_workers
      where last_seen_at > v_now - interval '90 seconds') into v_ready;
    if not v_ready then return private.assistant_chat_error('worker_offline'); end if;
    v_budget := private.assistant_chat_budget('create', v_ip_hash, v_now);
    if not (v_budget->>'allowed')::boolean then
      return private.assistant_chat_error('rate_limited', (v_budget->>'retryAfter')::integer);
    end if;
    insert into private.assistant_chat_sessions (
      id, token_hash, ip_hash, context, privacy_version, created_at, expires_at
    ) values (
      v_id, v_token_hash, v_ip_hash, v_context, '2026-12-15',
      v_now, v_now + interval '7 days'
    ) returning * into v_session;
    return jsonb_build_object('ok', true,
      'session', private.assistant_chat_session_view(v_session));
  end if;

  if p_action in ('read', 'send', 'close') then
    -- Authentication is part of the row predicate. Reads lock only this room
    -- so abandoned queued/processing turns can settle even if no worker runs.
    select * into v_session from private.assistant_chat_sessions
      where id = v_id and token_hash = v_token_hash and expires_at > v_now
      for update;
    if not found then return private.assistant_chat_error('not_found'); end if;
    v_now := clock_timestamp();
    if v_session.token_hash <> v_token_hash or v_session.expires_at <= v_now then
      return private.assistant_chat_error('not_found');
    end if;

    if p_action = 'read' then
      with expired_jobs as (
        update private.assistant_chat_jobs set
          state = 'failed', failure_code = 'processing_timeout', updated_at = v_now
        where session_id = v_id and (
          (state = 'queued' and created_at <= v_now - interval '15 minutes')
          or (state = 'processing' and lease_expires_at <= v_now)
        )
        returning message_id
      )
      update private.assistant_chat_messages m set state = 'failed'
        from expired_jobs j
        where m.session_id = v_id and m.id = j.message_id;
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'clientMessageId', m.client_message_id,
        'role', m.role, 'content', m.content, 'state', m.state,
        'createdAt', m.created_at, 'replyTo', m.reply_to
      ) order by m.ordinal), '[]'::jsonb) into v_messages
      from private.assistant_chat_messages m where m.session_id = v_id;
      select exists (select 1 from private.assistant_chat_workers
        where last_seen_at > v_now - interval '90 seconds') into v_ready;
      return jsonb_build_object('ok', true,
        'session', private.assistant_chat_session_view(v_session),
        'messages', v_messages, 'available', v_ready,
        'reason', case when v_ready then 'ready' else 'worker_offline' end);
    end if;

    if p_action = 'close' then
      if v_session.status <> 'closed' then
        update private.assistant_chat_sessions set status = 'closed', closed_at = v_now
          where id = v_id returning * into v_session;
        update private.assistant_chat_jobs set
          state = 'failed', failure_code = 'session_closed', updated_at = v_now
          where session_id = v_id and state in ('queued','processing');
        update private.assistant_chat_messages set state = 'failed'
          where session_id = v_id and state in ('queued','processing');
      end if;
      return jsonb_build_object('ok', true,
        'session', private.assistant_chat_session_view(v_session));
    end if;

    if jsonb_typeof(p_payload->'messageId') is distinct from 'string'
      or (p_payload->>'messageId') !~ v_uuid_pattern
      or jsonb_typeof(p_payload->'text') is distinct from 'string'
      or char_length(p_payload->>'text') not between 1 and 4000
      or (p_payload->>'text') !~ '[^[:space:]]' then
      return private.assistant_chat_error('invalid_request');
    end if;
    v_message_id := (p_payload->>'messageId')::uuid;
    v_text := p_payload->>'text';
    select * into v_message from private.assistant_chat_messages
      where session_id = v_id and id = v_message_id;
    if found then
      if v_message.role <> 'user' or v_message.content <> v_text then
        return private.assistant_chat_error('conflict');
      end if;
      return jsonb_build_object('ok', true, 'messageId', v_message.id,
        'state', v_message.state, 'deduplicated', true);
    end if;
    -- Recover a lost send acknowledgement before checking closure, worker
    -- availability, limits, or pending messages. Hard expiry was checked above.
    if v_session.status <> 'open' then return private.assistant_chat_error('closed'); end if;
    select exists (select 1 from private.assistant_chat_workers
      where last_seen_at > v_now - interval '90 seconds') into v_ready;
    if not v_ready then return private.assistant_chat_error('worker_offline'); end if;
    if v_session.turn_count >= 20 then return private.assistant_chat_error('limit_reached'); end if;
    if exists (select 1 from private.assistant_chat_jobs
      where session_id = v_id and state in ('queued','processing')) then
      return private.assistant_chat_error('pending_message');
    end if;
    v_budget := private.assistant_chat_budget('send', v_id::text, v_now);
    if not (v_budget->>'allowed')::boolean then
      return private.assistant_chat_error('rate_limited', (v_budget->>'retryAfter')::integer);
    end if;
    insert into private.assistant_chat_messages (
      session_id, id, client_message_id, role, content, state, created_at
    ) values (v_id, v_message_id, v_message_id, 'user', v_text, 'queued', v_now);
    insert into private.assistant_chat_jobs (session_id, message_id, created_at, updated_at)
      values (v_id, v_message_id, v_now, v_now);
    update private.assistant_chat_sessions set turn_count = turn_count + 1 where id = v_id;
    return jsonb_build_object('ok', true, 'messageId', v_message_id,
      'state', 'queued', 'deduplicated', false);
  end if;

  if jsonb_typeof(p_payload->'workerId') is distinct from 'string'
    or (p_payload->>'workerId') !~ '^[A-Za-z0-9_-]{1,80}$' then
    return private.assistant_chat_error('invalid_request');
  end if;
  v_worker_id := p_payload->>'workerId';

  if p_action = 'heartbeat' then
    v_has_active := p_payload ? 'activeJobId' and p_payload->'activeJobId' <> 'null'::jsonb;
    v_has_lease := p_payload ? 'leaseHash' and p_payload->'leaseHash' <> 'null'::jsonb;
    if v_has_active is distinct from v_has_lease then
      return private.assistant_chat_error('invalid_request');
    end if;
    if v_has_active then
      if jsonb_typeof(p_payload->'activeJobId') is distinct from 'string'
        or (p_payload->>'activeJobId') !~ v_uuid_pattern
        or jsonb_typeof(p_payload->'leaseHash') is distinct from 'string'
        or (p_payload->>'leaseHash') !~ '^[0-9a-f]{64}$' then
        return private.assistant_chat_error('invalid_request');
      end if;
      v_job_id := (p_payload->>'activeJobId')::uuid;
      v_lease_hash := p_payload->>'leaseHash';
    end if;
    insert into private.assistant_chat_workers(worker_id, last_seen_at)
      values (v_worker_id, v_now)
      on conflict (worker_id) do update set last_seen_at = excluded.last_seen_at;
    if not v_has_active then
      perform private.assistant_chat_maintain(v_now);
      return jsonb_build_object('ok', true);
    end if;

    select session_id into v_id from private.assistant_chat_jobs where id = v_job_id;
    if not found then return private.assistant_chat_error('lease_lost'); end if;
    select * into v_session from private.assistant_chat_sessions where id = v_id for update;
    if not found then return private.assistant_chat_error('lease_lost'); end if;
    select * into v_job from private.assistant_chat_jobs where id = v_job_id for update;
    v_now := clock_timestamp();
    if not found or v_session.status <> 'open' or v_session.expires_at <= v_now
      or v_job.state <> 'processing' or v_job.worker_id is distinct from v_worker_id
      or v_job.lease_hash is distinct from v_lease_hash or v_job.lease_expires_at <= v_now then
      perform private.assistant_chat_maintain(v_now);
      return private.assistant_chat_error('lease_lost');
    end if;
    update private.assistant_chat_jobs set
      lease_expires_at = v_now + interval '180 seconds', updated_at = v_now
      where id = v_job_id;
    -- Acquire the active session/job before maintenance takes any budget lock.
    -- This preserves session -> job -> budget ordering with concurrent sends.
    perform private.assistant_chat_maintain(v_now);
    return jsonb_build_object('ok', true);
  end if;

  if jsonb_typeof(p_payload->'leaseHash') is distinct from 'string'
    or (p_payload->>'leaseHash') !~ '^[0-9a-f]{64}$' then
    return private.assistant_chat_error('invalid_request');
  end if;
  v_lease_hash := p_payload->>'leaseHash';

  if p_action = 'claim' then
    -- The worker row serializes overlapping claim calls from one worker ID.
    insert into private.assistant_chat_workers(worker_id, last_seen_at)
      values (v_worker_id, v_now)
      on conflict (worker_id) do update set last_seen_at = excluded.last_seen_at;
    perform private.assistant_chat_maintain(v_now);
    if exists (select 1 from private.assistant_chat_jobs
      where worker_id = v_worker_id and state = 'processing') then
      return jsonb_build_object('ok', true, 'job', null);
    end if;
    for v_candidate in
      select j.id, j.session_id from private.assistant_chat_jobs j
      join private.assistant_chat_sessions s on s.id = j.session_id
      where j.state = 'queued' and j.attempts = 0
        and j.created_at > v_now - interval '15 minutes'
        and s.status = 'open' and s.expires_at > v_now
      order by j.created_at, j.id limit 100
    loop
      select * into v_session from private.assistant_chat_sessions
        where id = v_candidate.session_id for update skip locked;
      if not found then continue; end if;
      select * into v_job from private.assistant_chat_jobs
        where id = v_candidate.id for update skip locked;
      if not found then continue; end if;
      v_now := clock_timestamp();
      if v_session.status <> 'open' or v_session.expires_at <= v_now
        or v_job.state <> 'queued' or v_job.attempts <> 0
        or v_job.created_at <= v_now - interval '15 minutes' then
        continue;
      end if;
      update private.assistant_chat_jobs set
        state = 'processing', attempts = 1, worker_id = v_worker_id,
        lease_hash = v_lease_hash, lease_expires_at = v_now + interval '180 seconds',
        updated_at = v_now
        where id = v_job.id returning * into v_job;
      update private.assistant_chat_messages set state = 'processing'
        where session_id = v_job.session_id and id = v_job.message_id;
      select coalesce(jsonb_agg(jsonb_build_object(
        'role', m.role, 'content', m.content
      ) order by m.ordinal), '[]'::jsonb) into v_history
      from private.assistant_chat_messages m
      where m.session_id = v_job.session_id
        and (m.state = 'completed' or m.id = v_job.message_id);
      return jsonb_build_object('ok', true, 'job', jsonb_build_object(
        'id', v_job.id, 'sessionId', v_job.session_id,
        'messageId', v_job.message_id, 'history', v_history,
        'context', v_session.context
      ));
    end loop;
    return jsonb_build_object('ok', true, 'job', null);
  end if;

  if jsonb_typeof(p_payload->'jobId') is distinct from 'string'
    or (p_payload->>'jobId') !~ v_uuid_pattern then
    return private.assistant_chat_error('invalid_request');
  end if;
  v_job_id := (p_payload->>'jobId')::uuid;
  if p_action = 'complete' then
    if jsonb_typeof(p_payload->'text') is distinct from 'string'
      or char_length(p_payload->>'text') not between 1 and 8000
      or (p_payload->>'text') !~ '[^[:space:]]'
      or jsonb_typeof(p_payload->'textHash') is distinct from 'string'
      or (p_payload->>'textHash') !~ '^[0-9a-f]{64}$' then
      return private.assistant_chat_error('invalid_request');
    end if;
    v_text := p_payload->>'text';
    v_text_hash := p_payload->>'textHash';
  else
    if jsonb_typeof(p_payload->'code') is distinct from 'string'
      or (p_payload->>'code') not in (
        'generation_failed', 'invalid_answer', 'timeout', 'adapter_unavailable'
      ) then
      return private.assistant_chat_error('invalid_request');
    end if;
    v_code := p_payload->>'code';
  end if;

  select session_id into v_id from private.assistant_chat_jobs where id = v_job_id;
  if not found then return private.assistant_chat_error('lease_lost'); end if;
  select * into v_session from private.assistant_chat_sessions where id = v_id for update;
  if not found then return private.assistant_chat_error('lease_lost'); end if;
  select * into v_job from private.assistant_chat_jobs where id = v_job_id for update;
  v_now := clock_timestamp();
  if not found or v_job.worker_id is distinct from v_worker_id
    or v_job.lease_hash is distinct from v_lease_hash then
    return private.assistant_chat_error('lease_lost');
  end if;

  if p_action = 'complete' and v_job.state = 'completed' then
    select * into v_message from private.assistant_chat_messages
      where session_id = v_id and id = v_job.response_message_id;
    if not found or v_job.response_hash is distinct from v_text_hash
      or v_message.content is distinct from v_text then
      return private.assistant_chat_error('conflict');
    end if;
    -- A lost completion acknowledgement is recoverable with the same lease
    -- and identical result, including after closure/expiry until physical GC.
    return jsonb_build_object('ok', true, 'messageId', v_job.response_message_id,
      'deduplicated', true);
  end if;
  if p_action = 'fail' and v_job.state = 'failed'
    and v_job.failure_code = v_code then
    return jsonb_build_object('ok', true);
  end if;
  if v_session.status <> 'open' then return private.assistant_chat_error('closed'); end if;
  if v_session.expires_at <= v_now then return private.assistant_chat_error('lease_lost'); end if;
  if v_job.state = 'completed' then return private.assistant_chat_error('conflict'); end if;
  if v_job.state <> 'processing' or v_job.lease_expires_at <= v_now then
    return private.assistant_chat_error('lease_lost');
  end if;

  if p_action = 'fail' then
    update private.assistant_chat_jobs set
      state = 'failed', failure_code = v_code, updated_at = v_now
      where id = v_job_id;
    update private.assistant_chat_messages set state = 'failed'
      where session_id = v_id and id = v_job.message_id;
    return jsonb_build_object('ok', true);
  end if;

  v_reply_id := gen_random_uuid();
  insert into private.assistant_chat_messages (
    session_id, id, role, content, state, created_at, reply_to
  ) values (v_id, v_reply_id, 'assistant', v_text, 'completed', v_now, v_job.message_id);
  update private.assistant_chat_messages set state = 'completed'
    where session_id = v_id and id = v_job.message_id;
  update private.assistant_chat_jobs set
    state = 'completed', response_hash = v_text_hash, response_message_id = v_reply_id,
    completed_at = v_now, updated_at = v_now
    where id = v_job_id;
  return jsonb_build_object('ok', true, 'messageId', v_reply_id, 'deduplicated', false);
exception
  -- PL/pgSQL rolls back all work in this block before returning these errors,
  -- so failed inserts never leave a budget reservation or partial chat turn.
  when unique_violation then
    return private.assistant_chat_error('conflict');
  when others then
    return private.assistant_chat_error('backend_unavailable');
end;
$function$;

revoke all privileges on function private.assistant_chat_error(text, integer)
  from public, anon, authenticated;
revoke all privileges on function private.assistant_chat_session_view(private.assistant_chat_sessions)
  from public, anon, authenticated;
revoke all privileges on function private.assistant_chat_reference_path(text, text)
  from public, anon, authenticated;
revoke all privileges on function private.assistant_chat_budget(text, text, timestamptz)
  from public, anon, authenticated;
revoke all privileges on function private.assistant_chat_maintain(timestamptz)
  from public, anon, authenticated;
revoke all privileges on function public.assistant_chat_operation(text, jsonb)
  from public, anon, authenticated;

grant execute on function private.assistant_chat_error(text, integer) to service_role;
grant execute on function private.assistant_chat_session_view(private.assistant_chat_sessions) to service_role;
grant execute on function private.assistant_chat_reference_path(text, text) to service_role;
grant execute on function private.assistant_chat_budget(text, text, timestamptz) to service_role;
grant execute on function private.assistant_chat_maintain(timestamptz) to service_role;
grant execute on function public.assistant_chat_operation(text, jsonb) to service_role;

comment on function public.assistant_chat_operation(text, jsonb) is
  'Service-role-only chat operations. Seven-day hard access expiry; bounded worker-driven cleanup; one model attempt per job; idempotent send and result acknowledgements.';
comment on table private.assistant_chat_sessions is
  'Private customer chat capabilities and retention. Stores hashes, never raw customer tokens.';
comment on table private.assistant_chat_jobs is
  'One-attempt reply queue. Expired processing leases become failed; only an explicit new customer message creates another model job.';

commit;
