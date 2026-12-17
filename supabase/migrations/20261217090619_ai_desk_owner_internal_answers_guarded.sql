-- Internal owner response to a privacy-minimized AI Desk uncertainty digest.
-- This does not create or update a customer-facing answer, contact inquiry,
-- Telegram legacy webhook or business knowledge. Purely additive.
begin;
create table private.assistant_chat_owner_digest_answers (
  job_id uuid primary key
    references private.assistant_chat_owner_digests(job_id) on delete cascade,
  owner_reply_message_id bigint not null unique check (owner_reply_message_id>0),
  answer text not null check (char_length(answer) between 1 and 1800
    and replace(answer,chr(10),'') !~ '[[:cntrl:]]'),
  answered_at timestamptz not null default clock_timestamp()
);
alter table private.assistant_chat_owner_digest_answers enable row level security;
revoke all on private.assistant_chat_owner_digest_answers from public,anon,authenticated;
grant select,insert on private.assistant_chat_owner_digest_answers to service_role;

create function public.assistant_chat_owner_digest_answer(p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $fn$
declare
  v_job uuid;
  v_answer text;
  v_owner text;
  v_bot_message bigint;
  v_reply_message bigint;
  v_existing private.assistant_chat_owner_digest_answers%rowtype;
  v_rows integer;
begin
  if p_action <> 'answer'
    or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text)>4096
    or (p_payload-array['ownerChatId','botMessageId','replyMessageId','answer']) <> '{}'::jsonb
    or not coalesce((p_payload->>'ownerChatId')~'^[1-9][0-9]{0,18}$',false)
    or not coalesce((p_payload->>'botMessageId')~'^[1-9][0-9]{0,15}$',false)
    or not coalesce((p_payload->>'replyMessageId')~'^[1-9][0-9]{0,15}$',false)
    or jsonb_typeof(p_payload->'answer') is distinct from 'string'
  then return jsonb_build_object('ok',false,'code','invalid_request');end if;
  v_owner:=p_payload->>'ownerChatId';
  v_bot_message:=(p_payload->>'botMessageId')::bigint;
  v_reply_message:=(p_payload->>'replyMessageId')::bigint;
  v_answer:=btrim(p_payload->>'answer');
  if char_length(v_answer) not between 1 and 1800
    or replace(v_answer,chr(10),'') ~ '[[:cntrl:]]'
    or v_reply_message<=v_bot_message then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  select d.job_id into v_job
    from private.assistant_chat_owner_digests d
    join private.assistant_chat_sessions s on s.id=d.session_id
    where d.owner_chat_id=v_owner and d.telegram_message_id=v_bot_message
      and d.state='sent' and s.expires_at>clock_timestamp()
    for update of d;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  insert into private.assistant_chat_owner_digest_answers
    (job_id,owner_reply_message_id,answer)
    values(v_job,v_reply_message,v_answer) on conflict do nothing;
  get diagnostics v_rows=row_count;
  if v_rows=1 then
    return jsonb_build_object('ok',true,'status','recorded','deduplicated',false);
  end if;
  select * into v_existing from private.assistant_chat_owner_digest_answers
    where job_id=v_job;
  if found and v_existing.owner_reply_message_id=v_reply_message
    and v_existing.answer=v_answer then
    return jsonb_build_object('ok',true,'status','recorded','deduplicated',true);
  end if;
  return jsonb_build_object('ok',false,'code','conflict');
exception when unique_violation then
  return jsonb_build_object('ok',false,'code','conflict');
end;
$fn$;
revoke all on function public.assistant_chat_owner_digest_answer(text,jsonb)
  from public,anon,authenticated;
grant execute on function public.assistant_chat_owner_digest_answer(text,jsonb)
  to service_role;
comment on function public.assistant_chat_owner_digest_answer(text,jsonb) is
  'Verified owner-only response to a category-only AI Desk shop-knowledge question; internal record only, never a customer reply.';
commit;