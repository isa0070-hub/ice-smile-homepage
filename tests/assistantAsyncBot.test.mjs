import assert from "node:assert/strict";
import test from "node:test";
import {makeOwnerBotBridge} from "../supabase/functions/aidesk-owner-bot/bridge.mjs";
import {createOwnerBotHandler,parseOwnerWebFollowupReply} from "../supabase/functions/aidesk-owner-bot/core.mjs";
const key="sb_secret_"+"x".repeat(40),token="12345678:"+"a".repeat(35);
const ticketId="83485278-b8dc-4ad5-8a2b-9ca6140410e7";
const env={SUPABASE_URL:"https://lrgthpvydwpfjkczxwur.supabase.co",
  SUPABASE_SECRET_KEYS:JSON.stringify({default:key}),AI_DESK_OWNER_BOT_ENABLED:"true",
  AI_DESK_OWNER_BOT_TOKEN:token,AI_DESK_OWNER_WEBHOOK_SECRET:"bot_secret_123456789012345678901234567890",
  AI_DESK_OWNER_TELEGRAM_USER_ID:"7253123"};
const api=(payload,secret=key)=>new Request(env.SUPABASE_URL+"/functions/v1/aidesk-owner-bot",{
 method:"POST",headers:{"Content-Type":"application/json","x-ismile-owner-bot-internal-key":secret},
 body:JSON.stringify(payload)});
const telegramMessage=(answer="확인 결과: 비용은 아직 미확정입니다.")=>({
 message:{message_id:102,from:{id:7253123,is_bot:false},chat:{id:7253123,type:"private"},text:answer,
   reply_to_message:{message_id:101,chat:{id:7253123,type:"private"},
     from:{id:12345678,is_bot:true},text:"🔔 AI Desk 홈페이지 재조회 요청\n문의 식별자: "+ticketId}}
});
test("web callback identity requires original bot message and verified private owner reply",()=>{
 const cfg={ownerId:"7253123",botId:"12345678"};
 const valid=parseOwnerWebFollowupReply(telegramMessage(),cfg);
 assert.equal(valid.originalMessageId,101);
 const forged=telegramMessage();forged.message.reply_to_message.from.id=123;
 assert.equal(parseOwnerWebFollowupReply(forged,cfg),null);
 const other=telegramMessage();other.message.chat.id=998;
 assert.equal(parseOwnerWebFollowupReply(other,cfg),null);
 const bad=telegramMessage("/owner");
 assert.equal(parseOwnerWebFollowupReply(bad,cfg),null);
});
test("owner bot links only reserved ticket message, then saves one reply in private DB",async()=>{
 const calls=[];let state="pending";let original=0;
 const fetchImpl=async(url,init)=>{
   const body=JSON.parse(init.body||"{}");
   if(url.includes("/rest/v1/assistant_async_followups")){
     calls.push({type:"db",method:init.method,url,body});
     if(url.includes("notification_state=eq.pending")){
       state="reserved";
       return {ok:true,json:async()=>[{id:ticketId,branch:"seolleung",device:"iPhone",model:"15 Pro",question:"액정 비용은?"}]};
     }
     if(url.includes("notification_state=eq.reserved")){
       state="sent";return {ok:true,json:async()=>[{id:ticketId}]};
     }
     if(url.includes("telegram_message_id=eq.101")){
       state="answered";return {ok:true,json:async()=>[{id:ticketId}]};
     }
     return {ok:true,json:async()=>([])};
   }
   assert.match(url,/api\.telegram\.org\/bot12345678:/);
   calls.push({type:"telegram",body});
   original++;
   return {ok:true,json:async()=>({ok:true,result:{message_id:101}})};
 };
 const bridge=makeOwnerBotBridge({env,fetchImpl});
 const handle=createOwnerBotHandler({env,bridge});
 const block=await handle(api({kind:"web_followup",ticketId},"bad"));
 assert.equal(block.status,403);assert.equal(calls.length,0);
 const bad=await handle(api({kind:"web_followup",ticketId,contact:"hello"}));
 assert.equal(bad.status,400);assert.equal(calls.length,0);
 const issued=await handle(api({kind:"web_followup",ticketId}));
 assert.deepEqual(await issued.json(),{ok:true,status:"sent"});
 assert.equal(state,"sent");
 const notice=calls.find(v=>v.type==="telegram").body.text;
 assert.match(notice,/홈페이지 재조회 요청/);
 assert.match(notice,/이 알림에 '답장\(Reply\)'/);
 assert.equal(calls.filter(x=>x.type==="telegram").length,1);
 const update=telegramMessage();
 const req=new Request(env.SUPABASE_URL+"/functions/v1/aidesk-owner-bot",{
   method:"POST",headers:{"Content-Type":"application/json","x-telegram-bot-api-secret-token":env.AI_DESK_OWNER_WEBHOOK_SECRET},
   body:JSON.stringify(update)
 });
 const answer=await handle(req);
 assert.equal(answer.status,200);
 assert.equal(state,"answered");
 const patch=calls.find(x=>x.type==="db"&&x.url.includes("telegram_message_id=eq.101"));
 assert.equal(patch.body.status,"answered");
 assert.match(patch.body.answer,/미확정/);
});
