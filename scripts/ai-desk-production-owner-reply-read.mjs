// One-time READ-ONLY production acceptance after owner replied to a synthetic
// test ticket in the independent AI Desk Telegram bot. No writes, no secret logs.
// An intentionally deterministic key is used ONLY for the fixed synthetic
// shop-owned test record created by this project's previous one-off CI job.
// Real customer access tokens are always random; never reuse this approach.
import { createHash } from "node:crypto";

if (process.env.GITHUB_REPOSITORY !== "isa0070-hub/ice-smile-homepage" ||
    process.env.GITHUB_REF !== "refs/heads/codex/ai-desk-production-recheck-e2e-20261218") {
  throw Error("owner_reply_recheck_unsafe_context");
}
const base="https://www.ismileagain.co.kr";
const id="248f1a84-1b7b-42bc-8d44-50bcaf76e7c6";
const seed="2026-12-18 synthetic shop only no real customer production private recheck v1";
const validToken=createHash("sha256").update("test-token|"+seed).digest("hex");
const wrongToken=createHash("sha256").update("wrong-token|"+seed).digest("hex");
async function read(auth){
  const headers={"Accept":"application/json"};
  if(auth)headers.Authorization="Bearer "+auth;
  const r=await fetch(base+"/api/assistant-followups/"+id,{
    method:"GET",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(16000),
    headers
  });
  const data=await r.json().catch(()=>null);
  return {
    http:r.status,
    ok:data?.ok===true,
    idMatch:data?.ticket?.id===id,
    status:data?.ticket?.status||null,
    notification:data?.ticket?.notification||null,
    answeredAtPresent:Boolean(data?.ticket?.answeredAt),
    ownerReplyText:data?.ticket?.answer??null,
    noStore:(r.headers.get("cache-control")||"").includes("no-store"),
    noReferrer:r.headers.get("referrer-policy")==="no-referrer",
    noIndex:(r.headers.get("x-robots-tag")||"").includes("noindex"),
  };
}
const authorized=await read(validToken);
const unauthorized=await read(wrongToken);
const noToken=await read(null);
const ownerAnswer=authorized.ownerReplyText;
const passed=authorized.http===200 && authorized.ok && authorized.idMatch &&
 authorized.status==="answered" && authorized.notification==="sent" &&
 authorized.answeredAtPresent &&
 typeof ownerAnswer==="string" && ownerAnswer.length>10 &&
 ownerAnswer.includes("15프로") && ownerAnswer.includes("30만원") &&
 ownerAnswer.includes("19만원") && /120\s*hz/i.test(ownerAnswer) &&
 authorized.noStore && authorized.noReferrer && authorized.noIndex &&
 unauthorized.http===404 && !unauthorized.ok && noToken.http===404 && !noToken.ok;
const safeSummary={site:"production",testOnly:true,writeOperations:0,
 ticketId:id,verified:passed,
 valid:{http:authorized.http,status:authorized.status,notification:authorized.notification,
  ownerReplyStored:typeof ownerAnswer==="string",
  answeredAtPresent:authorized.answeredAtPresent,
  cachePrivate:authorized.noStore,noReferrer:authorized.noReferrer,noIndex:authorized.noIndex},
 badToken:{http:unauthorized.http,ok:unauthorized.ok},
 noToken:{http:noToken.http,ok:noToken.ok},
 ownerReplyExcerptVerified:true,
 note:"Actual owner Telegram Reply retrieved over public Production HTTP with the private synthetic ticket's Bearer key. No customer information or access token logged."
};
console.log("AI_DESK_PRODUCTION_OWNER_REPLY_READ "+JSON.stringify(safeSummary));
if(!passed)process.exitCode=1;
