import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test, { before } from "node:test";
import vm from "node:vm";
import * as timing from "../src/lib/assistantRecheckTiming.js";
import * as reply from "../src/lib/inquiryReply.js";
import * as handoff from "../src/lib/assistantChatHandoff.js";
import * as training from "../src/lib/assistantRepairTraining.js";

const require = createRequire(import.meta.url);
const swc = require("next/dist/build/swc");
let code, followupCode;
async function compile(filename) {
  const source = await readFile(new URL("../src/components/" + filename, import.meta.url), "utf8");
  return (await swc.transform(source, {
    filename,
    jsc: { target: "es2022", parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } },
    module: { type: "commonjs" },
  })).code;
}
before(async () => {
  await swc.loadBindings();
  code = await compile("AgentInquiryForm.jsx");
  followupCode = await compile("AssistantFollowupChoice.jsx");
});

// Exercise the real form's handlers with in-memory intake and analytics mocks.
// This harness does not contact a live API, notification service or mailbox.
function formHarness(props, website = false) {
  const h = { hooks: [], index: 0, effects: [], queued: false, submissions: [], events: [], tree: null, submitResult: async () => ({ inserted: true }) };
  const equal = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const schedule = () => {
    if (h.queued) return;
    h.queued = true;
    queueMicrotask(() => { h.queued = false; h.render(); });
  };
  const hooks = {
    useState(initial) {
      const index = h.index++;
      if (!h.hooks[index]) h.hooks[index] = { value: typeof initial === "function" ? initial() : initial };
      return [h.hooks[index].value, (next) => {
        const value = typeof next === "function" ? next(h.hooks[index].value) : next;
        if (!Object.is(value, h.hooks[index].value)) { h.hooks[index].value = value; schedule(); }
      }];
    },
    useRef(initial) {
      const index = h.index++;
      if (!h.hooks[index]) h.hooks[index] = { current: initial };
      return h.hooks[index];
    },
    useEffect(effect, dependencies) {
      const index = h.index++;
      const previous = h.hooks[index];
      if (!previous || !equal(previous.dependencies, dependencies)) {
        h.hooks[index] = { dependencies };
        h.effects.push(effect);
      }
    },
  };
  const jsx = (type, props, key) => website && typeof type === "function"
    ? type(props) : ({ type, props: props || {}, key });
  const component = { exports: {} };
  const context = {
    module: component, exports: component.exports,
    crypto: globalThis.crypto,
    fetch: async (path, options) => {
      assert.equal(path, "/api/assistant-followups");
      h.submissions.push(JSON.parse(options.body));
      return h.submitResult();
    },
    window: { setTimeout: (callback) => { queueMicrotask(callback); return 1; }, clearTimeout() {}, requestAnimationFrame: (callback) => queueMicrotask(callback) },
    require(name) {
      if (name === "./AgentInquiryForm") return component.exports;
      if (name === "react") return hooks;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      if (name === "next/link") return { __esModule: true, default: "a" };
      if (name === "@/lib/assistantRecheckTiming") return timing;
      if (name === "@/lib/inquiryReply") return reply;
      if (name === "@/lib/assistantChatHandoff") return handoff;
      if (name === "@/lib/assistantRepairTraining") return training;
      if (name === "@/lib/assistantContact") return { ASSISTANT_EMAIL: "shop@example.com" };
      if (name === "@/lib/branchSeo") return { branchSlugs: ["gangbyeon", "seolleung", "sindorim"], branchSeo: { gangbyeon: { shortName: "강변점" }, seolleung: { shortName: "선릉점" }, sindorim: { shortName: "신도림점" } } };
      if (name === "@/components/GoogleAnalyticsTracker") return { trackGoogleInquiryEvent: (...args) => h.events.push(args), trackGoogleLead: (...args) => h.events.push(args) };
      if (name === "@/components/NaverConversionTracker") return { trackNaverLead: () => h.events.push(["naver-lead"]) };
      if (name === "@/lib/inquiryClient") return {
        createInquirySubmissionToken: () => "in-memory-submission-token",
        submitOnlineInquiry: async (payload, token) => { h.submissions.push({ payload: structuredClone(payload), token }); return h.submitResult(); },
      };
      if (name === "@/app/assistant/page.module.css") return new Proxy({}, { get: (_, key) => key });
      throw new Error(`Unexpected dependency: ${name}`);
    },
  };
  vm.runInNewContext(code, context);
  const followup = { exports: {} };
  if (website) vm.runInNewContext(followupCode, { ...context, module: followup, exports: followup.exports });
  h.render = () => {
    h.index = 0;
    h.effects = [];
    h.tree = (website ? followup : component).exports.default(props);
    h.effects.forEach((effect) => effect());
  };
  const walk = (node) => Array.isArray(node) ? node.flatMap(walk) : node && typeof node === "object" ? [node, ...walk(node.props?.children)] : [];
  const text = (node) => Array.isArray(node) ? node.map(text).join("") : node && typeof node === "object" ? text(node.props?.children) : node == null || typeof node === "boolean" ? "" : String(node);
  h.find = (predicate) => walk(h.tree).find(predicate);
  h.button = (title) => h.find(node => node.type === "button" && text(node).includes(title));
  h.inputs = () => walk(h.tree).filter(node => ["input", "textarea", "select"].includes(node.type));
  h.field = (name) => h.find((node) => ["input", "textarea", "select"].includes(node.type) && node.props.name === name);
  h.text = () => text(h.tree);
  h.flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
  h.change = async (name, value) => {
    const field = h.field(name);
    field.props.onChange({ target: { name, value, type: field.props.type, checked: value } });
    await h.flush();
  };
  h.submit = async () => { await h.find((node) => node.type === "form").props.onSubmit({ preventDefault() {} }); await h.flush(); };
  h.render();
  return h;
}

async function fillAuthorizedContact(h) {
  await h.change("customer_name", "Test customer");
  await h.change("phone", "010-0000-0000");
  await h.change("reply_to_email", "Authorized.Agent@EXAMPLE.COM");
  await h.change("reply_to_confirmed", true);
  await h.change("privacy_consent", true);
  await h.change("telegram_consent", true);
}

test("a staff draft preserves overlength text, extracts no contacts and cannot submit until edited", async () => {
  const fullDraft = `Owner review\n${"Unresolved question. ".repeat(130)}\nMentioned customer@example.com and 010-1111-2222`;
  const h = formHarness({ reviewDraft: true, initialBranch: "gangbyeon", initialSymptom: fullDraft });
  await h.flush();
  assert.equal(h.field("symptom").props.value, fullDraft);
  assert.equal(h.field("symptom").props.maxLength, undefined);
  assert.equal(h.field("symptom").props["aria-invalid"], true);
  assert.equal(h.field("phone").props.value, "");
  assert.equal(h.field("reply_to_email").props.value, "");
  assert.equal(h.field("customer_name").props.value, "");
  for (const name of ["reply_to_confirmed", "privacy_consent", "telegram_consent"]) assert.equal(h.field(name).props.checked, false);
  assert.equal(h.field("preferred_branch").props.disabled, undefined);
  assert.equal(h.field("preferred_branch").props.value, "강변점");
  assert.ok(h.text().includes("Confirm it with the customer"));
  await h.change("preferred_branch", "선릉점");
  assert.equal(h.field("preferred_branch").props.value, "선릉점");
  assert.ok(h.text().includes("DRAFT · NOT SUBMITTED"));
  assert.equal(h.submissions.length, 0);
  await fillAuthorizedContact(h);
  assert.equal(h.find((node) => node.type === "button" && node.props.type === "submit").props.disabled, true);
  await h.submit(); // A direct event still cannot bypass the length guard.
  assert.equal(h.submissions.length, 0);
  assert.equal(h.field("symptom").props.value, fullDraft);
  assert.ok(h.text().includes("The full draft is retained"));
  await h.change("symptom", "Model number not yet confirmed. Owner: confirm compatible panel and exact price.");
  await h.change("model", "Unknown");
  assert.equal(h.find((node) => node.type === "button" && node.props.type === "submit").props.disabled, false);
  await h.submit();
  assert.equal(h.submissions.length, 1);
  assert.equal(h.submissions[0].payload.model, "Unknown");
  assert.equal(h.submissions[0].payload.preferred_branch, "선릉점");
  assert.equal(h.submissions[0].payload.reply_to_email, "Authorized.Agent@example.com");
  assert.equal(h.submissions[0].payload.symptom, "Model number not yet confirmed. Owner: confirm compatible panel and exact price.");
  assert.ok(h.text().includes("RECEIPT CONFIRMED"));
  assert.ok(h.text().includes("Preferred visit/intake branch:"));
  assert.ok(h.text().includes("선릉점"));
  assert.ok(h.text().includes("no email has been sent"));
  assert.equal(h.text().includes("DRAFT · NOT SUBMITTED"), false);
  const analytics = JSON.stringify(h.events);
  assert.equal(analytics.includes("Authorized.Agent"), false);
  assert.equal(analytics.includes("Unresolved question"), false);
});

test("expired staff drafts are blocked even when a former submit handler is called", async () => {
  let current = true;
  const h = formHarness({ reviewDraft: true, initialBranch: "gangbyeon", initialSymptom: "Exact panel needs confirmation.", isDraftCurrent: () => current });
  await h.flush();
  await fillAuthorizedContact(h);
  current = false;
  await h.submit();
  assert.equal(h.submissions.length, 0);
  assert.ok(h.text().includes("This chat has ended or expired"));
});

test("product-specific identification hints keep unknown models and contacts optional during draft preparation", async () => {
  const h = formHarness({ reviewDraft: true, initialBranch: "gangbyeon", initialSymptom: "Confirm the questions that remain unanswered." });
  await h.flush();
  assert.ok(h.text().includes("For every device"));
  const devices = ["iPhone", "iPad", "MacBook", "iMac", "Apple Watch", "Surface", "Windows laptop", "Tablet", "Other"];
  for (const device of devices) {
    await h.change("device", device);
    assert.ok(h.text().includes(training.ASSISTANT_MODEL_HINTS[device] || training.ASSISTANT_MODEL_HINTS.default));
    assert.ok(h.text().includes("Enter Unknown if you cannot check it"));
    assert.ok(h.text().includes("do not guess or provide IMEI"));
    assert.notEqual(h.field("model").props.required, true);
    assert.equal(h.field("model").props.value, "");
    assert.equal(h.field("phone").props.value, "");
    assert.equal(h.field("reply_to_email").props.value, "");
    assert.equal(h.field("privacy_consent").props.checked, false);
    assert.equal(h.field("telegram_consent").props.checked, false);
  }
  assert.equal(h.submissions.length, 0);
});

test("an uncertain intake receipt preserves its immutable request and never presents it as an unsubmitted draft", async () => {
  const h = formHarness({ reviewDraft: true, initialBranch: "gangbyeon", initialSymptom: "Confirm exact Lenovo parts and price." });
  await h.flush();
  await fillAuthorizedContact(h);
  h.submitResult = async () => { throw new TypeError("Simulated interrupted intake acknowledgement"); };
  await h.submit();
  assert.equal(h.submissions.length, 1);
  assert.ok(h.text().includes("RECEIPT UNCONFIRMED"));
  assert.equal(h.text().includes("DRAFT · NOT SUBMITTED"), false);
  assert.equal(h.find((node) => node.type === "fieldset").props.disabled, true);
  h.submitResult = async () => ({ inserted: false, duplicate: true });
  await h.submit();
  assert.equal(h.submissions.length, 2);
  assert.deepEqual(h.submissions[0], h.submissions[1]);
  assert.ok(h.text().includes("RECEIPT CONFIRMED"));
});

test("no chat branch requires an explicit final selection before staff submission", async () => {
  const h = formHarness({ reviewDraft: true, initialBranch: "", initialSymptom: "Synthetic staff review request" });
  await h.flush();
  assert.equal(h.field("preferred_branch").props.value, "");
  assert.equal(h.field("preferred_branch").props.disabled, undefined);
  assert.ok(h.text().includes("Choose the branch the customer prefers"));
  await fillAuthorizedContact(h);
  await h.submit();
  assert.equal(h.submissions.length, 0);
  await h.change("preferred_branch", "신도림점");
  await h.submit();
  assert.equal(h.submissions.length, 1);
  assert.equal(h.submissions[0].payload.preferred_branch, "신도림점");
  assert.ok(h.text().includes("RECEIPT CONFIRMED"));
});

test("declining delegated contact consent never submits a staff inquiry or creates an automatic reminder",async()=>{
  const h=formHarness({reviewDraft:true,initialBranch:"gangbyeon",initialSymptom:"Please confirm the parts cost."});
  await h.flush();
  const decline=h.find(node=>node.type==="button" && h.text(node).includes("Decline contact sharing"));
  assert.ok(decline,"non-consenting customers must have a distinct safe path");
  decline.props.onClick();
  await h.flush();
  assert.equal(h.submissions.length,0);
  assert.ok(h.text().includes("No staff inquiry was submitted"));
  assert.ok(h.text().includes("No automatic reminder will be sent"));
  assert.ok(h.text().includes("no private ticket"));
  assert.doesNotMatch(h.text(), /ONE HOUR/);
  assert.ok(h.text().includes("If the question was answered, thank you"));
  assert.ok(h.text().includes("posted hours"));
  assert.equal(h.text().includes("24 hours"),false);
  assert.equal(h.field("privacy_consent").props.checked,false);
  assert.equal(h.field("telegram_consent").props.checked,false);
});

test("SMS-only AI Desk follow-up collects authorized phone and never invents an email", async () => {
  const h = formHarness({ initialBranch: "seolleung", initialSymptom: "Confirm exact repair cost and parts stock." });
  await h.flush();
  assert.equal(h.field("reply_channel").props.value, "email");
  await h.change("reply_channel", "sms");
  assert.equal(h.field("reply_to_email"), undefined);
  assert.equal(h.field("reply_phone_confirmed").props.checked, false);
  await h.change("customer_name", "Authorized customer");
  await h.change("phone", "010-0000-0000");
  await h.change("privacy_consent", true);
  await h.change("telegram_consent", true);
  await h.submit();
  assert.equal(h.submissions.length, 0, "missing explicit SMS authorization must block submission");
  await h.change("reply_phone_confirmed", true);
  await h.submit();
  assert.equal(h.submissions.length, 1);
  const payload = h.submissions[0].payload;
  assert.equal(payload.reply_channel, "sms");
  assert.equal(payload.reply_phone_confirmed, true);
  assert.equal(payload.reply_to_email, "");
  assert.equal(payload.reply_to_confirmed, false);
  assert.equal(payload.phone, "010-0000-0000");
  assert.equal(payload.preferred_branch, "선릉점");
  assert.ok(h.text().includes("No SMS was sent automatically"));
  assert.ok(h.text().includes("Telegram delivery was not confirmed"));
});

test("guided direct draft follows corrections, requires fresh consent and preserves customer edits", async () => {
  const props = {
    guideActor: "customer_ai", initialBranch: "seolleung", initialDevice: "iPhone",
    initialModel: "아이폰 15 프로", initialSymptom: "액정 수리비와 재고 문의",
  };
  const h = formHarness(props);
  await fillAuthorizedContact(h);
  await h.change("symptom", "터치 정상, 액정 견적 문의");
  Object.assign(props, { initialBranch: "gangbyeon", initialModel: "아이폰 15 프로 맥스", initialSymptom: "낙하 후 터치 정상. 부품 재고 문의" });
  h.render();
  await h.flush();
  assert.equal(h.field("preferred_branch").props.value, "강변점");
  assert.equal(h.field("model").props.value, props.initialModel);
  assert.equal(h.field("symptom").props.value, "터치 정상, 액정 견적 문의");
  assert.equal(h.field("phone").props.value, "010-0000-0000");
  for (const key of ["privacy_consent", "telegram_consent", "reply_to_confirmed"]) assert.equal(h.field(key).props.checked, false);
  await fillAuthorizedContact(h);
  await h.submit();
  assert.equal(h.submissions.length, 0);
  h.button("새 상담 내용 반영").props.onClick();
  await h.flush();
  assert.equal(h.field("symptom").props.value, props.initialSymptom);
  assert.equal(h.field("privacy_consent").props.checked, false);
  await h.change("model", "직접 입력한 모델");
  props.initialModel = "아이폰 16";
  h.render();
  await h.flush();
  h.button("직접 수정한 내용 유지").props.onClick();
  await h.flush();
  await fillAuthorizedContact(h);
  await h.submit();
  assert.equal(h.submissions[0].payload.model, "직접 입력한 모델");
  assert.equal(h.submissions[0].payload.symptom, props.initialSymptom);
});

test("private website draft updates fields and freezes retries including after a rejected retry", async () => {
  const locks = [];
  const props = {
    actor: "customer_ai", initialBranch: "seolleung", initialQuestion: "기기 수리 문의",
    onSubmissionLockChange: lock => locks.push(lock),
  };
  const h = formHarness(props, true);
  h.button("홈페이지에 재방문").props.onClick();
  await h.flush();
  assert.equal(h.inputs()[2].props.value, "");
  const consent = async () => {
    for (const checkbox of h.inputs().filter(node => node.props.type === "checkbox")) {
      checkbox.props.onChange({target: {checked: true}});
      await h.flush();
    }
  };
  await consent();
  Object.assign(props, {initialBranch: "gangbyeon", initialDevice: "Surface", initialModel: "서피스 프로 9", initialQuestion: "액정 교체\n터치 정상"});
  h.render();
  await h.flush();
  assert.deepEqual(h.inputs().slice(0, 5).map(node => node.props.value), ["gangbyeon", "customer_ai", "Surface", "서피스 프로 9", "액정 교체\n터치 정상"]);
  assert.equal(h.inputs()[5].props.checked, false);
  assert.equal(h.inputs()[6].props.checked, false);
  await h.submit();
  assert.equal(h.submissions.length, 0);
  await consent();
  h.submitResult = async () => { throw new Error("offline test"); };
  await h.submit();
  assert.equal(h.submissions[0].question, "액정 교체 터치 정상");
  assert.equal(h.button("직접 회신받기").props.disabled, true);
  props.initialModel = "다른 기기";
  h.render();
  await h.flush();
  assert.equal(h.inputs()[3].props.value, "서피스 프로 9");
  h.submitResult = async () => ({ ok:false, status:400, json:async () => ({error:"rejected retry"}) });
  await h.submit();
  assert.deepEqual(h.submissions[0], h.submissions[1]);
  assert.equal(h.button("직접 회신받기").props.disabled, true);
  assert.ok(locks.every(Boolean));
  h.submitResult = async () => ({ok:true, status:200, json:async () => ({ok:true, id:h.submissions[0].requestId})});
  await h.submit();
  assert.deepEqual(h.submissions[0], h.submissions[2]);
  assert.ok(h.text().includes("비공개 문의 저장됨"));
  assert.equal(h.button("직접 회신받기").props.disabled, true);
});

test("guided reply shortcuts choose only a channel, preserve edits and require new consent", async () => {
  const props = {
    requestedReply: { channel:"call", sequence:1 }, guideActor:"customer_ai", initialBranch:"seolleung",
    initialDevice:"Windows laptop", initialModel:"16Z90R-GA56K", initialSymptom:"액정 수리 문의",
  };
  const h = formHarness(props, true);
  await h.flush();
  assert.equal(h.button("직접 회신받기").props["aria-pressed"],true);
  assert.equal(h.field("reply_channel").props.value,"call");
  assert.equal(h.field("phone").props.value,"");
  assert.equal(h.field("reply_to_email"),undefined);
  assert.equal(h.field("reply_phone_confirmed").props.checked,false);
  assert.ok(h.text().includes("담당자에게 문의 접수"));
  await h.change("reply_channel","email");
  await h.change("symptom","사용자가 수정한 질문");
  await fillAuthorizedContact(h);
  props.requestedReply = {channel:"call", sequence:1};
  h.render();
  await h.flush();
  assert.equal(h.field("reply_channel").props.value,"email");
  assert.equal(h.field("reply_to_confirmed").props.checked,true);
  props.requestedReply = {channel:"sms", sequence:2};
  props.initialBranch = "gangbyeon";
  h.render();
  await h.flush();
  assert.equal(h.field("preferred_branch").props.value,"강변점");
  assert.equal(h.field("symptom").props.value,"사용자가 수정한 질문");
  assert.equal(h.field("reply_channel").props.value,"sms");
  assert.equal(h.field("phone").props.value,"010-0000-0000");
  for (const name of ["privacy_consent","telegram_consent","reply_phone_confirmed"]) assert.equal(h.field(name).props.checked,false);
  await h.submit();
  assert.equal(h.submissions.length,0);
  await h.change("reply_channel","email");
  assert.equal(h.field("reply_to_email").props.value,"Authorized.Agent@EXAMPLE.COM");
  assert.equal(h.field("reply_to_confirmed").props.checked,false);
  await h.change("reply_channel","sms");
  for (const name of ["privacy_consent","telegram_consent","reply_phone_confirmed"]) await h.change(name,true);
  h.submitResult = async () => ({inserted:true, telegramNotification:"sent",telegramDestination:"ai_desk_owner_bot"});
  await h.submit();
  assert.equal(h.submissions.length,1);
  assert.equal(h.submissions[0].payload.reply_to_email,"");
  assert.equal(h.submissions[0].payload.reply_channel,"sms");
  assert.ok(h.text().includes("담당자의 열람 여부는 확인되지 않았습니다"));
  assert.ok(h.text().includes("문자 회신 요청"));
});

test("direct receipt retries remain unchanged despite new reply requests", async () => {
  const props = {
    guideActor:"self", initialBranch:"seolleung", initialSymptom:"액정 수리 문의",
    requestedReply:{channel:"email", sequence:1},
  };
  const h = formHarness(props);
  await fillAuthorizedContact(h);
  props.active = false;
  h.render();
  await h.flush();
  props.active = true;
  h.render();
  await h.flush();
  for (const name of ["privacy_consent","telegram_consent","reply_to_confirmed"]) assert.equal(h.field(name).props.checked,false);
  await fillAuthorizedContact(h);
  h.submitResult = async () => { throw new Error("offline"); };
  await h.submit();
  assert.ok(h.text().includes("같은 문의로 접수 확인"));
  props.requestedReply = { channel:"call",sequence:2 };
  h.render();
  await h.flush();
  assert.equal(h.field("reply_channel").props.value,"email");
  h.submitResult = async () => ({inserted:false,duplicate:true});
  await h.submit();
  assert.deepEqual(h.submissions[1],h.submissions[0]);
  assert.ok(h.text().includes("이메일 회신 요청"));
  assert.ok(h.text().includes("텔레그램 알림 전달은 확인되지 않았습니다"));
});

test("private reply shortcut opens a populated unsent draft and distinguishes Telegram outcomes", async () => {
  for (const notification of ["sent","unconfirmed"]) {
    const props = {
      requestedReply:{channel:"website",sequence:1}, actor:"customer_ai", initialBranch:"seolleung",
      initialDevice:"Windows laptop", initialModel:"16Z90R-GA56K", initialQuestion:"액정 교체 비용 문의",
    };
    const h = formHarness(props,true);
    await h.flush();
    assert.equal(h.button("홈페이지에 재방문").props["aria-pressed"],true);
    assert.deepEqual(h.inputs().slice(0,5).map(input=>input.props.value),
      [props.initialBranch,props.actor,props.initialDevice,props.initialModel,props.initialQuestion]);
    const consents = h.inputs().filter(input=>input.props.type==="checkbox");
    assert.deepEqual(consents.map(input=>input.props.checked),[false,false]);
    assert.equal(h.submissions.length,0);
    for (const checkbox of consents) {
      await h.submit();
      assert.equal(h.submissions.length,0);
      checkbox.props.onChange({target:{checked:true}});
      await h.flush();
    }
    assert.equal(h.submissions.length,0);
    h.submitResult = async () => ({ok:true,status:201,json:async()=>({
      ok:true,id:h.submissions[0].requestId,recheckAdvice:"다음 날 영업 시작 후 조회해 주세요.",expiresAt:"2027-01-04T02:00:00.000Z",notification,
    })});
    await h.submit();
    assert.equal(h.submissions.length,1);
    assert.equal(h.submissions[0].model,props.initialModel);
    assert.equal(h.submissions[0].question,props.initialQuestion);
    assert.ok(h.text().includes("비공개 문의 저장됨"));
    assert.ok(h.text().includes("비공개 답변 재조회"));
    assert.ok(h.text().includes("평균 30분 이내"));
    assert.ok(h.text().includes("다음 날 영업 시작 후 조회해 주세요."));
    assert.ok(h.text().includes("자동 알림은 없습니다"));
    assert.equal(h.text().includes("담당자의 열람 여부는 확인되지 않습니다"),notification==="sent");
    assert.equal(h.text().includes("텔레그램 전달이 확인되지 않았습니다"),notification!=="sent");
  }
});
