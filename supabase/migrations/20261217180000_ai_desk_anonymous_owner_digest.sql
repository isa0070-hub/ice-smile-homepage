-- Owner-facing anonymized conversation outcome (one event per completed AI answer).
-- No customer text or contact fields are sent to Telegram. Service role only.
begin;
-- Protect conversations created under the previous privacy notice:
-- only NEW conversations after this migration can generate an owner digest.
create table if not exists private.assistant_chat_owner_digest_activation (
  singleton boolean primary key default true check (singleton),
  activated_at timestamptz not null default clock_timestamp()
);
alter table private.assistant_chat_owner_digest_activation enable row level security;
revoke all on private.assistant_chat_owner_digest_activation from public,anon,authenticated;
grant select,insert on private.assistant_chat_owner_digest_activation to service_role;
insert into private.assistant_chat_owner_digest_activation(singleton)
  values(true) on conflict do nothing;

create table if not exists private.assistant_chat_owner_digests (
  job_id uuid primary key references private.assistant_chat_jobs(id) on delete cascade,
  session_id uuid not null references private.assistant_chat_sessions(id) on delete cascade,
  owner_chat_id text not null check (owner_chat_id ~ '^[1-9][0-9]{0,18}$'),
  state text not null default 'reserved' check (state in ('reserved','sent')),
  telegram_message_id bigint unique check (telegram_message_id>0),
  reserved_at timestamptz not null default clock_timestamp(),
  delivered_at timestamptz,
  check ((state='reserved' and telegram_message_id is null and delivered_at is null)
     or (state='sent' and telegram_message_id is not null and delivered_at is not null))
);
create index if not exists assistant_chat_owner_digests_session_idx
  on private.assistant_chat_owner_digests(session_id);
alter table private.assistant_chat_owner_digests enable row level security;
revoke all on private.assistant_chat_owner_digests from public,anon,authenticated;
grant select,insert,update,delete on private.assistant_chat_owner_digests to service_role;

create or replace function public.assistant_chat_owner_digest(p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $fn$
declare
  v_now timestamptz:=clock_timestamp();
  v_job uuid;
  v_chat text;
  v_notice_id bigint;
  v_info record;
  v_question text;
  v_answer text;
  v_device text;
  v_issue text;
  v_outcome text;
  v_needs text[]:=array[]::text[];
  v_rows integer;
  v_existing private.assistant_chat_owner_digests%rowtype;
begin
  if p_action not in ('reserve','confirm') or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text)>2048
    or not coalesce((p_payload->>'jobId')~
      '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$',false)
    or not coalesce((p_payload->>'ownerChatId')~'^[1-9][0-9]{0,18}$',false)
  then return jsonb_build_object('ok',false,'code','invalid_request'); end if;
  v_job:=(p_payload->>'jobId')::uuid;
  v_chat:=p_payload->>'ownerChatId';
  if p_action='confirm' then
    if p_payload-array['jobId','ownerChatId','botMessageId'] <> '{}'::jsonb
      or not coalesce((p_payload->>'botMessageId')~'^[1-9][0-9]{0,15}$',false)
    then return jsonb_build_object('ok',false,'code','invalid_request'); end if;
    v_notice_id:=(p_payload->>'botMessageId')::bigint;
    select * into v_existing from private.assistant_chat_owner_digests
      where job_id=v_job and owner_chat_id=v_chat for update;
    if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
    if v_existing.state='sent' and v_existing.telegram_message_id=v_notice_id then
      return jsonb_build_object('ok',true,'status','sent','deduplicated',true);end if;
    if v_existing.state<>'reserved' then return jsonb_build_object('ok',false,'code','conflict');end if;
    update private.assistant_chat_owner_digests
      set state='sent',telegram_message_id=v_notice_id,delivered_at=v_now where job_id=v_job;
    return jsonb_build_object('ok',true,'status','sent','deduplicated',false);
  end if;

  if p_payload-array['jobId','ownerChatId'] <> '{}'::jsonb then
    return jsonb_build_object('ok',false,'code','invalid_request'); end if;
  select j.session_id,s.context->>'branch' as branch,s.turn_count,
         m.content as customer_question,a.content as ai_answer
    into v_info
  from private.assistant_chat_jobs j
  join private.assistant_chat_sessions s on s.id=j.session_id
  join private.assistant_chat_messages m on m.session_id=j.session_id and m.id=j.message_id
  join private.assistant_chat_messages a on a.session_id=j.session_id and a.id=j.response_message_id
  where j.id=v_job and j.state='completed'
    and s.created_at >= (select activated_at
      from private.assistant_chat_owner_digest_activation where singleton is true)
    and m.role='user' and m.state='completed'
    and a.role='assistant' and a.state='completed'
  limit 1;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  insert into private.assistant_chat_owner_digests(job_id,session_id,owner_chat_id)
    values(v_job,v_info.session_id,v_chat) on conflict do nothing;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then
    return jsonb_build_object('ok',true,'status','already_reserved');end if;

  -- Return ONLY allowlisted labels, never untrusted customer/assistant text,
  -- personal names, phone, email, raw model identifiers or customer session ID.
  v_question:=coalesce(v_info.customer_question,'');
  v_answer:=coalesce(v_info.ai_answer,'');
  v_device:=case
    when v_question ~* '(레노버|lenovo|thinkpad|ideapad|legion)' then '레노버'
    when v_question ~* '(서피스|surface)' then '서피스'
    when v_question ~* '(아이패드|ipad)' then '아이패드'
    when v_question ~* '(아이폰|iphone)' then '아이폰'
    when v_question ~* '(맥북|macbook)' then '맥북'
    when v_question ~* '(갤럭시|galaxy)' then '갤럭시'
    when v_question ~* '(노트북|laptop)' then '노트북'
    when v_question ~* '(태블릿|tablet)' then '태블릿'
    else '기기 미확인' end;
  v_issue:=case
    when v_question ~* '(액정|화면|디스플레이|lcd|screen|display|유리|검은 화면|줄이)' then '화면/액정'
    when v_question ~* '(배터리|battery|전원 소모|충전 빨리)' then '배터리'
    when v_question ~* '(충전|charge|usb-c|충전단자)' then '충전'
    when v_question ~* '(전원|부팅|boot|전원이 안)' then '전원/부팅'
    when v_question ~* '(카메라|camera)' then '카메라'
    when v_question ~* '(키보드|keyboard)' then '키보드'
    else '기타 증상' end;
  v_outcome:=case
    when v_answer ~* '(확인.{0,12}필요|확인.{0,8}중|미확인|확인되지|알 수 없|실시간 재고|not confirmed|unverified|unknown|cannot confirm|need to verify)'
      then '매장 확인 필요'
    else 'AI 일반 안내 완료' end;
  if v_question ~* '(비용|수리비|가격|견적|price|cost)' then v_needs:=array_append(v_needs,'비용');end if;
  if v_question ~* '(재고|부품|호환|stock|parts|compatib)' then v_needs:=array_append(v_needs,'부품/재고');end if;
  if v_question ~* '(시간|기간|소요|언제|turnaround|how long)' then v_needs:=array_append(v_needs,'소요 시간');end if;
  if v_question ~* '(가능|수리할|수리 되|can repair|repairable)' then v_needs:=array_append(v_needs,'수리 가능 여부');end if;
  return jsonb_build_object('ok',true,'status','reserved',
    'branch',case v_info.branch
      when 'gangbyeon' then '강변점'
      when 'seolleung' then '선릉점'
      when 'sindorim' then '신도림점'
      else '지점 미선택' end,
    'device',v_device,'issue',v_issue,'outcome',v_outcome,
    'questions',v_needs,'turn',least(greatest(v_info.turn_count,1),20));
exception when unique_violation then
  return jsonb_build_object('ok',false,'code','conflict');
end;
$fn$;
revoke all on function public.assistant_chat_owner_digest(text,jsonb) from public,anon,authenticated;
grant execute on function public.assistant_chat_owner_digest(text,jsonb) to service_role;
comment on function public.assistant_chat_owner_digest(text,jsonb) is
  'Service-role-only, privacy-minimized AI Desk outcome labels for the owner; no raw chat, PII or session ID emitted.';
commit;
