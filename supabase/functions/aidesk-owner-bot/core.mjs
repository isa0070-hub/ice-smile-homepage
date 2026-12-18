// Independent Telegram bot enrollment, no existing bot or customer-data access.
const BOT_TOKEN = /^([1-9][0-9]{4,19}):[A-Za-z0-9_-]{20,}$/;
const WEBHOOK_SECRET = /^[A-Za-z0-9_-]{32,256}$/;
const USER_ID = /^[1-9][0-9]{0,18}$/;
const HEADERS = {'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json = (status, value) => Response.json(value, {status,headers:HEADERS});
const MAX_BYTES = 8192;

export function getOwnerBotConfig(env) {
  const token=env.AI_DESK_OWNER_BOT_TOKEN, secret=env.AI_DESK_OWNER_WEBHOOK_SECRET;
  if(env.AI_DESK_OWNER_BOT_ENABLED!=='true'||!BOT_TOKEN.test(token||'')||!WEBHOOK_SECRET.test(secret||''))return null;
  const ownerId=env.AI_DESK_OWNER_TELEGRAM_USER_ID||'';
  if(ownerId&&!USER_ID.test(ownerId))return null;
  return {botToken:token,botId:BOT_TOKEN.exec(token)[1],secret,ownerId};
}
function equalSecret(a,b) {
  if(typeof a!=='string'||a.length!==b.length)return false;
  let diff=0;
  for(let i=0;i<b.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
export function parseStartMessage(update,ownerId='') {
  if(!update||typeof update!=='object'||Array.isArray(update))return null;
  const m=update.message;
  if(!m||m.chat?.type!=='private'||m.from?.is_bot!==false||m.chat.id!==m.from.id)return null;
  const sender=String(m.from.id??'');
  if(!USER_ID.test(sender)||(ownerId&&sender!==ownerId))return null;
  if(typeof m.text!=='string'||!/^\/start(?:@[A-Za-z0-9_]+)?(?:\s|$)/.test(m.text))return null;
  if(m.text.length>80||!Number.isSafeInteger(m.message_id))return null;
  return {chatId:sender,sender};
}
// Future reply transport contract. Not connected to a database or outgoing
// notifications yet: parsing alone must never write a customer response.
export function parseOwnerReply(update, cfg) {
  if (!cfg?.ownerId || !update || typeof update !== 'object' || Array.isArray(update)) return null;
  const m = update.message;
  const origin = m?.reply_to_message;
  if (!m || !origin || m.chat?.type !== 'private' ||
      m.from?.is_bot !== false || m.sender_chat || m.forward_origin ||
      m.is_automatic_forward || origin.from?.is_bot !== true) return null;
  const sender=String(m.from.id ?? '');
  if (sender !== cfg.ownerId || String(m.chat.id ?? '') !== sender ||
      String(origin.chat?.id ?? '') !== sender ||
      String(origin.from?.id ?? '') !== cfg.botId) return null;
  if (!Number.isSafeInteger(m.message_id) ||
      !Number.isSafeInteger(origin.message_id) ||
      origin.message_id <= 0 || m.message_id <= origin.message_id) return null;
  if (typeof m.text !== 'string' || typeof origin.text !== 'string' ||
      !origin.text.startsWith('🔔 AI Desk 담당자 확인 요청\n')) return null;
  const answer=m.text.trim();
  if (!answer || answer.length > 1800 || answer.startsWith('/') ||
      /[\u0000-\u0009\u000b-\u001f\u007f]/.test(answer)) return null;
  return {
    ownerId: sender,
    originalMessageId: origin.message_id,
    replyMessageId: m.message_id,
    answer,
  };
}


// Dedicated follow-up responses are keyed by the *bot's original message ID*,
// never by an unverified ticket number or the text of a customer message.
export function parseOwnerWebFollowupReply(update,cfg) {
  const m=update?.message, original=m?.reply_to_message;
  if(!cfg?.ownerId || !m || !original || m.from?.is_bot!==false ||
    m.sender_chat || m.forward_origin || m.is_automatic_forward ||
    m.chat?.type!=="private" || original.from?.is_bot!==true) return null;
  const sender=String(m.from?.id??"");
  if(sender!==cfg.ownerId || String(m.chat?.id??"")!==sender ||
    String(original.chat?.id??"")!==sender ||
    String(original.from?.id??"")!==cfg.botId) return null;
  if(!Number.isSafeInteger(m.message_id)||!Number.isSafeInteger(original.message_id) ||
    original.message_id<=0 || m.message_id<=original.message_id ||
    typeof original.text!=="string" ||
    !original.text.startsWith("🔔 AI Desk 홈페이지 재조회 요청\n") ||
    typeof m.text!=="string") return null;
  const answer=m.text.trim();
  if(!answer||answer.length>1600||answer.startsWith("/")||
     /[\u0000-\u001f\u007f]/.test(answer)) return null;
  return {originalMessageId:original.message_id,replyMessageId:m.message_id,answer};
}

// Separate from consented staff tickets. Only the verified owner's Reply to
// this bot's fixed-prefix, category-only shop question is eligible for an
// INTERNAL staff note, never an automatic customer reply.
export function parseOwnerDigestReply(update,cfg){
  if(!cfg?.ownerId || !update || typeof update!=="object" || Array.isArray(update))
    return null;
  const m=update.message,original=m?.reply_to_message;
  if(!m||!original||m.from?.is_bot!==false||m.sender_chat||m.forward_origin||
    m.is_automatic_forward||m.chat?.type!=="private"||original.from?.is_bot!==true)
    return null;
  const sender=String(m.from?.id??"");
  if(sender!==cfg.ownerId || String(m.chat?.id??"")!==sender ||
      String(original.chat?.id??"")!==sender ||
      String(original.from?.id??"")!==cfg.botId)return null;
  if(!Number.isSafeInteger(m.message_id)||!Number.isSafeInteger(original.message_id)||
      original.message_id<=0||m.message_id<=original.message_id)return null;
  if(typeof original.text!=="string"||
      !original.text.startsWith("❓ [AI Desk 사장님 확인 요청]\n") ||
      typeof m.text!=="string")return null;
  const answer=m.text.trim();
  if(!answer || answer.length>1800 || answer.startsWith("/") ||
      /[\u0000-\u0009\u000b-\u001f\u007f]/.test(answer))
    return null;
  return {originalMessageId:original.message_id,replyMessageId:m.message_id,answer};
}

export const OWNER_SMOKE_PROMPT = "🧪 [AI Desk 왕복 테스트]\n실제 고객 문의가 아닌 연결 검증 메시지입니다.\n이 메시지를 길게 눌러 '답장'을 선택하고 아래 문구를 정확히 보내 주세요.\n테스트 답변 확인\n이 테스트는 고객 상담·접수·담당자 답변 DB에 기록되지 않습니다.";
export const OWNER_SMOKE_ACK = "✅ [AI Desk 왕복 테스트 성공]\n사장님 계정의 답장을 새 봇이 정상적으로 수신했어.\n보낸 문구: 테스트 답변 확인\n실제 고객 상담방과 접수 DB에는 반영하지 않았어.";

// A deliberate owner-only test command. This function does not open a customer
// inquiry, consume a queue item or grant access to any other Telegram identity.
export function parseOwnerSmokeCommand(update, cfg) {
  const m=update?.message;
  if(!cfg?.ownerId || !m || m.from?.is_bot!==false ||
     m.sender_chat || m.forward_origin || m.is_automatic_forward ||
     m.chat?.type!=='private' ||
     String(m.from?.id??'')!==cfg.ownerId ||
     String(m.chat?.id??'')!==cfg.ownerId ||
     !Number.isSafeInteger(m.message_id)||m.message_id<=0 ||
     typeof m.text!=='string' ||
     !/^\/test(?:@ismileagain_aidesk_bot)?$/i.test(m.text)) return null;
  return {chatId:cfg.ownerId,replyTo:m.message_id};
}

// This tests Telegram's reply-to binding only; customer replies are handled
// by a separate gated workflow that is not activated by /test.
export function parseOwnerSmokeReply(update,cfg) {
  const m=update?.message,original=m?.reply_to_message;
  if(!cfg?.ownerId||!m||!original||m.from?.is_bot!==false||
     m.sender_chat||m.forward_origin||m.is_automatic_forward||
     m.chat?.type!=='private'||String(m.from?.id??'')!==cfg.ownerId||
     String(m.chat?.id??'')!==cfg.ownerId||
     String(original.chat?.id??'')!==cfg.ownerId||
     original.from?.is_bot!==true||
     String(original.from?.id??'')!==cfg.botId||
     !Number.isSafeInteger(m.message_id)||!Number.isSafeInteger(original.message_id)||
     original.message_id<=0||m.message_id<=original.message_id||
     original.text!==OWNER_SMOKE_PROMPT ||
     m.text!=='테스트 답변 확인')return null;
  return {chatId:cfg.ownerId,replyTo:m.message_id};
}

async function readSmallJson(request) {
  if(Number(request.headers.get('content-length')||0)>MAX_BYTES)return null;
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json'||!request.body)return null;
  const reader=request.body.getReader(),chunks=[];let size=0;
  try {
    for(;;) {
      const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>MAX_BYTES){await reader.cancel();return null;}
      chunks.push(value);
    }
    const data=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
  }catch{return null;}finally{reader.releaseLock();}
}
export function createOwnerBotHandler({env,fetchImpl=fetch,bridge=null}) {
  return async function handle(request) {
    const cfg=getOwnerBotConfig(env);
    if(request.method==='GET')return json(200,{ok:true,phase:'owner_bot_setup',configured:Boolean(cfg),ownerBound:Boolean(cfg?.ownerId)});
    if(request.method!=='POST')return json(405,{ok:false});
    if(!cfg)return json(503,{ok:false,code:'not_configured'});
    // Internal dispatch requires an independently authenticated private
    // service role. Telegram webhook input never qualifies as an internal call.
    if(request.headers.has('x-ismile-owner-bot-internal-key')){
      const serviceKey=bridge?.authenticate(request.headers.get('x-ismile-owner-bot-internal-key'));
      if(!serviceKey)return json(403,{ok:false,code:'forbidden'});
      if(!cfg.ownerId)return json(503,{ok:false,code:'owner_unbound'});
      const payload=await readSmallJson(request);
      if(!payload||typeof payload!=='object'||Array.isArray(payload))
        return json(400,{ok:false});
      const isReview=payload.kind==='notify' &&
        Object.keys(payload).sort().join(',')==='kind,reviewId' &&
        typeof payload.reviewId==='string';
      const isDigest=payload.kind==='chat_digest' &&
        Object.keys(payload).sort().join(',')==='jobId,kind' &&
        typeof payload.jobId==='string';
      // Intake notifications are distinct from linked owner-review replies.
      // The authenticated web server sends only consented, saved inquiries.
      const isIntake=payload.kind==='intake' &&
        Object.keys(payload).sort().join(',')==='kind,text' &&
        typeof payload.text==='string' &&
        payload.text.startsWith('🔔 AI Desk 신규 문의\n') &&
        payload.text.length>=30 && payload.text.length<=3900 &&
        !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(payload.text);
      const isWebFollowup=payload.kind==="web_followup" &&
        Object.keys(payload).sort().join(",")==="kind,ticketId" &&
        typeof payload.ticketId==="string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.ticketId);
      if(!isReview&&!isDigest&&!isIntake&&!isWebFollowup)return json(400,{ok:false});
      try{
        const dispatched=isReview
          ? await bridge.notify({reviewId:payload.reviewId,cfg,apiKey:serviceKey})
          : isDigest
            ? await bridge.notifyDigest?.({jobId:payload.jobId,cfg,apiKey:serviceKey})
            : isWebFollowup
              ? await bridge.notifyWebFollowup?.({ticketId:payload.ticketId,cfg,apiKey:serviceKey})
              : await bridge.notifyIntake?.({text:payload.text,cfg,apiKey:serviceKey});
        if(dispatched?.ok===true)return json(200,{ok:true,status:dispatched.status});
        return json(503,{ok:false,code:'notification_unconfirmed'});
      }catch{return json(503,{ok:false,code:'notification_unconfirmed'});}
    }
    if(!equalSecret(request.headers.get('x-telegram-bot-api-secret-token'),cfg.secret))return json(403,{ok:false});
    const update=await readSmallJson(request);
    if(!update)return json(400,{ok:false});
    const start=parseStartMessage(update,cfg.ownerId);
    const command=parseOwnerSmokeCommand(update,cfg);
    const reply=parseOwnerSmokeReply(update,cfg);
    if(!start&&!command&&!reply){
      const ownerReply=parseOwnerReply(update,cfg);
      const webReply=ownerReply ? null : parseOwnerWebFollowupReply(update,cfg);
      const digestReply=ownerReply||webReply ? null : parseOwnerDigestReply(update,cfg);
      if((!ownerReply&&!webReply&&!digestReply)||!bridge)return json(200,{ok:true});
      try{
        const accepted=ownerReply||webReply||digestReply;
        const stored=ownerReply ? await bridge.answer({
          cfg,originalMessageId:accepted.originalMessageId,
          replyMessageId:accepted.replyMessageId,answer:accepted.answer,
        }) : webReply ? await bridge.answerWebFollowup({
          cfg,originalMessageId:accepted.originalMessageId,
          replyMessageId:accepted.replyMessageId,answer:accepted.answer,
        }) : await bridge.answerDigest({
          cfg,originalMessageId:accepted.originalMessageId,
          replyMessageId:accepted.replyMessageId,answer:accepted.answer,
        });
        // A stale or unrelated reply must not be saved to another session.
        if(stored?.ok===true || stored?.code==='not_found'||stored?.code==='conflict')
          return json(200,{ok:true});
        return json(503,{ok:false});
      }catch{return json(503,{ok:false});}
    }
    const message=command ? OWNER_SMOKE_PROMPT : reply ? OWNER_SMOKE_ACK : cfg.ownerId
      ? '✅ 아이스마일어게인 AI Desk 전용 봇 연결 확인. 담당자 문의 자동 연결은 아직 검증 단계이며 실제 고객 답변은 이 봇에서 아직 처리되지 않습니다.'
      : '🔐 AI Desk 봇 연결 준비 중. 본인의 텔레그램 숫자 사용자 ID: '+start.sender+'. 이 번호는 서버 담당자 설정에만 등록하세요. 현재 고객 문의는 연결되지 않았습니다.';
    const chatId=command?.chatId||reply?.chatId||start.chatId;
    const replyTo=command?.replyTo||reply?.replyTo;
    try {
      const result=await fetchImpl('https://api.telegram.org/bot'+cfg.botToken+'/sendMessage',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          chat_id:chatId,text:message,protect_content:true,
          link_preview_options:{is_disabled:true},
          ...(replyTo?{reply_parameters:{message_id:replyTo}}:{}),
        }),
        signal:AbortSignal.timeout(8000),
      });
      const body=await result.json().catch(()=>null);
      return result.ok&&body?.ok===true?json(200,{ok:true}):json(503,{ok:false});
    }catch{return json(503,{ok:false});}
  };
}
