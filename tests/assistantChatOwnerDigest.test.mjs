
import assert from "node:assert/strict";
import test from "node:test";
import {makeOwnerBotBridge} from "../supabase/functions/aidesk-owner-bot/bridge.mjs";
import {createOwnerBotHandler,parseOwnerReply} from "../supabase/functions/aidesk-owner-bot/core.mjs";
import {notifyOwnerBotChatDigest} from "../src/lib/assistantOwnerBotNotify.js";

const jobId="2a621e33-6d22-4d5c-89ef-cf847be26110";
const serverKey="sb_secret_"+"K".repeat(36);
const botToken="12345678:"+"u".repeat(35);
const env={
  SUPABASE_URL:"https://lrgthpvydwpfjkczxwur.supabase.co",
  SUPABASE_SECRET_KEYS:JSON.stringify({default:serverKey}),
  AI_DESK_OWNER_BOT_ENABLED:"true",
  AI_DESK_OWNER_BOT_TOKEN:botToken,
  AI_DESK_OWNER_WEBHOOK_SECRET:"example-webhook-secret-abcdefghijklmnopqrstuvwxyz0123456",
  AI_DESK_OWNER_TELEGRAM_USER_ID:"81234567",
};
const request=(kind="chat_digest",id=jobId,key=serverKey)=>new Request(env.SUPABASE_URL+"/functions/v1/aidesk-owner-bot",{
  method:"POST",headers:{"Content-Type":"application/json","x-ismile-owner-bot-internal-key":key},
  body:JSON.stringify(kind==="chat_digest"?{kind,jobId:id}:{kind,reviewId:id}),
});
test("server only sends job ID, never customer or AI content, and never in production",async()=>{
  const e={VERCEL_ENV:"preview",ASSISTANT_CHAT_ENABLED:"true",
    ASSISTANT_OWNER_REVIEW_ENABLED:"true",ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"true",
    NEXT_PUBLIC_SUPABASE_URL:env.SUPABASE_URL,SUPABASE_SECRET_KEY:serverKey};
  let calls=0;
  assert.equal(await notifyOwnerBotChatDigest(jobId,{env:{...e,VERCEL_ENV:"production"},
      fetchImpl:()=>{calls++;throw Error("not allowed");}}),"disabled");
  assert.equal(await notifyOwnerBotChatDigest(jobId,{env:{...e,ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"false"},
      fetchImpl:()=>{calls++;throw Error("not allowed");}}),"disabled");
  assert.equal(calls,0);
  const result=await notifyOwnerBotChatDigest(jobId,{env:e,
    fetchImpl:async(url,options)=>{
      calls++;assert.equal(url,env.SUPABASE_URL+"/functions/v1/aidesk-owner-bot");
      assert.equal(options.headers["x-ismile-owner-bot-internal-key"],serverKey);
      assert.deepEqual(JSON.parse(options.body),{kind:"chat_digest",jobId});
      assert.equal(options.body.includes("010-"),false);
      return {ok:true,json:async()=>({ok:true,status:"sent"})};
    }});
  assert.equal(result,"sent");assert.equal(calls,1);
});
test("new bot forwards only fixed labels and no chat text or phone/email",async()=>{
  const sent=[];let state=0;const rpcActions=[];
  const fetchImpl=async(url,init)=>{
    const body=JSON.parse(init.body);
    if(url.endsWith("/rest/v1/rpc/assistant_chat_owner_digest")){
      rpcActions.push(body.p_action);
      assert.equal(init.headers.apikey,serverKey);
      let payload;
      if(body.p_action==="reserve"){
        payload=state?{ok:true,status:"already_reserved"}:{
          ok:true,status:"reserved",branch:"강변점",device:"레노버",
          issue:"화면/액정",outcome:"매장 확인 필요",questions:["비용","부품/재고"],
          turn:2,
          customerText:"홍길동 010-1212-3434 hello@example.com",
          sessionId:"should-never-be-sent",
        };
        if(!state)state=1;
      } else {
        assert.equal(body.p_action,"confirm");
        assert.equal(body.p_payload.botMessageId,"76");
        payload={ok:true,status:"sent"};
      }
      return {ok:true,json:async()=>payload};
    }
    assert.match(url,/^https:\/\/api\.telegram\.org\/bot12345678:/);
    sent.push(body);
    return {ok:true,json:async()=>({ok:true,result:{message_id:76}})};
  };
  const bridge=makeOwnerBotBridge({env,fetchImpl});
  const handler=createOwnerBotHandler({env,bridge});
  assert.equal((await handler(request("chat_digest",jobId,"wrong"))).status,403);
  assert.equal(sent.length,0);
  assert.deepEqual(await (await handler(request())).json(),{ok:true,status:"sent"});
  assert.equal(sent.length,1);
  const notice=sent[0].text;
  assert.match(notice,/레노버/);
  assert.match(notice,/화면\/액정/);
  assert.match(notice,/AI 처리: 매장 확인 필요/);
  assert.match(notice,/누적: 2건/);
  for(const forbidden of ["홍길동","010-1212-3434","hello@example.com","should-never-be-sent"]){
    assert.equal(notice.includes(forbidden),false);
  }
  assert.equal(sent[0].chat_id,env.AI_DESK_OWNER_TELEGRAM_USER_ID);
  assert.equal(sent[0].protect_content,true);
  assert.deepEqual(await (await handler(request())).json(),{ok:true,status:"already_reserved"});
  assert.equal(sent.length,1);
  assert.deepEqual(rpcActions,["reserve","confirm","reserve"]);
});
test("unrecognized server-generated labels are never forwarded into Telegram",async()=>{
  const sent=[];
  const bridge=makeOwnerBotBridge({env,fetchImpl:async(url,options)=>{
    const b=JSON.parse(options.body);
    if(url.includes("/rpc/"))return {ok:true,json:async()=>b.p_action==="reserve"
      ? {ok:true,status:"reserved",branch:"홍길동/서울 010-1111-2222",device:"SECRET",issue:"hello@example.com",outcome:"PII",questions:["email@example.com"],turn:9999}
      : {ok:true,status:"sent"}};
    sent.push(b.text);return {ok:true,json:async()=>({ok:true,result:{message_id:23}})};
  }});
  assert.equal((await createOwnerBotHandler({env,bridge})(request())).status,200);
  assert.equal(sent.length,1);
  for(const secret of ["홍길동","010-1111-2222","hello@example.com","SECRET","PII","email@example.com"]){
    assert.equal(sent[0].includes(secret),false);
  }
});
test("digest Telegram replies cannot be misinterpreted as approved customer answers",()=>{
  const msg={message:{message_id:18,chat:{id:81234567,type:"private"},from:{id:81234567,is_bot:false},
    text:"비용은 5만원입니다.",reply_to_message:{
      message_id:15,chat:{id:81234567,type:"private"},from:{id:12345678,is_bot:true},
      text:"📋 [AI Desk 상담 결과 자동 요약]\n기기 분류: 레노버",
    }}};
  assert.equal(parseOwnerReply(msg,{ownerId:"81234567",botId:"12345678"}),null);
});
