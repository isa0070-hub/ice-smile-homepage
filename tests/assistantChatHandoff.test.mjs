import assert from "node:assert/strict";
import test from "node:test";
import { isChatStaffDraftCurrent, prepareChatStaffDraft } from "../src/lib/assistantChatHandoff.js";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const room = { id: "private-room", token: "private-access-token", status: "open", expiresAt: new Date(NOW + 60000).toISOString(), context: { branch: "gangbyeon" } };
const question = { id: "q1", role: "user", state: "completed", content: "정확한 레노버 모델은 아직 모르겠습니다. 비용과 자재를 확인해 주세요." };
const reply = { id: "a1", role: "assistant", state: "completed", replyTo: "q1", content: "사장 확인 요청: 모델 번호 미확인. 정확한 비용과 적용 자재를 확인해야 합니다." };

test("only the latest customer's completed matched reply can start a staff draft", () => {
  assert.ok(prepareChatStaffDraft({ session: room, messages: [question, reply], now: NOW }));
  for (const state of ["queued", "processing", "failed", "completed"]) {
    const laterQuestion = { id: "q2", role: "user", state, content: "Additional customer question" };
    assert.equal(prepareChatStaffDraft({ session: room, messages: [question, reply, laterQuestion], now: NOW }), null);
    assert.equal(prepareChatStaffDraft({ session: room, messages: [question, laterQuestion, reply], now: NOW }), null);
  }
  assert.equal(prepareChatStaffDraft({ session: room, messages: [question, reply], pending: true, now: NOW }), null);
  assert.equal(prepareChatStaffDraft({ session: room, messages: [question, reply], ending: true, now: NOW }), null);
});

test("staff draft identity ends with the original private session", () => {
  const draft = prepareChatStaffDraft({ session: room, messages: [question, reply], now: NOW });
  assert.equal(isChatStaffDraftCurrent(draft, room, NOW), true);
  assert.equal(isChatStaffDraftCurrent(draft, room, NOW + 60000), false);
  assert.equal(isChatStaffDraftCurrent(draft, { ...room, id: "other-room" }, NOW), false);
  for (const status of ["closed", "expired", "unavailable"]) assert.equal(isChatStaffDraftCurrent(draft, { ...room, status }, NOW), false);
  assert.equal(isChatStaffDraftCurrent(draft, null, NOW), false);
  assert.equal(JSON.stringify(draft).includes(room.token), false);
});
