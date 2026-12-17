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
  async function rpc(action,payload,matchedKey=null) {
    const key=getRpcKey(env,matchedKey);
    if(!key)throw Error("service_key_unavailable");
    const headers={"Content-Type":"application/json",apikey:key};
    if(!key.startsWith("sb_secret_"))headers.Authorization="Bearer "+key;
    const response=await fetchImpl(base.replace(/\/$/,"")+"/rest/v1/rpc/assistant_owner_bot_outbox",{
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
  return {
    authenticate(key) { return matchServiceKey(key,env); },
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
