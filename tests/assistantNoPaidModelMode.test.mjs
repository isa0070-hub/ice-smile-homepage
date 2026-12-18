import assert from "node:assert/strict";
import test from "node:test";
import { productionPublicGuideOnly,paidModelUseApproved } from "../src/lib/assistantBillingMode.js";
import { createAssistantChatHandlers } from "../src/lib/assistantChat.js";
import { assistantLaunchAllowed,ownerBotNotificationReady,chatDigestReady } from "../src/lib/assistantOwnerBotNotify.js";
import { getAssistantAnswer } from "../src/lib/assistantGuide.js";

const base = {
  VERCEL_ENV:"production",
  ASSISTANT_CHAT_ENABLED:"true",
  ASSISTANT_CHAT_WORKER_TOKEN:"ab".repeat(32),
  ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"true",
  NEXT_PUBLIC_SUPABASE_URL:"https://lrgthpvydwpfjkczxwur.supabase.co",
  SUPABASE_SECRET_KEY:"sb_secret_"+"x".repeat(40),
  ASSISTANT_OWNER_REVIEW_ENABLED:"true",
  ASSISTANT_OWNER_BOT_DISPATCH_ENABLED:"true",
  ASSISTANT_CHAT_DIGEST_ENABLED:"true",
};
function handler(env,store) {
  return createAssistantChatHandlers({env,store,
    resolveReference:async()=>null,buildKnowledge:async()=>({}),policy:{}});
}
const get=new Request("https://www.ismileagain.co.kr/api/assistant-chat/status");
const post=new Request("https://www.ismileagain.co.kr/api/assistant-chat/sessions",{
  method:"POST",headers:{"content-type":"application/json"},
  body:JSON.stringify({privacyConsent:true,branch:"gangbyeon"}),
});

test("Production is guide-only by default even if legacy launch, token and worker flags are enabled",async()=>{
  const env={...base};
  assert.equal(productionPublicGuideOnly(env),true);
  assert.equal(paidModelUseApproved(env),false);
  assert.equal(assistantLaunchAllowed(env),false);
  assert.equal(ownerBotNotificationReady(env),false);
  assert.equal(chatDigestReady(env),false);
  let calls=0;
  const h=handler(env,async()=>{calls++;return {ok:true,available:true};});
  const status=await (await h.status(get)).json();
  assert.equal(status.available,false);
  assert.equal(status.reason,"not_configured");
  const session=await h.create(post);
  assert.equal(session.status,503);
  assert.equal(calls,0);
});

test("Only exact explicit approval plus existing launch flag can enable Production paid chat",async()=>{
  const env={...base,ASSISTANT_PAID_MODEL_USAGE_APPROVED:"true"};
  assert.equal(productionPublicGuideOnly(env),false);
  assert.equal(assistantLaunchAllowed(env),true);
  let calls=0;
  const h=handler(env,async()=>{calls++;return {ok:true,available:true}});
  assert.equal((await (await h.status(get)).json()).available,true);
  assert.equal(calls,1);
  for(const value of ["false","TRUE","1",""]) {
    assert.equal(productionPublicGuideOnly({...env,ASSISTANT_PAID_MODEL_USAGE_APPROVED:value}),true);
  }
  assert.equal(assistantLaunchAllowed({...env,ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"false"}),false);
});

test("Preview test conversation behavior remains unchanged by the Production cost lock",async()=>{
  const env={...base,VERCEL_ENV:"preview",
    ASSISTANT_PAID_MODEL_USAGE_APPROVED:undefined,
    ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"false"};
  assert.equal(productionPublicGuideOnly(env),false);
  assert.equal(paidModelUseApproved(env),true);
  assert.equal(assistantLaunchAllowed(env),true);
  let calls=0;
  const h=handler(env,async()=>{calls++;return {ok:true,available:true}});
  assert.equal((await (await h.status(get)).json()).available,true);
  assert.equal(calls,1);
});

test("Public repair FAQ answers deterministically without any model, price or stock lookup",()=>{
  const answer=getAssistantAnswer({question:"강변점 영업시간",branchSlug:"gangbyeon"});
  assert.ok(answer.answer.includes("강변"));
  assert.equal(answer.match,"related");
  assert.ok(Array.isArray(answer.links));
  const uncertain=getAssistantAnswer({question:"아이폰 15 프로 수리비 정확히 얼마야?",branchSlug:"gangbyeon"});
  assert.equal(uncertain.needsConfirmation,true);
  assert.ok(uncertain.answer.includes("확정하지 않습니다"));
});
