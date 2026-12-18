import assert from "node:assert/strict";
import test from "node:test";
import { buildTelegramInquiryMessage, buildTelegramInquiryLinkMessage } from "../src/lib/telegramInquiryMessage.js";

const sample = (branch) => ({
  customer_name: "SYNTHETIC TEST USER",
  phone: "010-0000-0000",
  reply_to_email: "test@example.invalid",
  preferred_branch: branch,
  device: "iPad",
  model: "Unknown",
  contact_time: "Any",
  symptom: "Only a synthetic example, no customer contact.",
  memo: "No actual delivery or appointment.",
});

test("the validated final branch is prominent in each consented Telegram alert, not a reservation", () => {
  for (const branch of ["강변점", "선릉점", "신도림점"]) {
    const message = buildTelegramInquiryMessage(sample(branch), 99);
    assert.ok(message.includes("📍 방문/접수 희망 지점: " + branch));
    assert.equal(message.includes("희망지점:"), false);
    assert.equal(message.split("방문/접수 희망 지점:").length, 2);
    assert.ok(message.indexOf("📍 방문") < message.indexOf("접수번호:"));
    assert.ok(message.includes("방문 예약·수리 가능 여부는 확정되지 않았습니다."));
    assert.ok(message.includes("요청 회신 이메일: test@example.invalid"));
    assert.ok(message.includes("고객 채팅으로 자동 전달되지 않습니다."));
    assert.ok(message.includes("관리자 확인:"));
    assert.ok(Array.from(message).length <= 3900);
  }
});

test("a standard consented inquiry also displays the final branch but makes no appointment claim", () => {
  const inquiry = sample("선릉점");
  inquiry.reply_to_email = "";
  const message = buildTelegramInquiryMessage(inquiry, "7");
  assert.ok(message.startsWith("🔔 새 온라인 접수"));
  assert.ok(message.includes("📍 방문/접수 희망 지점: 선릉점"));
  assert.ok(message.includes("방문 예약·수리 가능 여부는 확정되지 않았습니다."));
  assert.ok(!message.includes("요청 회신 이메일"));
});

test("link-only Telegram alerts never expose branch, contact, device or details without consent", () => {
  const message = buildTelegramInquiryLinkMessage(99);
  assert.ok(message.includes("접수번호: 99"));
  for (const value of ["강변점", "선릉점", "신도림점", "SYNTHETIC TEST USER", "test@example.invalid", "010-0000-0000"]) {
    assert.equal(message.includes(value), false);
  }
});

test("very long customer text keeps the prominent branch and administrative footer", () => {
  const message = buildTelegramInquiryMessage({ ...sample("강변점"), symptom: "증상".repeat(3500) }, 99);
  assert.ok(message.includes("📍 방문/접수 희망 지점: 강변점"));
  assert.ok(message.includes("… (긴 내용 일부 생략)"));
  assert.ok(message.includes("관리자 확인:"));
  assert.ok(Array.from(message).length <= 3900);
});
