// AI Desk owner-bot bridge. Never use the legacy inquiry bot token here.
// Requires private service-role authentication for internal dispatch; Telegram
// webhook replies still require the separate Telegram secret + owner ID.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHAT = /^[1-9][0-9]{0,18}$/;

export function getServiceKeys(env) {
  const keys=[];
  if (typeof env.SUPABASE_SERVICE_ROLE_KEY==="string") keys.push(env.SUPABASE_SERVICE_ROLE_KEY);
  try {
    const saved=JSON.parse(env.SUPABASE_SECRET_KEYS||"{}");
    if (saved && typeof saved==="object" && !Array.isArray(saved)) {
      for(const key of Object.values(saved)) if(typeof key==="string") keys.push(key);
    }
  } catch {/* An invalid key configuration must fail closed. */}
  return keys.filter(x=>x.length>=32);
}
function constantTimeEqual(a,b) {
  if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length||a.length<32)return false;
  let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);
  return x===0;
}
export function matchServiceKey(given,env) {
  return getServiceKeys(env).find(key=>constantTimeEqual(given,key))||null;
}
function getRpcKey(env,matched) {
  return matched || getServiceKeys(env).find(x=>x.startsWith("sb_secret_")) || getServiceKeys(env)[0] || null;
}
export function redactContact(value) {
  return String(value??"")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,"[이메일 비공개]")
    .replace(/\b01[016789][\s.\-]?\d{3,4}[\s.\-]?\d{4}\b/g,"[연락처 비공개]")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,"")
    .trim();
}
export function buildOwnerReviewNotice(data) {
  const inquiryId=String(data.inquiryId||"");
  if (!/^[1-9][0-9]{0,15}$/.test(inquiryId)) throw Error("invalid_inquiry");
  const branch=redactContact(data.branch||"미확인").slice(0,40);
  const device=redactContact(data.device||"미확인").slice(0,80);
  const model=redactContact(data.model||"미확인").slice(0,100);
  const question=redactContact(data.question||"확인 요청").slice(0,700);
  return [
    "🔔 AI Desk 담당자 확인 요청",
    "고객이 별도로 동의하고 제출한 문의입니다.",
    "접수번호: "+inquiryId,
    "희망 지점: "+branch,
    "기기: "+device,
    "모델: "+model,
    "",
    "확인할 상담 요약:",
    question,
    "",
    "이 메시지를 선택해 '답장(Reply)'으로 확인한 내용만 보내주세요.",
    "가격·재고·일정이 미확정이면 미확정이라고 답변해 주세요.",
    "답변은 고객의 원래 비공개 AI 상담방에 저장됩니다. 실제 열람 여부는 별도입니다.",
  ].join("\n").slice(0,2500);
}
export function makeOwnerBotBridge({env,fetchImpl=fetch}){
  const base=env.SUPABASE_URL;
  if(typeof base!=="string"||!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(base))return null;
  async function rpc(action,payload,matchedKey=null,route="assistant_owner_bot_outbox") {
    const key=getRpcKey(env,matchedKey);
    if(!key)throw Error("service_key_unavailable");
    const headers={"Content-Type":"application/json",apikey:key};
    if(!key.startsWith("sb_secret_"))headers.Authorization="Bearer "+key;
    const response=await fetchImpl(base.replace(/\/$/,"")+"/rest/v1/rpc/"+route,{
      method:"POST",headers,body:JSON.stringify({p_action:action,p_payload:payload}),
      signal:AbortSignal.timeout(8000),
    });
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data||typeof data.ok!=="boolean")throw Error("storage_unavailable");
    return data;
  }
  async function send(botToken,chatId,text,replyTo) {
    const body={chat_id:chatId,text,protect_content:true,link_preview_options:{is_disabled:true}};
    if(replyTo)body.reply_parameters={message_id:replyTo};
    const response=await fetchImpl("https://api.telegram.org/bot"+botToken+"/sendMessage",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
      signal:AbortSignal.timeout(8000),
    });
    const data=await response.json().catch(()=>null);
    if(!response.ok||data?.ok!==true)return null;
    return data.result;
  }
  const restUrl=base.replace(/\/$/,"")+"/rest/v1/assistant_async_followups";
  // This table is service-role-only and RLS-protected. No untrusted caller
  // supplies an owner ID, answer target or ticket fields to these operations.
  async function ticketUpdate(filters,patch,key,fields="id") {
    const headers={"Content-Type":"application/json",apikey:key,Prefer:"return=representation"};
    if(!key.startsWith("sb_secret_"))headers.Authorization="Bearer "+key;
    const url=restUrl+"?"+new URLSearchParams({...filters,select:fields});
    const response=await fetchImpl(url,{method:"PATCH",headers,body:JSON.stringify(patch),
      signal:AbortSignal.timeout(8000)});
    const data=await response.json().catch(()=>null);
    if(!response.ok||!Array.isArray(data))throw Error("ticket_storage_unavailable");
    return data;
  }
  return {
    authenticate(key) { return matchServiceKey(key,env); },
    async notifyWebFollowup({ticketId,cfg,apiKey}){
      if(!ID.test(ticketId||"")||!cfg?.ownerId||!CHAT.test(cfg.ownerId))return {ok:false,code:"invalid_ticket"};
      // Reserve first. Telegram result uncertainty must not trigger duplicate
      // automatic notifications. Staff can still answer from the admin page.
      const selected=await ticketUpdate({
        id:"eq."+ticketId,notification_state:"eq.pending",
        status:"eq.pending",expires_at:"gt."+new Date().toISOString(),
      },{notification_state:"reserved"},apiKey,"id,branch,device,model,question");
      if(selected.length!==1)return {ok:true,status:"already_reserved"};
      const row=selected[0];
      const branches={gangbyeon:"강변점",seolleung:"선릉점",sindorim:"신도림점"};
      const notice=[
        "🔔 AI Desk 홈페이지 재조회 요청",
        "회신 방법: 고객 AI가 추후 사이트에서 비공개 확인",
        "문의 식별자: "+row.id,
        "희망 지점: "+(branches[row.branch]||"미확인"),
        "기기: "+redactContact(row.device).slice(0,60),
        "모델: "+redactContact(row.model).slice(0,110),
        "질문: "+redactContact(row.question).slice(0,1100),
        "",
        "이 알림에 '답장(Reply)'으로 검증된 답변을 보내 주세요.",
        "그 답변은 이 문의에만 저장돼 고객 AI가 재방문 시 조회할 수 있어.",
        "일반 문자/메일은 이 방식에서 발송하지 않아. 미확정 정보는 미확정이라고 답변해 주세요.",
      ].join("\n");
      const sent=await send(cfg.botToken,cfg.ownerId,notice);
      if(!Number.isSafeInteger(sent?.message_id)||sent.message_id<=0)return {ok:false,code:"delivery_unconfirmed"};
      const confirmed=await ticketUpdate({
        id:"eq."+ticketId,notification_state:"eq.reserved",telegram_message_id:"is.null",
      },{notification_state:"sent",telegram_message_id:sent.message_id},apiKey);
      return confirmed.length===1?{ok:true,status:"sent"}:{ok:false,code:"mapping_unconfirmed"};
    },
    async answerWebFollowup({cfg,originalMessageId,replyMessageId,answer}){
      if(!cfg?.ownerId||!CHAT.test(cfg.ownerId)||!Number.isSafeInteger(originalMessageId)||
        originalMessageId<=0||!Number.isSafeInteger(replyMessageId)||replyMessageId<=originalMessageId||
        typeof answer!=="string"||!answer.trim()||answer.length>1600)return {ok:false,code:"invalid_request"};
      const found=await ticketUpdate({
        telegram_message_id:"eq."+originalMessageId,status:"eq.pending",
        notification_state:"eq.sent",expires_at:"gt."+new Date().toISOString(),
      },{status:"answered",answer:answer.trim(),answered_at:new Date().toISOString()},getRpcKey(env));
      if(found.length!==1)return {ok:false,code:"not_found"};
      try{
        await send(cfg.botToken,cfg.ownerId,
          "✅ 답변 저장 완료. 고객 AI 비서가 홈페이지에서 비공개 문의번호와 조회키로 확인할 수 있어. 자동 이메일·문자 발송은 하지 않았어.",
          replyMessageId);
      }catch{/* DB result is authoritative; acknowledgement is best effort. */}
      return {ok:true,status:"answered"};
    },
    // Model-free AI Desk intake, separate from the old business inquiry bot.
    // Only the authenticated server may invoke this. No staff-review reply
    // mapping is created: staff contacts customers by the consented channel.
    async notifyIntake({text,cfg}) {
      if(!cfg?.ownerId || !CHAT.test(cfg.ownerId) || typeof text!=="string" ||
        !text.startsWith("🔔 AI Desk 신규 문의\n") ||
        text.length<30 || text.length>3900) return {ok:false,code:"invalid_intake"};
      const result=await send(cfg.botToken,cfg.ownerId,text);
      if(!Number.isSafeInteger(result?.message_id)||result.message_id<=0)
        return {ok:false,code:"delivery_unconfirmed"};
      return {ok:true,status:"sent"};
    },
    async notifyDigest({jobId,cfg,apiKey}){
      if(!ID.test(jobId||"")||!cfg.ownerId||!CHAT.test(cfg.ownerId))
        return {ok:false,code:"invalid_request"};
      // A private SQL function confirms the completed AI turn and returns only
      // categorical, fixed-vocabulary labels, not any user/AI message content.
      const claim=await rpc("reserve",{jobId,ownerChatId:cfg.ownerId},apiKey,
        "assistant_chat_owner_digest");
      if(!claim?.ok)return {ok:false,code:"not_found"};
      if(claim.status==="already_reserved")return {ok:true,status:"already_reserved"};
      if(claim.status!=="reserved")return {ok:false,code:"backend_unavailable"};
      const allowed={
        branch:["강변점","선릉점","신도림점","지점 미선택"],
        device:["레노버","서피스","아이패드","아이폰","맥북","갤럭시","노트북","태블릿","기기 미확인"],
        issue:["화면/액정","배터리","충전","전원/부팅","카메라","키보드","기타 증상"],
        outcome:["AI 일반 안내 완료","매장 확인 필요"],
        questions:["비용","부품/재고","소요 시간","수리 가능 여부"],
      };
      const clean=(name,value)=>allowed[name].includes(value)?value:"미확인";
      const interests=Array.isArray(claim.questions)?claim.questions.filter(x=>allowed.questions.includes(x)).slice(0,4):[];
      // An ordinary public marketing name/generation is permitted, but a
      // serial, MTM, IMEI or arbitrary model string must never pass through.
      const modelFamily=typeof claim.modelFamily==="string" &&
        (/^ThinkPad X1 Carbon (?:[1-9]|1[0-9]|20)세대$/.test(claim.modelFamily)
          || ["ThinkPad X1 Carbon (세대 미확인)","ThinkPad (상세 미확인)",
              "IdeaPad (상세 미확인)","Legion (상세 미확인)"].includes(claim.modelFamily))
        ? claim.modelFamily : "미확인";
      const count=Number.isSafeInteger(claim.turn)?Math.min(20,Math.max(1,claim.turn)):1;
      const needsConfirmation=clean("outcome",claim.outcome)==="매장 확인 필요";
      const text=[
        needsConfirmation
          ? "❓ [AI Desk 사장님 확인 요청]"
          : "📋 [AI Desk 상담 결과 자동 요약]",
        "실제 고객 연락처·원문 대화는 포함하지 않은 운영 현황입니다.",
        "선택 지점: "+clean("branch",claim.branch),
        "기기 분류: "+clean("device",claim.device),
        "공개 모델·세대: "+modelFamily,
        "문의 유형: "+clean("issue",claim.issue),
        "AI 처리: "+clean("outcome",claim.outcome),
        "문의 항목: "+(interests.length?interests.join(", "):"기타/미확인"),
        "해당 상담 질문 누적: "+count+"건",
        ...(needsConfirmation ? [
          "",
          "사장님께 확인할 내용:",
          clean("branch",claim.branch)+" · "+clean("device",claim.device)
            +" · "+modelFamily+" · "+clean("issue",claim.issue)+" 관련 "
            +(interests.length?interests.join(", "):"수리 가능 여부")
            +" 항목을 현재 아는 범위에서 확인해 주세요.",
          "정확한 모델이나 재고를 모른다면 미확인이라고 알려주세요.",
          "이 메시지에 텔레그램 '답장(Reply)'으로 답변할 수 있어요.",
          "답변은 매장 내부 확인 메모로만 기록되며 고객에게 자동 전달되지 않습니다.",
        ] : []),
        "상세 상담 내역: 홈페이지 AI Desk 관리자에서 확인",
        "",
        "※ 상담 원문·전화·이메일·고객 식별번호는 전송하지 않습니다.",
        ...(needsConfirmation ? [] : [
          "※ 이 메시지는 담당자 확인 요청이 아니며 답장을 고객에게 전달하지 않습니다.",
        ]),
      ].join("\n");
      // A reserved delivery is never sent twice on retry. Telegram result
      // uncertainty does not create a duplicate message or erase AI reply.
      const sent=await send(cfg.botToken,cfg.ownerId,text);
      if(!Number.isSafeInteger(sent?.message_id)||sent.message_id<=0)
        return {ok:false,code:"delivery_unconfirmed"};
      const confirmed=await rpc("confirm",{jobId,ownerChatId:cfg.ownerId,
        botMessageId:String(sent.message_id)},apiKey,"assistant_chat_owner_digest");
      return confirmed?.ok&&confirmed.status==="sent"
        ? {ok:true,status:"sent"}:{ok:false,code:"mapping_unconfirmed"};
    },
    async answerDigest({cfg,originalMessageId,replyMessageId,answer}){
      if(!cfg?.ownerId || !CHAT.test(cfg.ownerId) ||
          !Number.isSafeInteger(originalMessageId) ||
          !Number.isSafeInteger(replyMessageId) ||
          typeof answer!=="string" || !answer.trim() || answer.length>1800)
        return {ok:false,code:"invalid_request"};
      const stored=await rpc("answer",{
        ownerChatId:cfg.ownerId,
        botMessageId:String(originalMessageId),
        replyMessageId:String(replyMessageId),
        answer,
      },null,"assistant_chat_owner_digest_answer");
      if(stored?.ok && stored.status==="recorded" && !stored.deduplicated){
        try{
          await send(cfg.botToken,cfg.ownerId,
            "✅ 확인 내용을 매장 내부 메모로 저장했어. 원래 고객 상담방에는 자동으로 전달되지 않아. 확인된 내용은 추후 검증 후 별도 안내할 수 있어.",
            replyMessageId);
        }catch{/* Saved answer must remain immutable even if Telegram ack fails. */}
      }
      return stored;
    },
    async notify({reviewId,cfg,apiKey}) {
      if(!ID.test(reviewId||"")||!cfg.ownerId||!CHAT.test(cfg.ownerId))return {ok:false,code:"invalid_request"};
      const reserved=await rpc("reserve",{reviewId,ownerChatId:cfg.ownerId},apiKey);
      if(!reserved.ok)return {ok:false,code:"not_found"};
      if(reserved.status==="already_reserved")return {ok:true,status:"already_reserved"};
      if(reserved.status!=="reserved")return {ok:false,code:"storage_unavailable"};
      // At-most-once: a reserved record is written BEFORE Telegram delivery.
      // Failed/uncertain sends are never automatically retried (manual admin fallback).
      let message;
      try{message=buildOwnerReviewNotice(reserved);}catch{return {ok:false,code:"invalid_notice"};}
      const delivered=await send(cfg.botToken,cfg.ownerId,message);
      if(!Number.isSafeInteger(delivered?.message_id)||delivered.message_id<=0)
        return {ok:false,code:"delivery_unconfirmed"};
      const result=await rpc("confirm",{
        reviewId,ownerChatId:cfg.ownerId,botMessageId:String(delivered.message_id)
      },apiKey);
      return result.ok && result.status==="sent"
        ? {ok:true,status:"sent"}:{ok:false,code:"mapping_unconfirmed"};
    },
    async answer({cfg,originalMessageId,replyMessageId,answer}) {
      const result=await rpc("answer",{
        ownerChatId:cfg.ownerId,botMessageId:String(originalMessageId),
        replyMessageId:String(replyMessageId),answer,
      });
      if(result.ok && result.status==="answered" && !result.deduplicated){
        // Acknowledgement is best effort: a stored answer remains immutable.
        try {
          await send(cfg.botToken,cfg.ownerId,
            "✅ 담당자 답변 저장 완료. 원래 비공개 AI 상담방에서 확인할 수 있습니다. 고객의 실제 열람 여부는 확인되지 않았습니다.",
            replyMessageId);
        }catch{/* Do not retry the DB write or leak the customer text. */}
      }
      return result;
    },
  };
}
