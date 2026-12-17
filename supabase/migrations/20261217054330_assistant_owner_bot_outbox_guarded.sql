-- Independent service-role-only mapping for the NEW AI Desk owner bot.
-- Zero changes to the legacy Telegram bot, online inquiries or chat permissions.
begin;

create table private.assistant_owner_bot_outbox (
  review_id uuid primary key
    references private.assistant_chat_owner_reviews(id) on delete cascade,
  owner_chat_id text not null
    check (owner_chat_id ~ '^[1-9][0-9]{0,18}$'),
  bot_message_id bigint unique
    check (bot_message_id > 0),
  owner_reply_message_id bigint unique
    check (owner_reply_message_id > 0),
  state text not null default 'reserved'
    check (state in ('reserved','sent','answered')),
  reserved_at timestamptz not null default clock_timestamp(),
  sent_at timestamptz,
  answered_at timestamptz,
  check (
    (state='reserved' and bot_message_id is null and sent_at is null and answered_at is null and owner_reply_message_id is null)
    or (state='sent' and bot_message_id is not null and sent_at is not null and answered_at is null and owner_reply_message_id is null)
    or (state='answered' and bot_message_id is not null and sent_at is not null and answered_at is not null and owner_reply_message_id is not null)
  )
);
create index assistant_owner_bot_outbox_chat_message_idx
  on private.assistant_owner_bot_outbox(owner_chat_id,bot_message_id)
  where bot_message_id is not null;
alter table private.assistant_owner_bot_outbox enable row level security;
revoke all on table private.assistant_owner_bot_outbox from public,anon,authenticated;
grant select,insert,update,delete on private.assistant_owner_bot_outbox to service_role;

create function public.assistant_owner_bot_outbox(p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $fn$
declare
  v_now timestamptz := clock_timestamp();
  v_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$';
  v_owner text;
  v_rid uuid;
  v_message bigint;
  v_reply bigint;
  v_text text;
  v_record record;
  v_saved private.assistant_owner_bot_outbox%rowtype;
  v_inserts integer;
begin
  if p_action is null or p_action not in ('reserve','confirm','answer')
    or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text) > 4096 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  v_owner := p_payload->>'ownerChatId';
  if not coalesce(v_owner ~ '^[1-9][0-9]{0,18}$',false) then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  if p_action = 'reserve' then
    if (p_payload-array['ownerChatId','reviewId']) <> '{}'::jsonb
      or not coalesce((p_payload->>'reviewId') ~ v_uuid,false) then
      return jsonb_build_object('ok',false,'code','invalid_request');
    end if;
    v_rid := (p_payload->>'reviewId')::uuid;
    select r.id, r.inquiry_id, r.preferred_branch,
      left(coalesce(i.device,'미확인'),80) as device,
      left(coalesce(i.model,'미확인'),100) as model,
      left(i.symptom,700) as question
    into v_record
    from private.assistant_chat_owner_reviews r
    join private.assistant_chat_sessions s on s.id=r.session_id
    join public.online_inquiries i on i.id=r.inquiry_id
    where r.id=v_rid and r.status='pending' and s.status='open'
      and s.expires_at>v_now and i.telegram_consent is true
      and i.telegram_consent_at is not null
    for update of r;
    if not found then
      return jsonb_build_object('ok',false,'code','not_found');
    end if;
    insert into private.assistant_owner_bot_outbox(review_id,owner_chat_id)
    values(v_rid,v_owner) on conflict do nothing;
    get diagnostics v_inserts = row_count;
    if v_inserts <> 1 then
      return jsonb_build_object('ok',true,'status','already_reserved');
    end if;
    return jsonb_build_object('ok',true,'status','reserved',
      'inquiryId',v_record.inquiry_id,'branch',v_record.preferred_branch,
      'device',v_record.device,'model',v_record.model,'question',v_record.question);
  end if;

  if not coalesce((p_payload->>'botMessageId') ~ '^[1-9][0-9]{0,15}$',false) then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  v_message := (p_payload->>'botMessageId')::bigint;
  if p_action = 'confirm' then
    if (p_payload-array['ownerChatId','reviewId','botMessageId']) <> '{}'::jsonb
      or not coalesce((p_payload->>'reviewId') ~ v_uuid,false) then
      return jsonb_build_object('ok',false,'code','invalid_request');
    end if;
    v_rid := (p_payload->>'reviewId')::uuid;
    select * into v_saved from private.assistant_owner_bot_outbox
      where review_id=v_rid and owner_chat_id=v_owner for update;
    if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
    if v_saved.state='sent' and v_saved.bot_message_id=v_message then
      return jsonb_build_object('ok',true,'status','sent','deduplicated',true);
    end if;
    if v_saved.state<>'reserved' then
      return jsonb_build_object('ok',false,'code','conflict');
    end if;
    update private.assistant_owner_bot_outbox
      set bot_message_id=v_message, state='sent',sent_at=v_now
      where review_id=v_rid;
    return jsonb_build_object('ok',true,'status','sent','deduplicated',false);
  end if;

  if (p_payload-array['ownerChatId','botMessageId','replyMessageId','answer']) <> '{}'::jsonb
    or not coalesce((p_payload->>'replyMessageId') ~ '^[1-9][0-9]{0,15}$',false)
    or jsonb_typeof(p_payload->'answer') is distinct from 'string' then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  v_reply := (p_payload->>'replyMessageId')::bigint;
  v_text := btrim(p_payload->>'answer');
  if char_length(v_text) not between 1 and 1800
    or replace(v_text,chr(10),'') ~ '[[:cntrl:]]' then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  select o.*,r.status as review_status,r.answer as stored_answer
    into v_record
    from private.assistant_owner_bot_outbox o
    join private.assistant_chat_owner_reviews r on r.id=o.review_id
    join private.assistant_chat_sessions s on s.id=r.session_id
    join public.online_inquiries i on i.id=r.inquiry_id
    where o.owner_chat_id=v_owner and o.bot_message_id=v_message
      and s.status='open' and s.expires_at>v_now
      and i.telegram_consent is true and i.telegram_consent_at is not null
    for update of o,r;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  if v_record.state='answered' and v_record.owner_reply_message_id=v_reply
      and v_record.stored_answer=v_text then
    return jsonb_build_object('ok',true,'status','answered','deduplicated',true);
  end if;
  if v_record.state<>'sent' or v_record.review_status<>'pending' then
    return jsonb_build_object('ok',false,'code','conflict');
  end if;
  update private.assistant_chat_owner_reviews
    set status='answered',answer=v_text,answered_at=v_now
    where id=v_record.review_id;
  update private.assistant_owner_bot_outbox
    set state='answered',owner_reply_message_id=v_reply,answered_at=v_now
    where review_id=v_record.review_id;
  return jsonb_build_object('ok',true,'status','answered','deduplicated',false);
exception
  when unique_violation then
    return jsonb_build_object('ok',false,'code','conflict');
end;
$fn$;

revoke all on function public.assistant_owner_bot_outbox(text,jsonb)
  from public,anon,authenticated;
grant execute on function public.assistant_owner_bot_outbox(text,jsonb) to service_role;
comment on function public.assistant_owner_bot_outbox(text,jsonb) is
  'Private AI Desk owner-bot message mapping: consented exact-room review, at-most-once reservation, immutable authorized reply, service-role only.';
commit;
