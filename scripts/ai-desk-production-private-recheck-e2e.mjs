// One-off PRODUCTION real AI Desk private-ticket test; shop-owned synthetic info only.
// Deliberately public deterministic key applies ONLY to THIS synthetic test ticket.
// Never use this access-key strategy for real customers. Public UI uses crypto.getRandomValues.
import {createHash} from "node:crypto";
if(process.env.GITHUB_REPOSITORY!=="isa0070-hub/ice-smile-homepage" ||
   process.env.GITHUB_REF!=="refs/heads/codex/ai-desk-production-recheck-e2e-20261218"){
  throw Error("production_private_e2e_unsafe_context");
}
const base="https://www.ismileagain.co.kr";
const keySeed="2026-12-18 synthetic shop only no real customer production private recheck v1";
const reqHash=createHash("sha256").update("id|"+keySeed).digest("hex");
const requestId=[reqHash.slice(0,8),reqHash.slice(8,12),"4"+reqHash.slice(13,16),
 "a"+reqHash.slice(17,20),reqHash.slice(20,32)].join("-");
const accessToken=createHash("sha256").update("test-token|"+keySeed).digest("hex");
const testLabel="[AI Desk 정식홈페이지 재조회 검증 2026-12-18]";
const payload={
  requestId,accessToken,branch:"gangbyeon",device:"iPhone",model:"15 Pro",
  question:testLabel+" 아이폰15 Pro 액정 파손 수리의 비용과 부품 재고 확인 요청입니다. 매장 내부 검증이며 실제 고객 문의·예약·연락처가 아닙니다.",
  actor:"self",privacyConsent:true,telegramConsent:true,website:""
};
let result;
const creation=await fetch(base+"/api/assistant-followups",{
 method:"POST",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(18000),
 headers:{"Content-Type":"application/json","Accept":"application/json",
  "Origin":base,"Sec-Fetch-Site":"same-origin"},
 body:JSON.stringify(payload)
});
try{result=await creation.json();}catch{result=null;}
const outcome={phase:"production_private_ticket_create",status:creation.status,
 ok:result?.ok===true,id:result?.id||null,inserted:result?.inserted===true,
 notification:result?.notification||"none",error:result?.error||null};
console.log("AI_DESK_PRODUCTION_E2E_CREATE "+JSON.stringify(outcome));
if(![200,201].includes(creation.status)||result?.ok!==true||
   !/^[a-f0-9-]{36}$/i.test(result?.id||""))process.exit(1);
if(creation.status===201&&result.notification!=="sent"){
  console.error("TELEGRAM_NOT_CONFIRMED; ticket is saved and in owner admin");
  process.exitCode=1;
}
const id=result.id;
async function read(token){
  const response=await fetch(base+"/api/assistant-followups/"+id,{
    method:"GET",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(15000),
    headers:{"Authorization":"Bearer "+token,"Accept":"application/json"}
  });
  const data=await response.json().catch(()=>null);
  return {http:response.status,ok:data?.ok===true,status:data?.ticket?.status||"none",
    notification:data?.ticket?.notification||"none",
    answerPresent:typeof data?.ticket?.answer==="string"&&data.ticket.answer.length>0,
    hasPrivateHeaders:(response.headers.get("cache-control")||"").includes("no-store"),
    idMatched:data?.ticket?.id===id};
}
const valid=await read(accessToken);
const invalid=await read(createHash("sha256").update("wrong-token|"+keySeed).digest("hex"));
console.log("AI_DESK_PRODUCTION_E2E_READ "+JSON.stringify({ticketId:id,valid,wrongToken:invalid,
  authenticOwnerTelegramReplyYet:false,testDataOnly:true}));
if(valid.http!==200||!valid.ok||!valid.idMatched||
   ![ "pending","answered"].includes(valid.status)||
   invalid.http!==404||invalid.ok)process.exitCode=1;
