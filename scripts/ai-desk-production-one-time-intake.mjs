// One strictly-scoped, owner-approved production AI Desk intake acceptance.
// ONLY store-owned public contact details; never use real customer data.
// This sends at most ONE intentional POST to the actual production API.
// A fixed version-4 idempotency key prevents duplicate inserts on a rerun.
import {createHash} from "node:crypto";

if(process.env.GITHUB_REPOSITORY!=="isa0070-hub/ice-smile-homepage" ||
   process.env.GITHUB_REF!=="refs/heads/codex/ai-desk-production-intake-e2e-20261218") {
  throw Error("unsafe_execution_context");
}
const testLabel="[AI Desk 정식홈페이지 실접수 검증 2026-12-18]";
const digest=createHash("sha256").update("owner-approved ai desk prod e2e 2026-12-18 one-call v1").digest("hex");
const key=[digest.slice(0,8),digest.slice(8,12),"4"+digest.slice(13,16),"a"+digest.slice(17,20),digest.slice(20,32)].join("-");
const body={
  customer_name:"아이스마일어게인 내부 테스트",
  phone:"02-3424-5295",
  preferred_branch:"강변점",
  device:"iPhone",
  model:"15 Pro",
  symptom:testLabel+" 아이폰 15 Pro 액정 파손 수리의 예상 비용 및 소요시간 확인 요청. 매장 자체 가상 문의이며 실제 고객이 아닙니다.",
  memo:"정식 홈페이지 내부 검증 전용. 실제 고객 문의가 아니니 전화·메일 발송, 자재 주문, 예약 및 수리 처리를 하지 마세요. 새 AI Desk 전용 봇 수신만 확인해 주세요.",
  contact_time:"내부 검증, 실제 연락 불필요",
  intake_source:"ai_desk",
  reply_channel:"email",
  reply_to_email:"ninja600cc@naver.com",
  reply_to_confirmed:true,
  reply_phone_confirmed:false,
  privacy_consent:true,
  telegram_consent:true,
  website:"",
};
const url="https://www.ismileagain.co.kr/api/online-inquiries";
const response=await fetch(url,{method:"POST",redirect:"manual",cache:"no-store",
 headers:{"Content-Type":"application/json","Accept":"application/json",
 "Origin":"https://www.ismileagain.co.kr","Sec-Fetch-Site":"same-origin",
 "Idempotency-Key":key},
 body:JSON.stringify(body),signal:AbortSignal.timeout(18000)
});
let result=null;
try{result=await response.json();}catch{result=null;}
const info={endpoint:"production_same_origin_ai_desk_intake",status:response.status,
 ok:result?.ok===true,inserted:result?.inserted,duplicate:result?.duplicate||false,
 telegramNotification:result?.telegramNotification||"unknown",
 telegramDestination:result?.telegramDestination||"unknown",
 error:result?.message||null,tag:testLabel};
console.log("PRODUCTION_AI_DESK_INTAKE_RESULT "+JSON.stringify(info));
if(response.status!==201||result?.ok!==true||result?.inserted!==true||
   result?.telegramNotification!=="sent"||
   result?.telegramDestination!=="ai_desk_owner_bot"){
  console.error("Production acceptance incomplete; do not claim successful Telegram receipt.");
  process.exitCode=1;
}
