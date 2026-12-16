-- Private, opt-in owner-review link for consented AI Desk inquiries.
-- This migration is additive and does not enable Telegram updates or email delivery.
begin;

create table if not exists private.assistant_chat_owner_reviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references private.assistant_chat_sessions(id) on delete cascade,
  inquiry_id bigint not null unique references public.online_inquiries(id) on delete cascade,
  source_reply_id uuid not null,
  preferred_branch text not null check (preferred_branch in ('강변점','선릉점','신도림점')),
  status text not null default 'pending' check (status in ('pending','answered')),
  answer text,
  created_at timestamptz not null default clock_timestamp(),
  answered_at timestamptz,
  unique(session_id,source_reply_id),
  foreign key (session_id,source_reply_id)
    references private.assistant_chat_messages(session_id,id) on delete cascade,
  check ((status='pending' and answer is null and answered_at is null)
      or (status='answered' and answer is not null
          and char_length(answer) between 1 and 1800 and answered_at is not null))
);

create index if not exists assistant_chat_owner_reviews_session_idx
  on private.assistant_chat_owner_reviews(session_id,created_at desc);
alter table private.assistant_chat_owner_reviews enable row level security;
revoke all on table private.assistant_chat_owner_reviews from public,anon,authenticated;
grant select,insert,update,delete on table private.assistant_chat_owner_reviews to service_role;

create or replace function public.assistant_chat_owner_review(p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $fn$
declare
 v_now timestamptz := clock_timestamp();
 v_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$';
 v_sid uuid;
 v_rid uuid;
 v_source uuid;
 v_inquiry bigint;
 v_submission uuid;
 v_text text;
 v_item private.assistant_chat_owner_reviews%rowtype;
 v_session private.assistant_chat_sessions%rowtype;
 v_inquiry_row record;
 v_list jsonb;
begin
 if p_action is null or p_action not in ('link','admin_list','admin_reply','customer_read')
    or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text)>4096 then
   return jsonb_build_object('ok',false,'code','invalid_request');
 end if;

 if p_action='link' then
   if (p_payload-array['sessionId','tokenHash','replyId','submissionToken']) <> '{}'::jsonb
     or (p_payload->>'sessionId') !~ v_uuid
     or (p_payload->>'replyId') !~ v_uuid
     or (p_payload->>'submissionToken') !~ v_uuid
     or (p_payload->>'tokenHash') !~ '^[0-9a-f]{64}$' then
     return jsonb_build_object('ok',false,'code','invalid_request');
   end if;
   v_sid:=(p_payload->>'sessionId')::uuid;
   v_source:=(p_payload->>'replyId')::uuid;
   v_submission:=(p_payload->>'submissionToken')::uuid;
   select * into v_session from private.assistant_chat_sessions s
     where s.id=v_sid and s.token_hash=p_payload->>'tokenHash'
       and s.status='open' and s.expires_at>v_now for update;
   if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
   select i.id,i.preferred_branch,i.telegram_consent,i.telegram_consent_at
      into v_inquiry_row
     from public.online_inquiries i
     where i.submission_token=v_submission;
   if not found or v_inquiry_row.telegram_consent is distinct from true
       or v_inquiry_row.telegram_consent_at is null
       or v_inquiry_row.preferred_branch not in ('강변점','선릉점','신도림점') then
     return jsonb_build_object('ok',false,'code','not_found');
   end if;
   v_inquiry:=v_inquiry_row.id;
   if not exists(select 1 from private.assistant_chat_messages m
       where m.session_id=v_sid and m.id=v_source
       and m.role='assistant' and m.state='completed') then
     return jsonb_build_object('ok',false,'code','not_found');
   end if;
   insert into private.assistant_chat_owner_reviews
     (session_id,inquiry_id,source_reply_id,preferred_branch)
     values(v_sid,v_inquiry,v_source,v_inquiry_row.preferred_branch)
     on conflict do nothing;
   select * into v_item from private.assistant_chat_owner_reviews r where r.inquiry_id=v_inquiry;
   if not found or v_item.session_id<>v_sid or v_item.source_reply_id<>v_source
     then return jsonb_build_object('ok',false,'code','conflict'); end if;
   return jsonb_build_object('ok',true,'reviewId',v_item.id,'status',v_item.status,'branch',v_item.preferred_branch);
 end if;

 if p_action='customer_read' then
   if (p_payload-array['sessionId','tokenHash']) <> '{}'::jsonb
     or (p_payload->>'sessionId') !~ v_uuid
     or (p_payload->>'tokenHash') !~ '^[0-9a-f]{64}$'
     then return jsonb_build_object('ok',false,'code','invalid_request'); end if;
   v_sid:=(p_payload->>'sessionId')::uuid;
   select * into v_session from private.assistant_chat_sessions s
     where s.id=v_sid and s.token_hash=p_payload->>'tokenHash' and s.expires_at>v_now;
   if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
   select coalesce(jsonb_agg(jsonb_build_object(
     'id',z.id,'branch',z.preferred_branch,'answer',z.answer,
     'answeredAt',z.answered_at) order by z.answered_at), '[]'::jsonb)
     into v_list from (
       select r.id,r.preferred_branch,r.answer,r.answered_at
       from private.assistant_chat_owner_reviews r where r.session_id=v_sid and r.status='answered'
       order by r.answered_at desc limit 10
     ) z;
   return jsonb_build_object('ok',true,'replies',v_list);
 end if;

 if p_action='admin_list' then
   if p_payload <> '{}'::jsonb then return jsonb_build_object('ok',false,'code','invalid_request'); end if;
   select coalesce(jsonb_agg(jsonb_build_object(
      'id',z.id,'inquiryId',z.inquiry_id,'branch',z.preferred_branch,
      'status',z.status,'createdAt',z.created_at,'answeredAt',z.answered_at,
      'answer',z.answer,'device',z.device,'model',z.model,'symptom',z.symptom)
      order by z.created_at desc),'[]'::jsonb)
    into v_list from (
       select r.id,r.inquiry_id,r.preferred_branch,r.status,r.created_at,
         r.answered_at,r.answer,i.device,i.model,i.symptom
       from private.assistant_chat_owner_reviews r
       join public.online_inquiries i on i.id=r.inquiry_id
       join private.assistant_chat_sessions s on s.id=r.session_id
       where s.expires_at>v_now order by r.created_at desc limit 50
    ) z;
   return jsonb_build_object('ok',true,'reviews',v_list);
 end if;

 if (p_payload-array['reviewId','answer']) <> '{}'::jsonb
     or (p_payload->>'reviewId') !~ v_uuid
     or jsonb_typeof(p_payload->'answer') is distinct from 'string'
     then return jsonb_build_object('ok',false,'code','invalid_request'); end if;
 v_rid:=(p_payload->>'reviewId')::uuid;
 v_text:=btrim(p_payload->>'answer');
 if char_length(v_text) not between 1 and 1800
      or replace(v_text,chr(10),'') ~ '[[:cntrl:]]' then return jsonb_build_object('ok',false,'code','invalid_request'); end if;
 select r.* into v_item from private.assistant_chat_owner_reviews r
    join private.assistant_chat_sessions s on s.id=r.session_id
    where r.id=v_rid and s.expires_at>v_now for update of r;
 if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
 if v_item.status='answered' then
   return case when v_item.answer=v_text
      then jsonb_build_object('ok',true,'reviewId',v_item.id,'status','answered','deduplicated',true)
      else jsonb_build_object('ok',false,'code','conflict') end;
 end if;
 update private.assistant_chat_owner_reviews
   set status='answered',answer=v_text,answered_at=v_now where id=v_rid;
 return jsonb_build_object('ok',true,'reviewId',v_rid,'status','answered','deduplicated',false);
end
$fn$;

revoke all on function public.assistant_chat_owner_review(text,jsonb) from public,anon,authenticated;
grant execute on function public.assistant_chat_owner_review(text,jsonb) to service_role;
comment on function public.assistant_chat_owner_review(text,jsonb) is
 'AI Desk staff replies: server admin authentication for admin actions, independent private session token for customer reads. Not a Telegram webhook.';
commit;
