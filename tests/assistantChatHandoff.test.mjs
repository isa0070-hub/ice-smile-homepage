import assert from "node:assert/strict";
import test from "node:test";
import { isChatStaffDraftCurrent, prepareChatStaffDraft, STAFF_INQUIRY_QUESTION_MAX_LENGTH } from "../src/lib/assistantChatHandoff.js";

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

test("staff draft preserves every earlier question and marks chat branch as unconfirmed", () => {
  const history = [
    { ...question, content: "첫 질문: 수리 비용이 얼마인가요?" },
    { ...reply, content: "가격표가 없어 확인이 필요합니다." },
    { id: "q2", role: "user", state: "completed", content: "추가 질문: 부품 재고와 보증 기간은요?" },
    { id: "a2", role: "assistant", state: "completed", replyTo: "q2",
      content: "선릉점 방문 희망이라고 알려주셨지만 수리 가능 여부·재고·비용·보증은 미확인입니다." },
  ];
  const draft = prepareChatStaffDraft({ session: room, messages: history, now: NOW });
  assert.ok(draft);
  assert.equal(draft.branch, "gangbyeon");
  assert.ok(draft.symptom.includes("희망 지점(채팅 시작 설정, 최종 확인 필요): 강변점"));
  assert.ok(draft.symptom.includes("첫 질문: 수리 비용이 얼마인가요?"));
  assert.ok(draft.symptom.includes("추가 질문: 부품 재고와 보증 기간은요?"));
  assert.ok(draft.symptom.includes("선릉점 방문 희망"));
  assert.ok(draft.symptom.indexOf("첫 질문:") < draft.symptom.indexOf("추가 질문:"));
  assert.ok(!draft.symptom.includes("private-access-token"));
  const unselected = prepareChatStaffDraft({ session: { ...room, context: { branch: "" } },
    messages: history, now: NOW });
  assert.ok(unselected.symptom.includes("희망 지점(채팅 시작 설정, 최종 확인 필요): 미정"));
});

test("long chat history is never silently cut off before customer-reviewed submission", () => {
  const history = [
    { ...question, content: "첫 번째 확인 질문: " + "가".repeat(3000) },
    { ...reply, content: "최초 상담" },
    { id: "q2", role: "user", state: "completed", content: "마지막 중요한 질문: 안전하게 방문 가능한가요?" },
    { id: "a2", role: "assistant", state: "completed", replyTo: "q2", content: "담당자 확인이 필요합니다." },
  ];
  const draft = prepareChatStaffDraft({ session: room, messages: history, now: NOW });
  assert.ok(draft.symptom.length > STAFF_INQUIRY_QUESTION_MAX_LENGTH);
  assert.ok(draft.symptom.includes("마지막 중요한 질문:"));
  assert.ok(draft.symptom.includes("담당자 확인이 필요합니다."));
});
