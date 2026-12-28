import test from "node:test";
import assert from "node:assert/strict";
import { ASSISTANT_CHAT_POLICY, buildAssistantChatKnowledge } from "../src/lib/assistantChatKnowledge.js";
import { DECLINED_CONTACT_GUIDANCE, PRIVATE_RECHECK_GUIDANCE } from "../src/lib/assistantCustomerStatus.js";

test("resolved consultations close with thanks, without forced repeat inquiry",()=>{
  const policy=ASSISTANT_CHAT_POLICY.instructions.join("\n");
  assert.match(policy,/RESOLVED question.*UNRESOLVED question/);
  assert.match(policy,/문의해 주셔서 감사합니다\./);
  assert.match(policy,/Do not request contact details, recommend another inquiry/);
});
test("a private receipt prompts a branch-aware check without promising a deadline",()=>{
  const policy=ASSISTANT_CHAT_POLICY.instructions.join("\n");
  assert.ok(ASSISTANT_CHAT_POLICY.instructions.includes(PRIVATE_RECHECK_GUIDANCE));
  assert.equal(buildAssistantChatKnowledge().privateWebsiteRecheckUrl,"https://www.ismileagain.co.kr/assistant#website-recheck");
  assert.match(policy,/ask how the customer wants to receive a staff reply/);
  assert.match(policy,/Only after a confirmed, consented private website receipt/);
  assert.match(policy,/within 30 minutes on average/);
  assert.match(policy,/next day after opening.*next business day after opening/);
  assert.match(policy,/Before opening.*after opening today/);
  assert.match(policy,/Near closing.*do not promise/);
  assert.doesNotMatch(policy,/one hour|1 hour/i);
  assert.match(policy,/Outside business hours/);
  assert.match(policy,/posted business hours/);
  assert.match(policy,/Never default to 24 hours/);
  assert.match(policy,/does NOT guarantee/);
});
test("non-consenting delegated inquiries send no Telegram alert and no reminder",()=>{
  const policy=ASSISTANT_CHAT_POLICY.instructions.join("\n");
  assert.ok(ASSISTANT_CHAT_POLICY.instructions.includes(DECLINED_CONTACT_GUIDANCE));
  assert.doesNotMatch(DECLINED_CONTACT_GUIDANCE,/30 minutes|#website-recheck/);
  assert.match(DECLINED_CONTACT_GUIDANCE,/without a saved private website ticket/);
  assert.match(policy,/do not submit a staff inquiry, notify Telegram/);
  assert.match(policy,/no automatic reminder is sent/i);
  assert.match(policy,/obtain real customer authorization/);
});
