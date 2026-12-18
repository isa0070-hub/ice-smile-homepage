import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAssistantTelegramTestMessage, buildAssistantTelegramEmailTestMessage, sendAssistantTelegramTest,
} from "../src/lib/assistantTelegramTest.js";

const env = {
  VERCEL_ENV: "preview", ASSISTANT_CHAT_ENABLED: "true",
  TELEGRAM_BOT_TOKEN: "12345678:" + "x".repeat(35),
  TELEGRAM_CHAT_ID: "-1001234567890",
};

test("message is unmistakably synthetic and contains no inquiry identity", () => {
  const result = buildAssistantTelegramTestMessage(new Date("2026-12-16T13:00:00Z"));
  assert.match(result, /AI Desk 테스트 문의/);
  assert.match(result, /실제 고객 문의나 온라인 접수가 아닙니다/);
  assert.match(result, /답장해도 고객 AI 상담방에 전달되지 않습니다/);
  assert.doesNotMatch(result, /접수번호:\s*[0-9]/);
  assert.doesNotMatch(result, /010-\d{4}-\d{4}|@/);
  assert.match(result, /2026/);
});

test("only the preview admin send path can contact the existing work chat", async () => {
  let calls = 0;
  const okFetch = async (url, options) => {
    calls++;
    assert.match(url, /https:\/\/api\.telegram\.org\/bot12345678:/);
    assert.equal(options.method, "POST");
    assert.equal(options.cache, "no-store");
    const sent = JSON.parse(options.body);
    assert.equal(sent.chat_id, env.TELEGRAM_CHAT_ID);
    assert.equal(sent.protect_content, true);
    assert.match(sent.text, /테스트 문의/);
    return { ok: true, json: async () => ({ ok: true }) };
  };
  for (const altered of [
    { ...env, VERCEL_ENV: "production" },
    { ...env, ASSISTANT_CHAT_ENABLED: "false" },
    { ...env, TELEGRAM_CHAT_ID: "" },
    { ...env, TELEGRAM_BOT_TOKEN: "" },
  ]) {
    await assert.rejects(sendAssistantTelegramTest({ env: altered, fetchImpl: okFetch }));
  }
  assert.equal(calls, 0);
  assert.equal(await sendAssistantTelegramTest({ env, fetchImpl: okFetch }), true);
  assert.equal(calls, 1);
});

test("failed Telegram response never becomes a successful send", async () => {
  await assert.rejects(
    sendAssistantTelegramTest({
      env, fetchImpl: async () => ({ ok: false, json: async () => ({ ok: false, description: "secret" }) }),
    }),
    /telegram_send_failed/,
  );
});

test("iPhone screen repair test uses the real inquiry formatter with only shop-owned email", () => {
  const text = buildAssistantTelegramEmailTestMessage(new Date("2026-12-18T02:00:00Z"));
  assert.match(text, /AI Desk 액정수리 이메일 수신 테스트/);
  assert.match(text, /실제 고객 상담 또는 접수가 아니므로/u);
  assert.match(text, /아이폰 액정 파손/u);
  assert.match(text, /요청 회신 이메일: ninja600cc@naver.com/u);
  assert.match(text, /매장 내부 테스트/u);
  assert.match(text, /테스트-실제접수아님/u);
  assert.doesNotMatch(text, /010-\d{4}-\d{4}/u);
});

test("preview-only email test calls the legacy Telegram bot once and never stores customer data", async () => {
  const sent = [];
  const fakeFetch = async (url, options) => {
    sent.push({url, options});
    return {ok:true, json:async()=>({ok:true})};
  };
  assert.equal(await sendAssistantTelegramTest({env,kind:"iphone_email",fetchImpl:fakeFetch}),true);
  assert.equal(sent.length,1);
  assert.match(sent[0].url,/^https:\/\/api\.telegram\.org\/bot12345678:/);
  const message=JSON.parse(sent[0].options.body);
  assert.equal(message.chat_id,env.TELEGRAM_CHAT_ID);
  assert.match(message.text,/요청 회신 이메일: ninja600cc@naver.com/u);
  assert.equal(message.protect_content,true);
  await assert.rejects(sendAssistantTelegramTest({env:{...env,VERCEL_ENV:"production"},kind:"iphone_email",fetchImpl:fakeFetch}),/preview_only/);
  await assert.rejects(sendAssistantTelegramTest({env,kind:"unknown",fetchImpl:fakeFetch}),/invalid_test_kind/);
  assert.equal(sent.length,1);
});

test("model-free Preview still permits the administrator's email transport test, never paid AI", async () => {
  const freeEnv = {...env,ASSISTANT_CHAT_ENABLED:"false"};
  let calls=0;
  const fakeFetch=async (_url,_opts)=>{
    calls++;
    return {ok:true,json:async()=>({ok:true})};
  };
  assert.equal(await sendAssistantTelegramTest({env:freeEnv,kind:"iphone_email",fetchImpl:fakeFetch}),true);
  assert.equal(calls,1);
  await assert.rejects(sendAssistantTelegramTest({env:freeEnv,kind:"basic",fetchImpl:fakeFetch}),/preview_only/);
  assert.equal(calls,1);
});
