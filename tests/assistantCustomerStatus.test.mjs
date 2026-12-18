import assert from "node:assert/strict";
import test from "node:test";
import {buildCustomerAssistantStatus,CUSTOMER_ASSISTANT_STATUS_VERSION} from "../src/lib/assistantCustomerStatus.js";
import {readFileSync} from "node:fs";
test("customer AI receives accurate modes, unknowns, explicit consent and two staff response channels",()=>{
 const state=buildCustomerAssistantStatus({modelFree:true,modelChatAvailable:true});
 assert.equal(state.version,CUSTOMER_ASSISTANT_STATUS_VERSION);
 assert.equal(state.model_chat_available,false);
 assert.equal(state.public_guidance_available,true);
 assert.ok(state.excluded_repair_families.some(x=>x.includes("Galaxy")));
 assert.ok(state.human_verification_required_for.includes("price"));
 assert.match(state.customer_ai_decision.direct_contact,/explicit contact\/Telegram consent/);
 assert.match(state.customer_ai_decision.private_website_recheck,/No customer name, phone or email/);
 assert.match(state.customer_ai_decision.no_permission,/never submit a ticket/);
 assert.match(state.recheck_time,/not guaranteed/);
 assert.equal(state.delivery_assurances.telegram_api_acceptance_does_not_prove_owner_read,true);
 assert.equal(state.delivery_assurances.reply_full_live_cycle,"preview_admin_private_ticket_reply_and_bearer_recheck_verified_20261218");
});
test("operating chat status is never fabricated from a forced model-free guide",()=>{
 const live=buildCustomerAssistantStatus({modelFree:false,modelChatAvailable:true});
 const offline=buildCustomerAssistantStatus({modelFree:false,modelChatAvailable:false});
 assert.equal(live.model_chat_available,true);
 assert.equal(offline.model_chat_available,false);
});
test("public UI, guide JSON, and follow-up contracts expose coherent choices",()=>{
 const base=new URL("../src/",import.meta.url);
 const guide=readFileSync(new URL("app/assistant/guide.json/route.js",base),"utf8");
 const ui=readFileSync(new URL("components/AssistantGuide.jsx",base),"utf8");
 assert.match(guide,/customer_assistant_status: buildCustomerAssistantStatus/);
 assert.match(guide,/call: \["reply_phone_confirmed"\]/);
 assert.match(ui,/고객 AI 비서에게 안내/);
 assert.match(ui,/비공개 답변 재조회/);
 assert.match(ui,/미리보기 내부 왕복 검증 완료 · 외부 고객 AI 호환성은 별도 확인/);
});
