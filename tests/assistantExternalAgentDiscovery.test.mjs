import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {getAssistantDiscoveryPage} from "../src/lib/assistantDiscovery.js";
import {buildCustomerAssistantStatus} from "../src/lib/assistantCustomerStatus.js";

const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("repair hub AI links describe the live model-free public guide, not a disabled session chat",()=>{
 const ui=source("src/components/AssistantDiscovery.jsx");
 assert.match(ui,/productionPublicGuideOnly/);
 assert.match(ui,/공개 수리 안내 · 매장 확인/);
 assert.match(ui,/외부 고객 AI의 직접 A2A\/MCP 연동은 제공하지 않습니다/);
 assert.match(ui,/고객의 명시적 동의/);
 assert.match(ui,/갤럭시 제품군은 수리하지 않습니다/);
 const page=getAssistantDiscoveryPage({kind:"repair_service",slug:"iphone"});
 assert.match(page.publisher.contactPoint.description,/deterministic public repair guidance/i);
 assert.doesNotMatch(page.publisher.contactPoint.description,/current session chat availability/i);
});
test("JSON capability is truthful for external AI that cannot directly submit cross-origin POST",()=>{
 const json=source("src/app/assistant/guide.json/route.js");
 assert.match(json,/external_customer_ai_integration:/);
 assert.match(json,/direct_cross_origin_post_enabled: false/);
 assert.match(json,/a2a_or_mcp_server: false/);
 assert.match(json,/provider_agent_app_compatibility_unverified: true/);
 assert.match(json,/must_never_invent_customer_contact_or_consent: true/);
 assert.match(json,/interface_language: guideOnly \? "ko" : "en"/);
});
test("production synthetic E2E success is scoped and does not claim third-party AI provider support",()=>{
 const data=buildCustomerAssistantStatus();
 assert.equal(data.delivery_assurances.reply_full_live_cycle,
   "production_synthetic_owner_reply_and_private_bearer_recheck_verified_20261218");
 const page=source("src/components/AssistantGuide.jsx");
 assert.match(page,/정식 홈페이지 내부 문의·텔레그램 답장·비공개 재조회 검증 완료/);
 assert.match(page,/외부 AI 서비스의 실제 작동은 별도 확인 필요/);
});
test("optional llms.txt is public and only contains eligible links and explicit capability limitations",()=>{
 const llms=source("public/llms.txt");
 assert.match(llms,/^# 아이스마일어게인/m);
 assert.match(llms,/https:\/\/www\.ismileagain\.co\.kr\/assistant\/guide\.json/);
 assert.match(llms,/갤럭시 제품군은 수리하지 않습니다/);
 assert.match(llms,/직접 접수 API는 제공하지 않습니다/);
 assert.doesNotMatch(llms,/\/admin\/|\/api\/assistant-followups|sb_secret_|Authorization: Bearer|개인 비밀키/);
});
test("public description advertises staff verification and the same canonical",()=>{
 const page=source("src/app/assistant/page.js");
 assert.match(page,/const canonical = "https:\/\/www\.ismileagain\.co\.kr\/assistant"/);
 assert.match(page,/담당자 직접 회신 또는 비공개 홈페이지 답변 재조회/);
 assert.doesNotMatch(page,/채팅 연결 시 연락처 없이 대화를 시작하고/);
});
