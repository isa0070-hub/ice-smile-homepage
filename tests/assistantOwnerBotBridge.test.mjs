import assert from "node:assert/strict";
import test from "node:test";
import {makeOwnerBotBridge,matchServiceKey,redactContact,buildOwnerReviewNotice} from "../supabase/functions/aidesk-owner-bot/bridge.mjs";
import {createOwnerBotHandler} from "../supabase/functions/aidesk-owner-bot/core.mjs";
import {notifyOwnerBotReview,ownerBotNotificationReady} from "../src/lib/assistantOwnerBotNotify.js";

const reviewId="cb7728aa-e04f-4892-89c1-7ea45b663aec";
const key="sb_secret_"+"z".repeat(45);
const token="12345678:"+"x".repeat(35);
const telegramSecret="test_bot_webhook_secret_012345678901234567890123";
const env={
  SUPABASE_URL:"https://lrgthpvydwpfjkczxwur.supabase.co",
  SUPABASE_SECRET_KEYS:JSON.stringify({default:key}),
  AI_DESK_OWNER_BOT_ENABLED:"true",
  AI_DESK_OWNER_BOT_TOKEN:token,
  AI_DESK_OWNER_WEBHOOK_SECRET:telegramSecret,
  AI_DESK_OWNER_TELEGRAM_USER_ID:"7253123",
};
const internal=(body,secret=key)=>new Request(
  "https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot",
  {method:"POST",headers:{"Content-Type":"application/json","x-ismile-owner-bot-internal-key":secret},body:JSON.stringify(body)}
);
const ownerReply=(text,fromId=7253123,originalId=44,originalText=null)=>new Request(
  "https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot",
  {method:"POST",headers:{"Content-Type":"application/json","x-telegram-bot-api-secret-token":telegramSecret},
   body:JSON.stringify({message:{
     message_id:47,from:{id:fromId,is_bot:false},chat:{id:fromId,type:"private"},
     text,reply_to_message:{
       message_id:originalId,chat:{id:7253123,type:"private"},
       from:{id:12345678,is_bot:true},
       text:originalText||buildOwnerReviewNotice({
         inquiryId:321,branch:"강변점",device:"iPhone",model:"15 Pro",question:"액정 교체 비용"
       }),
     }
   }})}
);

function syntheticStorage() {
  const recorded=[];
  let state="new";
  let storedAnswer="";
  const fixture={ok:true,status:"reserved",inquiryId:321,branch:"강변점",device:"iPhone",
      model:"15 Pro",question:"액정 파손. 010-1234-5678, person@example.com"};
  const fetchImpl=async (url,opts)=>{
    if(url.includes("/rest/v1/rpc/assistant_owner_bot_outbox")) {
      assert.equal(opts.headers.apikey,key);
      const body=JSON.parse(opts.body);
      recorded.push(["rpc",body.p_action,body.p_payload]);
      let answer;
      if(body.p_action==="reserve") {
        if(state==="new"){state="reserved";answer=fixture;}
        else answer={ok:true,status:"already_reserved"};
      } else if(body.p_action==="confirm") {
        assert.equal(body.p_payload.botMessageId,"44");state="sent";
        answer={ok:true,status:"sent"};
      } else if(body.p_action==="answer") {
        if(state==="sent") {
          assert.equal(body.p_payload.botMessageId,"44");
          assert.equal(body.p_payload.replyMessageId,"47");
          state="answered";storedAnswer=body.p_payload.answer;
          answer={ok:true,status:"answered",deduplicated:false};
        } else if(state==="answered"&&body.p_payload.answer===storedAnswer){
          answer={ok:true,status:"answered",deduplicated:true};
        } else answer={ok:false,code:"not_found"};
      } else assert.fail("unexpected RPC");
      return {ok:true,json:async()=>answer};
    }
    assert.match(url,/^https:\/\/api\.telegram\.org\/bot12345678:/);
    const sent=JSON.parse(opts.body);
    assert.equal(sent.chat_id,"7253123");
    assert.equal(sent.protect_content,true);
    recorded.push(["telegram",sent]);
    return {ok:true,json:async()=>({ok:true,result:{message_id:44}})};
  };
  return {recorded,fetchImpl};
}

test("owner dispatch requires explicit production approval; never sends contact details",async()=>{
  const bad={VERCEL_ENV:"production",ASSISTANT_CHAT_ENABLED:"true",ASSISTANT_OWNER_REVIEW_ENABLED:"true",
    ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:env.SUPABASE_URL,SUPABASE_SECRET_KEY:key};
  assert.equal(ownerBotNotificationReady(bad),false);
  let called=0;
  assert.equal(await notifyOwnerBotReview(reviewId,{env:bad,fetchImpl:()=>{called++;throw Error();}}),"disabled");
  assert.equal(called,0);
  assert.equal(ownerBotNotificationReady({...bad,VERCEL_ENV:"preview",ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"false"}),false);
  const good={...bad,VERCEL_ENV:"preview"};
  assert.equal(ownerBotNotificationReady(good),true);
  assert.equal(ownerBotNotificationReady({...bad,ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"true",ASSISTANT_PAID_MODEL_USAGE_APPROVED:"true"}),true);
  assert.equal(ownerBotNotificationReady({...bad,ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"false"}),false);
  const fetchImpl=async(url,options)=>{
    called++;
    assert.equal(url,"https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot");
    assert.equal(options.headers["x-ismile-owner-bot-internal-key"],key);
    assert.deepEqual(JSON.parse(options.body),{kind:"notify",reviewId});
    return {ok:true,json:async()=>({ok:true,status:"sent"})};
  };
  assert.equal(await notifyOwnerBotReview(reviewId,{env:good,fetchImpl}),"sent");
  assert.equal(called,1);
});
test("only the Supabase service key can authorize private bot dispatch",async()=>{
  const {recorded,fetchImpl}=syntheticStorage();
  const bridge=makeOwnerBotBridge({env,fetchImpl});
  const handler=createOwnerBotHandler({env,bridge});
  assert.equal(matchServiceKey("other",env),null);
  assert.equal(matchServiceKey(key,env),key);
  assert.equal((await handler(internal({kind:"notify",reviewId},"wrong"))).status,403);
  assert.equal((await handler(internal({kind:"notify",reviewId,phone:"010-0000-0000"}))).status,400);
  assert.equal(recorded.length,0);
  const first=await handler(internal({kind:"notify",reviewId}));
  assert.deepEqual(await first.json(),{ok:true,status:"sent"});
  assert.equal(recorded.filter(x=>x[0]==="telegram").length,1);
  const notice=recorded.find(x=>x[0]==="telegram")[1].text;
  assert.match(notice,/접수번호: 321/);
  assert.doesNotMatch(notice,/person@example\.com|010-1234-5678/);
  assert.match(notice,/\[이메일 비공개\]/);
  const duplicate=await handler(internal({kind:"notify",reviewId}));
  assert.deepEqual(await duplicate.json(),{ok:true,status:"already_reserved"});
  assert.equal(recorded.filter(x=>x[0]==="telegram").length,1);
});
test("verified owner replying to exact Telegram notice stores one private answer",async()=>{
  const {recorded,fetchImpl}=syntheticStorage();
  const bridge=makeOwnerBotBridge({env,fetchImpl});
  const handler=createOwnerBotHandler({env,bridge});
  await handler(internal({kind:"notify",reviewId}));
  const bad=await handler(ownerReply("확인 완료",9999999));
  assert.equal(bad.status,200);
  const forged=await handler(ownerReply("확인 완료",7253123,55));
  assert.equal(forged.status,200);
  const valid=await handler(ownerReply("액정 교체가 가능하며 정확한 가격은 확인 중입니다."));
  assert.deepEqual(await valid.json(),{ok:true});
  assert.equal(recorded.filter(x=>x[0]==="rpc"&&x[1]==="answer").length,1);
  const ack=recorded.filter(x=>x[0]==="telegram").at(-1)[1].text;
  assert.match(ack,/담당자 답변 저장 완료/);
  await handler(ownerReply("액정 교체가 가능하며 정확한 가격은 확인 중입니다."));
  assert.equal(recorded.filter(x=>x[0]==="telegram").length,2,"replay must not send duplicate acknowledgement");
});
test("PII redaction does not remove the repair question",()=>{
  assert.equal(redactContact("아이폰13, 010-1234-5678, a@b.com"),"아이폰13, [연락처 비공개], [이메일 비공개]");
  assert.ok(buildOwnerReviewNotice({inquiryId:321,question:"액정 가격?"}).includes("액정 가격?"));
});

test("new AI Desk consented intake dispatches only to the dedicated owner 1:1 bot", async () => {
  const outgoing=[];
  const bridge=makeOwnerBotBridge({env,fetchImpl:async(url,opts)=>{
    outgoing.push({url,body:JSON.parse(opts.body)});
    return {ok:true,json:async()=>({ok:true,result:{message_id:312}})};
  }});
  const handler=createOwnerBotHandler({env,bridge});
  const testText="🔔 AI Desk 신규 문의\n테스트: 아이폰 액정 파손\n요청 회신 이메일: shop@example.com";
  for(const invalid of [
    {kind:"intake",text:testText, extra:1},
    {kind:"intake",text:"가짜 알림"},
    {kind:"intake",text:testText+"\u0000"},
  ]) assert.equal((await handler(internal(invalid))).status,400);
  assert.equal((await handler(internal({kind:"intake",text:testText},"wrong-key"))).status,403);
  assert.equal(outgoing.length,0);
  const response=await handler(internal({kind:"intake",text:testText}));
  assert.deepEqual(await response.json(),{ok:true,status:"sent"});
  assert.equal(outgoing.length,1);
  assert.match(outgoing[0].url,/^https:\/\/api\.telegram\.org\/bot12345678:/);
  assert.equal(outgoing[0].body.chat_id,"7253123");
  assert.equal(outgoing[0].body.text,testText);
  assert.equal(outgoing[0].body.protect_content,true);
  assert.equal(outgoing[0].body.reply_parameters,undefined);
});
