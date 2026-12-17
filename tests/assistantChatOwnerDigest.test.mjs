
import assert from "node:assert/strict";
import test from "node:test";
import {makeOwnerBotBridge} from "../supabase/functions/aidesk-owner-bot/bridge.mjs";
import {createOwnerBotHandler,parseOwnerReply,parseOwnerDigestReply} from "../supabase/functions/aidesk-owner-bot/core.mjs";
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
test("server sends only job ID; production digest needs two independent opt-ins",async()=>{
  const e={VERCEL_ENV:"preview",ASSISTANT_CHAT_ENABLED:"true",
    ASSISTANT_OWNER_REVIEW_ENABLED:"true",ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"true",
    NEXT_PUBLIC_SUPABASE_URL:env.SUPABASE_URL,SUPABASE_SECRET_KEY:serverKey};
  let calls=0;
  assert.equal(await notifyOwnerBotChatDigest(jobId,{env:{...e,VERCEL_ENV:"production"},
      fetchImpl:()=>{calls++;throw Error("not allowed");}}),"disabled");
  assert.equal(await notifyOwnerBotChatDigest(jobId,{env:{...e,ASSISTANT_CHAT_DIGEST_ENABLED:"false"},
      fetchImpl:()=>{calls++;throw Error("not allowed");}}),"disabled");
  assert.equal(await notifyOwnerBotChatDigest(jobId,{env:{...e,VERCEL_ENV:"production",ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"true"},
      fetchImpl:()=>{calls++;throw Error("not allowed without digest flag");}}),"disabled");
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
          issue:"화면/액정",modelFamily:"ThinkPad X1 Carbon 14세대",outcome:"매장 확인 필요",questions:["비용","부품/재고"],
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
  assert.match(notice,/공개 모델·세대: ThinkPad X1 Carbon 14세대/);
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
      ? {ok:true,status:"reserved",branch:"홍길동/서울 010-1111-2222",device:"SECRET",modelFamily:"홍길동 010-1111-2222",issue:"hello@example.com",outcome:"PII",questions:["email@example.com"],turn:9999}
      : {ok:true,status:"sent"}};
    sent.push(b.text);return {ok:true,json:async()=>({ok:true,result:{message_id:23}})};
  }});
  assert.equal((await createOwnerBotHandler({env,bridge})(request())).status,200);
  assert.equal(sent.length,1);
  assert.match(sent[0],/공개 모델·세대: 미확인/);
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

test("unresolved AI Desk digest asks shop owner a sanitized business question, never raw customer text",async()=>{
  let text="";
  const bridge=makeOwnerBotBridge({env,fetchImpl:async(url,options)=>{
    const data=JSON.parse(options.body);
    if(url.includes("/rpc/"))return {ok:true,json:async()=>data.p_action==="reserve"?
      {ok:true,status:"reserved",branch:"강변점",device:"레노버",
       issue:"화면/액정",modelFamily:"ThinkPad X1 Carbon 14세대",outcome:"매장 확인 필요",
       questions:["비용","부품/재고","소요 시간"],turn:1,
       customerName:"홍길동",phone:"010-1111-2222",question:"개인 비밀번호 abc@def.com"}
      :{ok:true,status:"sent"}};
    text=data.text;
    return {ok:true,json:async()=>({ok:true,result:{message_id:56}})};
  }});
  const answer=await createOwnerBotHandler({env,bridge})(request());
  assert.equal(answer.status,200);
  assert.match(text,/^❓ \[AI Desk 사장님 확인 요청\]/);
  assert.match(text,/강변점 · 레노버 · ThinkPad X1 Carbon 14세대 · 화면\/액정 관련 비용, 부품\/재고, 소요 시간 항목을/);
  assert.match(text,/답장\(Reply\)/);
  assert.match(text,/고객에게 자동 전달되지 않습니다/);
  for(const secret of ["홍길동","010-1111-2222","abc@def.com"])assert.equal(text.includes(secret),false);
});
test("verified owner Telegram Reply to anonymized question saves internal note once, never customer reply",async()=>{
  const traffic=[];
  let answered=false;
  const bridge=makeOwnerBotBridge({env,fetchImpl:async(url,options)=>{
    const data=JSON.parse(options.body);
    if(url.includes("/rpc/assistant_chat_owner_digest_answer")){
      assert.equal(data.p_action,"answer");
      assert.equal(data.p_payload.ownerChatId,"81234567");
      assert.equal(data.p_payload.botMessageId,"40");
      assert.equal(data.p_payload.replyMessageId,"41");
      assert.equal(data.p_payload.answer,"레노버 정확한 MTM 번호가 필요해요.");
      traffic.push("record");
      const already=answered;answered=true;
      return {ok:true,json:async()=>({ok:true,status:"recorded",deduplicated:already})};
    }
    traffic.push("telegram");
    assert.equal(data.chat_id,"81234567");
    assert.match(data.text,/내부 메모/);
    assert.match(data.text,/고객 상담방에는 자동으로 전달되지 않아/);
    return {ok:true,json:async()=>({ok:true,result:{message_id:42}})};
  }});
  const original="❓ [AI Desk 사장님 확인 요청]\n기기 분류: 레노버\n매장 확인 필요";
  const update={message:{message_id:41,from:{id:81234567,is_bot:false},
    chat:{id:81234567,type:"private"},text:"레노버 정확한 MTM 번호가 필요해요.",
    reply_to_message:{message_id:40,from:{id:12345678,is_bot:true},
      chat:{id:81234567,type:"private"},text:original}
  }};
  const event=new Request(env.SUPABASE_URL+"/functions/v1/aidesk-owner-bot",{
    method:"POST",headers:{"Content-Type":"application/json",
      "x-telegram-bot-api-secret-token":env.AI_DESK_OWNER_WEBHOOK_SECRET},
    body:JSON.stringify(update)
  });
  assert.ok(parseOwnerDigestReply(update,{ownerId:"81234567",botId:"12345678"}));
  assert.equal(parseOwnerReply(update,{ownerId:"81234567",botId:"12345678"}),null);
  const replayEvent=event.clone();
  let response=await createOwnerBotHandler({env,bridge})(event);
  assert.equal(response.status,200);
  assert.deepEqual(traffic,["record","telegram"]);
  response=await createOwnerBotHandler({env,bridge})(replayEvent);
  assert.equal(response.status,200);
  assert.deepEqual(traffic,["record","telegram","record"],"replayed answer does not send duplicate owner ack");
  const other={...update,message:{...update.message,from:{id:81234568,is_bot:false}}};
  assert.equal(parseOwnerDigestReply(other,{ownerId:"81234567",botId:"12345678"}),null);
  const forged={...update,message:{...update.message,
    reply_to_message:{...update.message.reply_to_message,from:{id:12121212,is_bot:true}}}};
  assert.equal(parseOwnerDigestReply(forged,{ownerId:"81234567",botId:"12345678"}),null);
  const invalid={...update,message:{...update.message,text:"abc"+String.fromCharCode(0)+"def"}};
  assert.equal(parseOwnerDigestReply(invalid,{ownerId:"81234567",botId:"12345678"}),null);
});
