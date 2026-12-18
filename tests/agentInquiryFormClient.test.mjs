import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test, { before } from "node:test";
import vm from "node:vm";
import * as reply from "../src/lib/inquiryReply.js";
import * as handoff from "../src/lib/assistantChatHandoff.js";
import * as training from "../src/lib/assistantRepairTraining.js";

const require = createRequire(import.meta.url);
const swc = require("next/dist/build/swc");
let code;
before(async () => {
  await swc.loadBindings();
  const source = await readFile(new URL("../src/components/AgentInquiryForm.jsx", import.meta.url), "utf8");
  code = (await swc.transform(source, {
    filename: "AgentInquiryForm.jsx",
    jsc: { target: "es2022", parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } },
    module: { type: "commonjs" },
  })).code;
});

// Exercise the real form's handlers with in-memory intake and analytics mocks.
// This harness does not contact a live API, notification service or mailbox.
function formHarness(props) {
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
  const jsx = (type, props, key) => ({ type, props: props || {}, key });
  const component = { exports: {} };
  vm.runInNewContext(code, {
    module: component, exports: component.exports,
    window: { setTimeout: (callback) => { queueMicrotask(callback); return 1; }, clearTimeout() {}, requestAnimationFrame: (callback) => queueMicrotask(callback) },
    require(name) {
      if (name === "react") return hooks;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      if (name === "next/link") return { __esModule: true, default: "a" };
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
  });
  h.render = () => {
    h.index = 0;
    h.effects = [];
    h.tree = component.exports.default(props);
    h.effects.forEach((effect) => effect());
  };
  const walk = (node) => Array.isArray(node) ? node.flatMap(walk) : node && typeof node === "object" ? [node, ...walk(node.props?.children)] : [];
  const text = (node) => Array.isArray(node) ? node.map(text).join("") : node && typeof node === "object" ? text(node.props?.children) : node == null || typeof node === "boolean" ? "" : String(node);
  h.find = (predicate) => walk(h.tree).find(predicate);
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
  assert.ok(h.text().includes("ONE HOUR"));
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
