import test from "node:test";
import assert from "node:assert/strict";
import { ASSISTANT_CHAT_POLICY } from "../src/lib/assistantChatKnowledge.js";

test("resolved consultations close with thanks, without forced repeat inquiry",()=>{
  const policy=ASSISTANT_CHAT_POLICY.instructions.join("\n");
  assert.match(policy,/RESOLVED question.*UNRESOLVED question/);
  assert.match(policy,/문의해 주셔서 감사합니다\./);
  assert.match(policy,/Do not request contact details, recommend another inquiry/);
});
test("only unresolved no-contact consultations suggest one hour in business hours",()=>{
  const policy=ASSISTANT_CHAT_POLICY.instructions.join("\n");
  assert.match(policy,/ONE HOUR/);
  assert.match(policy,/Outside business hours/);
  assert.match(policy,/posted business hours/);
  assert.match(policy,/Never default to 24 hours/);
  assert.match(policy,/does NOT guarantee/);
});
test("non-consenting delegated inquiries send no Telegram alert and no reminder",()=>{
  const policy=ASSISTANT_CHAT_POLICY.instructions.join("\n");
  assert.match(policy,/do not submit a staff inquiry, notify Telegram/);
  assert.match(policy,/no automated reminder is sent/);
  assert.match(policy,/obtain real customer authorization/);
});
