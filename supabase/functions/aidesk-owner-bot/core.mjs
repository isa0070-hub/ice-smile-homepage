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
      !origin.text.startsWith('🔔 AI Desk 담당자 확인 요청\\n')) return null;
  const answer=m.text.trim();
  if (!answer || answer.length > 1800 || answer.startsWith('/') ||
      /[\\u0000-\\u0009\\u000b-\\u001f\\u007f]/.test(answer)) return null;
  return {
    ownerId: sender,
    originalMessageId: origin.message_id,
    replyMessageId: m.message_id,
    answer,
  };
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
export function createOwnerBotHandler({env,fetchImpl=fetch}) {
  return async function handle(request) {
    const cfg=getOwnerBotConfig(env);
    if(request.method==='GET')return json(200,{ok:true,phase:'owner_bot_setup',configured:Boolean(cfg),ownerBound:Boolean(cfg?.ownerId)});
    if(request.method!=='POST')return json(405,{ok:false});
    if(!cfg)return json(503,{ok:false,code:'not_configured'});
    if(!equalSecret(request.headers.get('x-telegram-bot-api-secret-token'),cfg.secret))return json(403,{ok:false});
    const update=await readSmallJson(request);
    if(!update)return json(400,{ok:false});
    const start=parseStartMessage(update,cfg.ownerId);
    if(!start)return json(200,{ok:true});
    const message=cfg.ownerId
      ? '✅ 아이스마일어게인 AI Desk 전용 봇 연결 확인. 담당자 문의 자동 연결은 아직 검증 단계이며 실제 고객 답변은 이 봇에서 아직 처리되지 않습니다.'
      : '🔐 AI Desk 봇 연결 준비 중. 본인의 텔레그램 숫자 사용자 ID: '+start.sender+'. 이 번호는 서버 담당자 설정에만 등록하세요. 현재 고객 문의는 연결되지 않았습니다.';
    try {
      const result=await fetchImpl('https://api.telegram.org/bot'+cfg.botToken+'/sendMessage',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:start.chatId,text:message,protect_content:true,link_preview_options:{is_disabled:true}}),
        signal:AbortSignal.timeout(8000),
      });
      const body=await result.json().catch(()=>null);
      return result.ok&&body?.ok===true?json(200,{ok:true}):json(503,{ok:false});
    }catch{return json(503,{ok:false});}
  };
}
