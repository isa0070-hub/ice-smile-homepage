import assert from "node:assert/strict";
import test from "node:test";
import {createAssistantChatHandlers} from "../src/lib/assistantChat.js";
import {assistantLaunchAllowed,ownerBotNotificationReady,chatDigestReady} from "../src/lib/assistantOwnerBotNotify.js";

const key="sb_secret_"+"x".repeat(40);
const base={
  VERCEL_ENV:"production",ASSISTANT_CHAT_ENABLED:"true",
  ASSISTANT_PAID_MODEL_USAGE_APPROVED:"true",
  ASSISTANT_CHAT_WORKER_TOKEN:"ab".repeat(32),
  NEXT_PUBLIC_SUPABASE_URL:"https://lrgthpvydwpfjkczxwur.supabase.co",
  SUPABASE_SECRET_KEY:key,
  ASSISTANT_OWNER_REVIEW_ENABLED:"true",
  ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"true",
  ASSISTANT_CHAT_DIGEST_ENABLED:"true",
};
const req=new Request("https://www.ismileagain.co.kr/api/assistant-chat/status");

function chat(env,store){
  return createAssistantChatHandlers({
    env,store,resolveReference:async()=>null,
    buildKnowledge:async()=>({}),policy:{},newId:()=>crypto.randomUUID(),
  });
}
test("production requires explicit launch marker before any DB call",async()=>{
  const env={...base};
  assert.equal(assistantLaunchAllowed(env),false);
  assert.equal(ownerBotNotificationReady(env),false);
  assert.equal(chatDigestReady(env),false);
  let calls=0;
  const h=chat(env,async()=>{calls++;return {ok:true,available:true};});
  const response=await h.status(req);
  const data=await response.json();
  assert.equal(data.available,false);
  assert.equal(data.reason,"not_configured");
  assert.equal(calls,0);
});
test("production chat, owner alert and digest become eligible only with their distinct opt-ins",async()=>{
  const env={...base,ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"true"};
  assert.equal(assistantLaunchAllowed(env),true);
  assert.equal(ownerBotNotificationReady(env),true);
  assert.equal(chatDigestReady(env),true);
  assert.equal(ownerBotNotificationReady({...env,ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"false"}),false);
  assert.equal(chatDigestReady({...env,ASSISTANT_CHAT_DIGEST_ENABLED:"false"}),false);
  assert.equal(assistantLaunchAllowed({...env,VERCEL_ENV:"development"}),false);
  let called=0;
  const h=chat(env,async()=>{called++;return {ok:true,available:true};});
  const data=await (await h.status(req)).json();
  assert.equal(data.available,true);
  assert.equal(called,1);
});
test("Preview remains unaffected by the production go-live marker",()=>{
  const env={...base,VERCEL_ENV:"preview",ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"false"};
  assert.equal(assistantLaunchAllowed(env),true);
  assert.equal(ownerBotNotificationReady(env),true);
  assert.equal(chatDigestReady({...env,ASSISTANT_CHAT_DIGEST_ENABLED:"false"}),false);
  assert.equal(chatDigestReady({...env,ASSISTANT_CHAT_DIGEST_ENABLED:undefined}),true);
});
