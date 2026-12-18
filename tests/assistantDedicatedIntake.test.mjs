import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { buildDedicatedIntakeMessage, dedicatedIntakeReady, sendDedicatedIntakeNotice, sendDedicatedBotNotice } from "../src/lib/assistantDedicatedIntake.js";

const key="sb_secret_"+"x".repeat(45);
const env={VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://lrgthpvydwpfjkczxwur.supabase.co",SUPABASE_SECRET_KEY:key};
const example={customer_name:"내부 테스트",phone:"02-3424-5295",preferred_branch:"강변점",device:"iPhone",model:"미확인",symptom:"아이폰 액정 파손 수리 가능 여부",memo:"내부 테스트: 실제 고객 문의 아님",reply_to_email:"ninja600cc@naver.com"};

test("AI Desk intake message includes consented reply email and protects existing legacy bot routing",()=>{
  const text=buildDedicatedIntakeMessage(example,12);
  assert.ok(text.startsWith("🔔 AI Desk 신규 문의\n"));
  assert.match(text,/요청 회신 이메일: ninja600cc@naver.com/);
  assert.match(text,/강변점/);
  assert.match(text,/아이폰 액정/);
  assert.match(text,/관리자 온라인 접수/);
  assert.ok(text.length<=3900);
  const route=readFileSync(new URL("../src/app/api/online-inquiries/route.js",import.meta.url),"utf8");
  assert.match(route,/validation\.aiDeskIntake[\s\S]*?sendDedicatedIntakeNotice\(notification, insertion\.id\)/);
  assert.match(route,/sendTelegramInquiryAlert\(validation\.telegramConsent \? notification : null, insertion\.id\)/);
});

test("dedicated bot is rejected when unavailable; cannot silently fall back to old bot",async()=>{
  assert.equal(dedicatedIntakeReady(env),true);
  for(const bad of [
    {...env,VERCEL_ENV:"development"},
    {...env,SUPABASE_SECRET_KEY:""},
    {...env,NEXT_PUBLIC_SUPABASE_URL:"https://wrong.supabase.co"},
  ]){
    assert.equal(dedicatedIntakeReady(bad),false);
    await assert.rejects(sendDedicatedIntakeNotice(example,12,{env:bad,fetchImpl:()=>assert.fail("unexpected network")}));
  }
});

test("consented new-desk delivery uses only the Supabase independent-bot endpoint",async()=>{
  const calls=[];
  const fetchImpl=async(url,init)=>{calls.push({url,init});return {ok:true,json:async()=>({ok:true,status:"sent"})};};
  assert.equal(await sendDedicatedIntakeNotice(example,12,{env,fetchImpl}),true);
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/supabase\.co\/functions\/v1\/aidesk-owner-bot$/);
  assert.equal(calls[0].init.headers["x-ismile-owner-bot-internal-key"],key);
  assert.equal(calls[0].init.cache,"no-store");
  assert.deepEqual(Object.keys(JSON.parse(calls[0].init.body)).sort(),["kind","text"]);
  assert.equal(JSON.parse(calls[0].init.body).kind,"intake");
  assert.doesNotMatch(calls[0].url,/api\.telegram\.org/);
});

test("a failed Telegram notification cannot be reported as delivered",async()=>{
  const text=buildDedicatedIntakeMessage(example,12);
  await assert.rejects(sendDedicatedBotNotice(text,{env,fetchImpl:async()=>({ok:false,json:async()=>({ok:false})})}),/unconfirmed/);
  await assert.rejects(sendDedicatedBotNotice("not an AI Desk message",{env,fetchImpl:()=>assert.fail("network")}),/invalid_intake_notice/);
});
