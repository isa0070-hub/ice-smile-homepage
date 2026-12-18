import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  INQUIRY_MEMO_MAX_LENGTH,
  REPLY_EMAIL_MAX_LENGTH,
  normalizeReplyEmail,
  prepareInquiryReply,
  replyMemoLimit,
} from "../src/lib/inquiryReply.js";
import { buildTelegramInquiryMessage } from "../src/lib/telegramInquiryMessage.js";

const REPLY_EMAIL = "Agent.Case+repair@example.com";
const RAW_REPLY_EMAIL = "  Agent.Case+repair@EXAMPLE.COM  ";
const ADMIN_INQUIRY_URL =
  "https://www.ismileagain.co.kr/admin/online-inquiries";
const EXISTING_INQUIRY_FIELDS = [
  "customer_name",
  "phone",
  "preferred_branch",
  "device",
  "model",
  "contact_time",
  "symptom",
  "memo",
  "status",
].sort();

function inquiryFixture(overrides = {}) {
  return {
    customer_name: "테스트 고객",
    phone: "010-0000-0000",
    preferred_branch: "선릉점",
    device: "휴대전화",
    model: "테스트 모델",
    contact_time: "오후",
    symptom: "화면이 켜지지 않습니다.",
    memo: "답변은 이메일로 부탁드립니다.",
    privacy_consent: true,
    telegram_consent: true,
    website: "",
    ...overrides,
  };
}

test("reply addresses preserve the local part and lowercase only the domain", () => {
  const cases = [
    [RAW_REPLY_EMAIL, REPLY_EMAIL],
    ["Customer@EXAMPLE.COM", "Customer@example.com"],
    ["O'Neil.Agent+desk@MAIL.EXAMPLE.COM", "O'Neil.Agent+desk@mail.example.com"],
    ["under_score@sub-domain.example.com", "under_score@sub-domain.example.com"],
  ];

  for (const [input, expected] of cases) {
    assert.equal(normalizeReplyEmail(input), expected);
  }
  assert.notEqual(
    normalizeReplyEmail("Agent@example.com"),
    normalizeReplyEmail("agent@example.com"),
  );
});

test("malformed or multiple reply addresses are rejected instead of repaired", () => {
  const invalid = [
    undefined,
    null,
    123,
    {},
    "",
    "   ",
    "missing-at.example.com",
    "customer@",
    "@example.com",
    "customer@@example.com",
    "one@example.com,two@example.com",
    "Customer <customer@example.com>",
    ".customer@example.com",
    "customer.@example.com",
    "cus..tomer@example.com",
    "cus tomer@example.com",
    "customer@example",
    "customer@.example.com",
    "customer@example..com",
    "customer@example.com.",
    "customer@-example.com",
    "customer@example-.com",
    "customer@under_score.example.com",
    "customer@example.com\r\n",
    "customer@example.com\n",
    "\tcustomer@example.com",
    "customer@\u0000example.com",
  ];

  for (const input of invalid) {
    assert.equal(normalizeReplyEmail(input), null, JSON.stringify(input));
  }
});

test("email length boundaries reject overflow without truncating the address", () => {
  const local = "L".repeat(64);
  const domain = "a".repeat(63) + "." + "b".repeat(63) + "." + "c".repeat(61);
  const longest = local + "@" + domain;

  assert.equal(REPLY_EMAIL_MAX_LENGTH, 254);
  assert.equal(longest.length, 254);
  assert.equal(normalizeReplyEmail(longest), longest);
  assert.equal(normalizeReplyEmail(longest + "c"), null);
  assert.equal(normalizeReplyEmail("L".repeat(65) + "@example.com"), null);
  assert.equal(normalizeReplyEmail("customer@" + "a".repeat(64) + ".com"), null);
});

test("a supplied email needs an explicit boolean confirmation", () => {
  for (const confirmed of [undefined, null, false, "true", 1]) {
    assert.deepEqual(
      prepareInquiryReply({ email: REPLY_EMAIL, confirmed }),
      { error: "confirmation_required" },
    );
  }
  for (const email of [undefined, ""]) {
    assert.deepEqual(
      prepareInquiryReply({ email, required: true }),
      { error: "email_required" },
    );
    assert.deepEqual(
      prepareInquiryReply({ email, confirmed: true }),
      { error: "email_required" },
    );
  }
  assert.deepEqual(
    prepareInquiryReply({ email: "invalid", confirmed: true }),
    { error: "invalid_email" },
  );
});

test("a confirmed reply destination is preserved with the full customer memo", () => {
  const input = Object.freeze({
    email: RAW_REPLY_EMAIL,
    confirmed: true,
    required: true,
    memo: "첫 번째 요청\n두 번째 요청: 액정과 배터리를 함께 확인해 주세요.",
  });
  const result = prepareInquiryReply(input);

  assert.equal(result.error, undefined);
  assert.equal(result.email, REPLY_EMAIL);
  assert.ok(result.memo.includes(REPLY_EMAIL));
  assert.ok(result.memo.indexOf(REPLY_EMAIL) < result.memo.indexOf(input.memo));
  assert.ok(result.memo.includes("ownership not verified"));
  assert.ok(result.memo.endsWith(input.memo));
  assert.equal(input.email, RAW_REPLY_EMAIL);
});

test("the 1000-character memo budget includes the full reply destination", () => {
  assert.equal(INQUIRY_MEMO_MAX_LENGTH, 1000);
  assert.equal(replyMemoLimit(RAW_REPLY_EMAIL), replyMemoLimit(REPLY_EMAIL));
  assert.ok(replyMemoLimit(REPLY_EMAIL) < 1000);

  for (const email of [
    REPLY_EMAIL,
    "L".repeat(64) + "@" + "a".repeat(63) + "." + "b".repeat(63) + "." + "c".repeat(61),
  ]) {
    const limit = replyMemoLimit(email);
    const memo = "메".repeat(limit);
    const result = prepareInquiryReply({ email, confirmed: true, memo });

    assert.equal(result.error, undefined);
    assert.equal(result.memo.length, 1000);
    assert.ok(result.memo.includes(email));
    assert.ok(result.memo.endsWith(memo));

    const overflow = prepareInquiryReply({
      email,
      confirmed: true,
      memo: memo + "끝",
    });
    assert.deepEqual(overflow, { error: "memo_too_long" });
    assert.equal(Object.hasOwn(overflow, "memo"), false);
  }
});

test("legacy submissions without an email retain their memo without a new prefix", () => {
  for (const email of [undefined, ""]) {
    assert.deepEqual(
      prepareInquiryReply({ email, confirmed: false, memo: "기존 접수 메모" }),
      { email: "", memo: "기존 접수 메모" },
    );
    assert.deepEqual(
      prepareInquiryReply({ email, memo: "가".repeat(1000) }),
      { email: "", memo: "가".repeat(1000) },
    );
    assert.deepEqual(
      prepareInquiryReply({ email, memo: "가".repeat(1001) }),
      { error: "memo_too_long" },
    );
  }
  assert.deepEqual(prepareInquiryReply({}), { email: "", memo: "" });
  for (const memo of [null, 123, [], {}]) {
    assert.deepEqual(
      prepareInquiryReply({ email: REPLY_EMAIL, confirmed: true, memo }),
      { error: "invalid_memo" },
    );
  }
});

test("long Telegram symptoms cannot remove the top-level reply address or admin link", () => {
  const memo = "메".repeat(replyMemoLimit(REPLY_EMAIL));
  const prepared = prepareInquiryReply({
    email: REPLY_EMAIL,
    confirmed: true,
    memo,
  });
  const inquiry = inquiryFixture({
    symptom: "증상\n".repeat(666).trim(),
    memo: prepared.memo,
    reply_to_email: prepared.email,
  });
  const message = buildTelegramInquiryMessage(inquiry, "local-test-inquiry");
  const replyLine = "요청 회신 이메일: " + REPLY_EMAIL;

  assert.ok(inquiry.symptom.length <= 2000);
  assert.equal(inquiry.memo.length, 1000);
  assert.ok(message.includes(replyLine));
  assert.ok(message.indexOf(replyLine) < message.indexOf("┌ 고객 문의·상담 요약"));
  assert.ok(message.startsWith("🔔 수리 상담 · 확인 후 회신 요청"));
  assert.ok(message.includes("현재 이 알림의 답글은 고객 채팅으로 자동 전달되지 않습니다."));
  assert.ok(message.includes("긴 내용 일부 생략"));
  assert.ok(Array.from(message).length <= 3900);
  assert.ok(message.endsWith(ADMIN_INQUIRY_URL));
});

test("legacy Telegram notifications do not invent a reply address", () => {
  const inquiry = inquiryFixture();
  const message = buildTelegramInquiryMessage(inquiry, "legacy-local-test");

  assert.equal(message.includes("요청 회신 이메일:"), false);
  assert.equal(message.includes("undefined"), false);
  assert.ok(message.startsWith("🔔 새 온라인 접수"));
  assert.equal(message.includes("고객 채팅으로 자동 전달"), false);
  assert.ok(message.includes(inquiry.symptom));
  assert.ok(message.endsWith(ADMIN_INQUIRY_URL));
});

function moduleUrl(source) {
  return "data:text/javascript;base64," + Buffer.from(source).toString("base64");
}

let fixtureSequence = 0;

async function loadLocalInquiryModule() {
  // Load the real server module, replacing only its import boundaries.
  // The database records writes in memory; no Supabase client is imported.
  const databaseSource = [
    "export const calls = [];",
    "export const supabaseAdmin = {",
    "  from(table) {",
    "    return { insert(rows) {",
    "      const call = { table, rows: structuredClone(rows) };",
    "      calls.push(call);",
    "      return { select(columns) {",
    "        call.columns = columns;",
    "        return { async maybeSingle() {",
    "          return { data: { id: 'local-stub-inquiry' }, error: null };",
    "        } };",
    "      } };",
    "    } };",
    "  },",
    "  rpc() { throw new Error('Unexpected database RPC in local test'); },",
    "};",
    "// Isolate each test fixture: " + fixtureSequence++,
  ].join("\n");
  const databaseUrl = moduleUrl(databaseSource);
  const sourceUrl = new URL("../src/lib/onlineInquiries.js", import.meta.url);
  let source = readFileSync(sourceUrl, "utf8");
  const imports = new Map([
    ['"server-only"', JSON.stringify(moduleUrl("export {};"))],
    ['"@/lib/supabaseAdmin"', JSON.stringify(databaseUrl)],
    ['"@/lib/assistantDiscovery"', JSON.stringify(new URL("../src/lib/assistantDiscovery.js", import.meta.url).href)],
    ['"@/lib/assistantProductTriage"', JSON.stringify(new URL("../src/lib/assistantProductTriage.js", import.meta.url).href)],
    [
      '"@/lib/inquiryReply"',
      JSON.stringify(new URL("../src/lib/inquiryReply.js", import.meta.url).href),
    ],
    [
      '"@/lib/telegramInquiryMessage"',
      JSON.stringify(new URL("../src/lib/telegramInquiryMessage.js", import.meta.url).href),
    ],
  ]);
  for (const [original, replacement] of imports) {
    assert.ok(source.includes(original), "Expected local import boundary: " + original);
    source = source.replace(original, replacement);
  }
  assert.equal(source.includes("@/"), false, "An unstubbed application import was added");

  // No credentials are exposed to this module, and an accidental alert call
  // cannot use the real fetch implementation. Its rate-limit store is local.
  const isolation = [
    "const process = { env: Object.create(null) };",
    "const globalThis = { __ismileInquiryRateLimitStore: new Map() };",
    "const fetch = () => { throw new Error('Network is forbidden in local inquiry tests'); };",
  ].join("\n");
  const database = await import(databaseUrl);
  const actual = await import(moduleUrl(isolation + "\n" + source));
  return { actual, database };
}

test("the actual server validator retains the prepared memo and existing database shape", async () => {
  const { actual, database } = await loadLocalInquiryModule();
  const body = inquiryFixture({
    reply_to_email: RAW_REPLY_EMAIL,
    reply_to_confirmed: true,
  });
  const prepared = prepareInquiryReply({
    email: body.reply_to_email,
    confirmed: true,
    memo: body.memo,
  });
  const result = actual.validateInquirySubmission(body);

  assert.equal(result.error, undefined);
  assert.equal(result.replyEmail, REPLY_EMAIL);
  assert.equal(result.inquiry.memo, prepared.memo);
  assert.equal(result.telegramConsent, true);
  assert.deepEqual(Object.keys(result.inquiry).sort(), EXISTING_INQUIRY_FIELDS);
  assert.equal(Object.hasOwn(result.inquiry, "reply_to_email"), false);
  assert.equal(Object.hasOwn(result.inquiry, "reply_to_confirmed"), false);
  assert.equal(database.calls.length, 0);
});

test("the validated 1000-character memo reaches insert intact without new email columns", async () => {
  const { actual, database } = await loadLocalInquiryModule();
  const memo = "메".repeat(replyMemoLimit(REPLY_EMAIL));
  const result = actual.validateInquirySubmission(inquiryFixture({
    reply_to_email: REPLY_EMAIL,
    reply_to_confirmed: true,
    memo,
  }));
  assert.equal(result.error, undefined);
  assert.equal(result.inquiry.memo.length, 1000);
  assert.ok(result.inquiry.memo.endsWith(memo));

  const token = "00000000-0000-4000-8000-000000000001";
  const saved = await actual.insertInquiryOnce(
    result.inquiry,
    token,
    result.telegramConsent,
  );

  assert.deepEqual(saved, { inserted: true, id: "local-stub-inquiry" });
  assert.equal(database.calls.length, 1);
  const [call] = database.calls;
  assert.equal(call.table, "online_inquiries");
  assert.equal(call.columns, "id");
  assert.equal(call.rows.length, 1);
  const [row] = call.rows;
  assert.equal(row.memo, result.inquiry.memo);
  assert.equal(row.submission_token, token);
  assert.equal(row.telegram_consent, true);
  assert.deepEqual(Object.keys(row).sort(), [
    ...EXISTING_INQUIRY_FIELDS,
    "submission_token",
    "telegram_consent",
    "telegram_consent_at",
    "privacy_notice_version",
  ].sort());
  for (const field of ["replyEmail", "reply_to_email", "reply_to_confirmed"]) {
    assert.equal(Object.hasOwn(row, field), false);
  }
});

test("server validation rejects invalid, unconfirmed, or oversized reply information", async () => {
  const { actual, database } = await loadLocalInquiryModule();
  const cases = [
    { reply_to_email: "invalid", reply_to_confirmed: true },
    { reply_to_email: REPLY_EMAIL, reply_to_confirmed: false },
    { reply_to_email: REPLY_EMAIL, reply_to_confirmed: "true" },
    { reply_to_email: "", reply_to_confirmed: true },
    {
      reply_to_email: REPLY_EMAIL,
      reply_to_confirmed: true,
      memo: "메".repeat(replyMemoLimit(REPLY_EMAIL) + 1),
    },
  ];
  for (const fields of cases) {
    const result = actual.validateInquirySubmission(inquiryFixture(fields));
    assert.equal(typeof result.error, "string");
    assert.equal(Object.hasOwn(result, "inquiry"), false);
  }
  assert.equal(database.calls.length, 0);
});

test("the actual server validator remains compatible with legacy email-free requests", async () => {
  const { actual, database } = await loadLocalInquiryModule();
  for (const fields of [{}, { reply_to_email: "", reply_to_confirmed: false }]) {
    const body = inquiryFixture({ ...fields, memo: "기존 문의\n메모 유지" });
    const result = actual.validateInquirySubmission(body);

    assert.equal(result.error, undefined);
    assert.equal(result.replyEmail, "");
    assert.equal(result.inquiry.memo, body.memo);
    assert.deepEqual(Object.keys(result.inquiry).sort(), EXISTING_INQUIRY_FIELDS);
  }
  assert.equal(database.calls.length, 0);
});

test("AI Desk SMS-only follow-up requires phone authorization while legacy intake remains intact", async () => {
  const { actual } = await loadLocalInquiryModule();
  const base = inquiryFixture({
    reply_channel: "sms",
    reply_to_email: "",
    reply_to_confirmed: false,
    reply_phone_confirmed: true,
    memo: "Confirm exact compatible part and estimated price.",
  });
  const accepted = actual.validateInquirySubmission(base);
  assert.equal(accepted.error, undefined);
  assert.equal(accepted.replyEmail, "");
  assert.equal(accepted.replyChannel, "sms");
  assert.match(accepted.inquiry.memo, /Requested reply channel: SMS/u);
  assert.equal(Object.hasOwn(accepted.inquiry, "reply_channel"), false);
  assert.match(buildTelegramInquiryMessage({
    ...accepted.inquiry, reply_to_sms: true, reply_to_email: accepted.replyEmail,
  }, "local-sms"), /요청 회신 방식: 고객 연락처로 문자\(SMS\)/u);
  assert.ok(actual.validateInquirySubmission({ ...base, reply_phone_confirmed: false }).error);
  assert.ok(actual.validateInquirySubmission({ ...base, reply_channel: "other" }).error);
  assert.ok(actual.validateInquirySubmission({ ...base, reply_to_email: "unexpected@example.com" }).error);
  assert.ok(actual.validateInquirySubmission({ ...base, telegram_consent: false }).error);
  assert.ok(actual.validateInquirySubmission({ ...base, reply_channel: "email", reply_to_email: "", reply_phone_confirmed: false }).error);
});

test("AI Desk requires a consented routing marker while legacy form stays unchanged",async()=>{
  const {actual}=await loadLocalInquiryModule();
  const base=inquiryFixture({reply_to_email:REPLY_EMAIL,reply_to_confirmed:true});
  assert.equal(actual.validateInquirySubmission({...base,intake_source:"ai_desk"}).aiDeskIntake,true);
  assert.equal(actual.validateInquirySubmission(base).aiDeskIntake,false);
  assert.ok(actual.validateInquirySubmission({...base,intake_source:"ai_desk",telegram_consent:false}).error);
  assert.ok(actual.validateInquirySubmission({...base,intake_source:"forged_bot"}).error);
});

test("AI Desk phone call is separately authorized without pretending to place calls", async () => {
  const {actual}=await loadLocalInquiryModule();
  const input=inquiryFixture({
    reply_channel:"call",reply_phone_confirmed:true,
    reply_to_email:"",reply_to_confirmed:false,
  });
  const valid=actual.validateInquirySubmission(input);
  assert.equal(valid.error,undefined);
  assert.equal(valid.replyChannel,"call");
  assert.match(valid.inquiry.memo,/Requested reply channel: PHONE CALL/);
  assert.match(buildTelegramInquiryMessage({...valid.inquiry,reply_to_call:true},"555"),/연락처로 직접 전화/);
  assert.ok(actual.validateInquirySubmission({...input,reply_phone_confirmed:false}).error);
});

test("AI Desk rejects Galaxy contacts before storage while ordinary intake validation remains compatible",async()=>{
  const {actual}=await loadLocalInquiryModule();
  const base=inquiryFixture({reply_to_email:REPLY_EMAIL,reply_to_confirmed:true,telegram_consent:true});
  for(const data of [
    {...base,intake_source:"ai_desk",device:"갤럭시탭 S9"},
    {...base,intake_source:"ai_desk",model:"Samsung Galaxy Book4 Pro"},
    {...base,intake_source:"ai_desk",symptom:"갤럭시 S24 액정교체 가능해요?"},
  ])assert.match(actual.validateInquirySubmission(data).error,/갤럭시/u);
  // Normal legacy intake must not be rewired or marked as AI Desk.
  assert.equal(actual.validateInquirySubmission(base).aiDeskIntake,false);
});
