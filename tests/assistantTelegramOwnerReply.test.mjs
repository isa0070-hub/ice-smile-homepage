import test from "node:test";
import assert from "node:assert/strict";
import {
  createTelegramOwnerReplyHandler,
  getTelegramOwnerReplyConfig,
  parseTelegramOwnerReply,
} from "../src/lib/assistantTelegramOwnerReply.js";

const env = {
  VERCEL_ENV: "preview",
  ASSISTANT_CHAT_ENABLED: "true",
  ASSISTANT_OWNER_REVIEW_ENABLED: "true",
  ASSISTANT_TELEGRAM_OWNER_REPLY_ENABLED: "true",
  TELEGRAM_BOT_TOKEN: "123456789:FAKE-OWNER-REPLY-TOKEN-NEVER-A-REAL-CREDENTIAL",
  TELEGRAM_CHAT_ID: "-1001234567890",
  ASSISTANT_TELEGRAM_ALLOWED_SENDER_IDS: "12345",
  ASSISTANT_TELEGRAM_WEBHOOK_SECRET: "TEST_OWNER_WEBHOOK_SECRET_123456789012345",
};
const reviewId = "cb7728aa-e04f-4892-89c1-7ea45b663aec";
const update = () => ({
  update_id: 12345,
  message: {
    message_id: 81, date: 1797430000,
    chat: { id: -1001234567890, type: "supergroup" },
    from: { id: 12345, is_bot: false },
    text: "액정 부품은 담당자가 확인 중입니다.\n정확한 금액은 아직 미확정입니다.",
    reply_to_message: {
      message_id: 80, date: 1797429999,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 123456789, is_bot: true },
      text: "🔔 수리 상담 · 확인 후 회신 요청\n접수번호: 126\n📍 방문/접수 희망 지점: 선릉점",
    },
  },
});
function req(body,secret=env.ASSISTANT_TELEGRAM_WEBHOOK_SECRET) {
  return new Request("https://preview.example.invalid/api/assistant-chat/telegram-owner-reply", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret },
    body: JSON.stringify(body),
  });
}
test("Telegram replies are disabled by default, especially in production", async () => {
  for (const bad of [
    { ...env, ASSISTANT_TELEGRAM_OWNER_REPLY_ENABLED: undefined },
    { ...env, VERCEL_ENV: "production" },
    { ...env, ASSISTANT_TELEGRAM_WEBHOOK_SECRET: "short" },
    { ...env, ASSISTANT_TELEGRAM_ALLOWED_SENDER_IDS: "" },
  ]) {
    assert.equal(getTelegramOwnerReplyConfig(bad), null);
    const handler = createTelegramOwnerReplyHandler({ env: bad, lookup: () => assert.fail(), save: () => assert.fail() });
    assert.equal((await handler(req(update()))).status, 404);
  }
});
test("verified bot original, chat, sender and receipt extract a safe one-review reply", () => {
  const parsed = parseTelegramOwnerReply(update(), getTelegramOwnerReplyConfig(env));
  assert.equal(parsed.inquiryId, 126);
  assert.ok(parsed.answer.includes("정확한 금액은 아직 미확정"));
  const variants = [
    (x) => { x.message.chat.id = 123; },
    (x) => { x.message.reply_to_message.chat.id = 123; },
    (x) => { x.message.from.id = 67890; },
    (x) => { x.message.from.is_bot = true; },
    (x) => { x.message.reply_to_message.from.id = 99999; },
    (x) => { x.message.reply_to_message.from.is_bot = false; },
    (x) => { x.message.reply_to_message.text = "일반 알림"; },
    (x) => { x.message.reply_to_message.text += "\n접수번호: 127"; },
    (x) => { x.message.sender_chat = { id: -1001234567890 }; },
    (x) => { x.message.text = "/start"; },
    (x) => { x.message.text = "변조\u0000내용"; },
    (x) => { x.message.text = "길게".repeat(1000); },
    (x) => { x.message.message_id = 79; },
    (x) => { x.edited_message = x.message; delete x.message; },
  ];
  for (const alter of variants) {
    const changed = update();
    alter(changed);
    assert.equal(parseTelegramOwnerReply(changed, getTelegramOwnerReplyConfig(env)), null);
  }
});
test("invalid webhook secret and non-replies never reach owner storage", async () => {
  let touched = 0;
  const handler = createTelegramOwnerReplyHandler({ env,
    lookup: async () => { touched++; return { ok: true, reviewId }; },
    save: async () => { touched++; return { ok: true }; },
  });
  assert.equal((await handler(req(update(), "BAD_OWNER_WEBHOOK_SECRET_123456789012345"))).status, 403);
  const invalid = update();
  invalid.message.reply_to_message.text = "접수번호: 126\n접수번호: 999";
  assert.equal((await handler(req(invalid))).status, 200);
  assert.equal(touched, 0);
});
test("approved original Telegram reply reaches exactly the linked review ID", async () => {
  const seen = [];
  const handler = createTelegramOwnerReplyHandler({ env,
    lookup: async (id) => { seen.push(["lookup",id]); return { ok: true, reviewId }; },
    save: async (id,answer) => { seen.push(["save",id,answer]); return {ok:true,status:"answered"}; },
  });
  const response = await handler(req(update()));
  assert.equal(response.status, 200);
  assert.deepEqual(seen, [
    ["lookup",126],
    ["save",reviewId,update().message.text],
  ]);
  assert.deepEqual(await response.json(),{ok:true});
});
test("a missing linked review is acknowledged without writing a different customer's answer", async () => {
  let writes=0;
  const handler=createTelegramOwnerReplyHandler({env,
    lookup: async () => ({ok:false,code:"not_found"}),
    save: async () => {writes++; return {ok:true};},
  });
  assert.equal((await handler(req(update()))).status, 200);
  assert.equal(writes,0);
});
test("retry conflicts never overwrite saved owner answer; a transient DB error retries", async () => {
  const conflicting=createTelegramOwnerReplyHandler({env,lookup:async()=>({ok:true,reviewId}),
    save:async()=>({ok:false,code:"conflict"})});
  assert.equal((await conflicting(req(update()))).status,200);
  const unavailable=createTelegramOwnerReplyHandler({env,lookup:async()=>{throw new Error("backend offline");},
    save:async()=>assert.fail()});
  assert.equal((await unavailable(req(update()))).status,503);
});
