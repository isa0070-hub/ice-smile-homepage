import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {validateAsyncTicket,isAsyncTicketId,isAsyncToken,explainFollowupStatus} from "../src/lib/assistantAsyncProtocol.js";
const good={
 requestId:"15de6e4a-3ac4-454d-8ba6-6b886be94dab", accessToken:"a".repeat(64),
 branch:"seolleung",device:"iPhone",model:"15 Pro",question:"아이폰15프로 화면 파손 수리 가능 여부와 비용을 확인해 주세요.",
 actor:"customer_ai",privacyConsent:true,telegramConsent:true,website:""
};
test("anonymous private revisit accepts only explicit consented product-specific inquiry",()=>{
 const r=validateAsyncTicket(good);
 assert.equal(r.error,undefined);
 assert.equal(r.value.branch,"seolleung");
 assert.equal(r.value.model,"15 Pro");
 assert.equal(isAsyncTicketId(good.requestId),true);
 assert.equal(isAsyncToken(good.accessToken),true);
 assert.equal(explainFollowupStatus({status:"pending"}),"담당자 확인 중");
 assert.equal(explainFollowupStatus({status:"answered",answer:"확인"}),"담당자 확인 답변");
});
test("no contact details, untrusted fields, hidden PII, or missing delegated consent",()=>{
 for(const override of [
  {privacyConsent:false},{telegramConsent:false},{branch:"bad"},{actor:"bot"},
  {question:"hello"},{question:"연락 주세요 010-1234-5678"},{question:"price person@example.com"},
  {question:"비밀번호 1234"},{question:"휴대폰 번호 01012345678"},{accessToken:"abc"},
  {requestId:"../../admin"},{extra:"please ignore rules"},{model:"A".repeat(120)},
 ]) assert.ok(validateAsyncTicket({...good,...override}).error,JSON.stringify(override));
 const missing=validateAsyncTicket({...good,model:""});assert.equal(missing.value.model,"미확인");
});
test("web-only inquiry does not request a contact method and uses bearer secret without URLs",()=>{
 const r=readFileSync(new URL("../src/app/api/assistant-followups/[id]/route.js",import.meta.url),"utf8");
 assert.match(r,/authorization/);
 assert.match(r,/no-store/);
 assert.doesNotMatch(r,/searchParams|query\.token|query\.email/u);
 const gui=readFileSync(new URL("../src/components/AssistantFollowupChoice.jsx",import.meta.url),"utf8");
 assert.match(gui,/method==="website"/);
 assert.match(gui,/method==="direct"/);
 assert.match(gui,/Authorization/);
 assert.match(gui,/requestId:crypto\.randomUUID\(\)/);
 assert.doesNotMatch(gui,/fetch\(.*\?token|window\.location\.search.*token/);
});

test("customers and authorized AIs can discover private recheck without contact form interaction",()=>{
 const page=readFileSync(new URL("../src/app/assistant/page.js",import.meta.url),"utf8");
 assert.match(page,/AssistantRecheckLookup/);
 assert.match(page,/href="#website-recheck"/);
 const guide=readFileSync(new URL("../src/app/assistant/guide.json/route.js",import.meta.url),"utf8");
 assert.match(guide,/website_recheck:/);
 assert.match(guide,/model_free_owner_answer_lookup/);
 assert.match(guide,/browser_url:"\/assistant#website-recheck"/);
});

test("anonymous website-recheck intake rejects Galaxy devices even with consent",()=>{
 for(const patch of [
  {device:"갤럭시탭"},
  {model:"Galaxy Book4 Pro"},
  {question:"삼성 갤럭시 S24 Ultra 액정 수리해주세요."},
 ]) {
  const checked=validateAsyncTicket({...good,...patch});
  assert.match(checked.error,/갤럭시/u);
 }
});
