import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test, { before } from "node:test";
import vm from "node:vm";
import * as handoff from "../src/lib/assistantChatHandoff.js";

const require = createRequire(import.meta.url);
const swc = require("next/dist/build/swc");
const STORAGE_KEY = "ismile_ai_desk_chat_v1";
const TEST_TOKEN = "a".repeat(64);
const BRANCHES = ["gangbyeon", "seolleung", "sindorim"];
let componentCode;

before(async () => {
  await swc.loadBindings();
  const source = await readFile(new URL("../src/components/AgentChat.jsx", import.meta.url), "utf8");
  const result = await swc.transform(source, {
    filename: "AgentChat.jsx",
    jsc: { target: "es2022", parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } },
    module: { type: "commonjs" },
  });
  componentCode = result.code;
});

// All requests terminate in this in-memory server. No credentials, live API,
// mail transport, browser installation, or repository-specific path is used.
function fakeServer() {
  const server = { available: true, session: null, messages: [], calls: [], sendMode: "ok", closeFail: false, createFail: false };
  server.fetch = async (path, options = {}) => {
    assert.ok(path.startsWith("/api/assistant-chat/"));
    const body = options.body ? JSON.parse(options.body) : null;
    server.calls.push({ path, method: options.method, body, authorization: options.headers?.Authorization });
    const ok = (data, status = 200) => ({ ok: true, status, json: async () => ({ ok: true, ...data }) });

    if (path.endsWith("/status")) return ok({
      available: server.available, reason: server.available ? "ready" : "not_configured",
      limits: { maxMessageChars: 4000, maxTurns: 20 }, retentionDays: 7,
    });
    if (path === "/api/assistant-chat/sessions") {
      assert.equal(body.privacyConsent, true);
      assert.equal("text" in body, false);
      assert.equal("message" in body, false);
      server.session = {
        id: randomUUID(), status: "open", expiresAt: new Date(Date.now() + 604800000).toISOString(),
        context: { branch: body.branch || "", reference: null },
      };
      if (server.createFail) { server.createFail = false; throw new TypeError("Simulated lost create acknowledgement"); }
      return ok({ session: server.session, token: TEST_TOKEN }, 201);
    }

    assert.equal(options.headers.Authorization, `Bearer ${TEST_TOKEN}`);
    assert.equal(path.includes(TEST_TOKEN), false);
    if (path.endsWith("/messages")) {
      if (server.rejectNext) {
        const rejected = server.rejectNext;
        server.rejectNext = null;
        if (rejected.code === "worker_offline") server.available = false;
        return { ok: false, status: rejected.status, json: async () => ({ ok: false, code: rejected.code, message: "Synthetic rejection" }) };
      }
      if (server.sendMode === "unrecorded") { server.sendMode = "ok"; throw new TypeError("Simulated interrupted request"); }
      const existing = server.messages.find((message) => message.id === body.clientMessageId);
      if (!existing) server.messages.push({
        id: body.clientMessageId, clientMessageId: body.clientMessageId, role: "user", content: body.text,
        state: "queued", createdAt: new Date().toISOString(), replyTo: null,
      });
      else assert.equal(existing.content, body.text);
      if (server.sendMode === "lostAck") { server.sendMode = "ok"; throw new TypeError("Simulated lost message acknowledgement"); }
      return ok({ messageId: body.clientMessageId, state: "queued", deduplicated: Boolean(existing) });
    }
    if (path.endsWith("/close")) {
      if (server.closeFail) throw new TypeError("Simulated close timeout");
      server.session = { ...server.session, status: "closed" };
      return ok({ session: server.session });
    }
    assert.equal(path, `/api/assistant-chat/sessions/${server.session.id}`);
    const readResult = ok({
      session: structuredClone(server.session), messages: structuredClone(server.messages),
      available: server.available, reason: server.available ? "ready" : "worker_offline",
    });
    if (server.holdRead) {
      server.holdRead = false;
      return new Promise((resolve) => { server.releaseRead = () => resolve(readResult); });
    }
    return readResult;
  };
  return server;
}

// A small hooks/event harness exercises the real component's async handlers.
// This is not a DOM, React-concurrency, layout, or browser accessibility test.
// The separate SSR test below uses the actual installed React renderer.
function eventHarness(server, stored = new Map()) {
  const harness = { hooks: [], index: 0, effects: [], tree: null, active: true, queued: false, timers: new Map(), nextTimer: 1, now: Date.now(), stored, props: { initialBranch: "gangbyeon" } };
  const sameDependencies = (left, right) => left && right && left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
  const renderLater = () => {
    if (harness.queued || !harness.active) return;
    harness.queued = true;
    queueMicrotask(() => { harness.queued = false; if (harness.active) harness.render(); });
  };
  const hooks = {
    useState(initial) {
      const index = harness.index++;
      if (!harness.hooks[index]) harness.hooks[index] = { value: typeof initial === "function" ? initial() : initial };
      return [harness.hooks[index].value, (value) => {
        const next = typeof value === "function" ? value(harness.hooks[index].value) : value;
        if (!Object.is(next, harness.hooks[index].value)) { harness.hooks[index].value = next; renderLater(); }
      }];
    },
    useRef(initial) {
      const index = harness.index++;
      if (!harness.hooks[index]) harness.hooks[index] = { current: initial };
      return harness.hooks[index];
    },
    useCallback(callback, dependencies) {
      const index = harness.index++;
      if (!harness.hooks[index] || !sameDependencies(harness.hooks[index].dependencies, dependencies)) harness.hooks[index] = { callback, dependencies };
      return harness.hooks[index].callback;
    },
    useEffect(effect, dependencies) {
      const index = harness.index++;
      const previous = harness.hooks[index];
      if (!previous || !sameDependencies(previous.dependencies, dependencies)) {
        harness.hooks[index] = { dependencies, cleanup: previous?.cleanup };
        harness.effects.push(() => { previous?.cleanup?.(); harness.hooks[index].cleanup = effect(); });
      }
    },
  };
  const jsx = (type, props, key) => ({ type, props: props || {}, key });
  const listeners = new Map();
  const document = {
    hidden: false,
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: (name, callback) => { if (listeners.get(name) === callback) listeners.delete(name); },
  };
  const window = {
    sessionStorage: { getItem: (key) => stored.get(key) || null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) },
    crypto: { randomUUID },
    setTimeout: (callback, delay = 0) => { const id = harness.nextTimer++; harness.timers.set(id, { callback, at: harness.now + delay }); return id; },
    clearTimeout: (id) => harness.timers.delete(id),
    requestAnimationFrame: (callback) => { queueMicrotask(callback); return 0; },
  };
  const componentModule = { exports: {} };
  vm.runInNewContext(componentCode, {
    module: componentModule, exports: componentModule.exports, window, document, AbortController,
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [harness.now])); }
      static now() { return harness.now; }
    },
    navigator: { clipboard: { writeText: async () => {} } }, fetch: server.fetch,
    require(name) {
      if (name === "react") return hooks;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      if (name === "@/lib/branchSeo") return { branchSlugs: BRANCHES };
      if (name === "@/lib/assistantChatHandoff") return handoff;
      if (name === "./AgentInquiryForm") return { __esModule: true, default: "AgentInquiryForm" };
      if (name === "./OwnerReviewReplies") return { __esModule: true, default: "OwnerReviewReplies" };
      if (name === "./AgentChat.module.css") return new Proxy({}, { get: (_, key) => key });
      throw new Error(`Unexpected component dependency: ${name}`);
    },
  });
  harness.render = () => {
    harness.index = 0;
    harness.effects = [];
    harness.tree = componentModule.exports.default(harness.props);
    const effects = harness.effects;
    harness.effects = [];
    effects.forEach((effect) => effect());
  };
  const walk = (node) => Array.isArray(node) ? node.flatMap(walk) : node && typeof node === "object" ? [node, ...walk(node.props?.children)] : [];
  const text = (node) => {
    if (Array.isArray(node)) return node.map(text).join("");
    if (node && typeof node === "object") return node.props?.["aria-hidden"] ? "" : text(node.props?.children);
    return node == null || typeof node === "boolean" ? "" : String(node);
  };
  harness.find = (predicate) => walk(harness.tree).find(predicate);
  harness.text = () => text(harness.tree);
  harness.button = (label) => harness.find((element) => element.type === "button" && text(element) === label);
  harness.flush = async () => { for (let index = 0; index < 60; index++) await Promise.resolve(); };
  harness.advance = async (milliseconds) => {
    harness.now += milliseconds;
    for (let rounds = 0; rounds < 20; rounds++) {
      const ready = [...harness.timers].filter(([, timer]) => timer.at <= harness.now);
      if (!ready.length) break;
      for (const [id, timer] of ready) { harness.timers.delete(id); timer.callback(); }
      await harness.flush();
    }
  };
  harness.start = async () => { harness.render(); await harness.advance(0); await harness.flush(); };
  harness.draft = async (value) => { harness.find((element) => element.type === "textarea").props.onChange({ target: { value } }); await harness.flush(); };
  harness.consent = async () => { harness.find((element) => element.type === "input" && element.props.type === "checkbox").props.onChange({ target: { checked: true } }); await harness.flush(); };
  harness.submit = async () => { await harness.find((element) => element.type === "form").props.onSubmit({ preventDefault() {} }); await harness.flush(); };
  harness.click = async (label) => { const button = harness.button(label); assert.ok(button, `Button: ${label}`); await button.props.onClick(); await harness.flush(); };
  harness.hide = async (hidden) => { document.hidden = hidden; listeners.get("visibilitychange")?.(); await harness.flush(); };
  harness.unmount = () => {
    if (!harness.active) return;
    harness.active = false;
    harness.hooks.forEach((hook) => hook?.cleanup?.());
  };
  return harness;
}

async function startHarness(t, server, stored) {
  const harness = eventHarness(server, stored);
  t.after(() => harness.unmount());
  await harness.start();
  return harness;
}

test("chat allows an offline draft but never submits it", async (t) => {
  const server = fakeServer();
  server.available = false;
  const harness = await startHarness(t, server);
  await harness.draft("Draft while disconnected");
  await harness.consent();
  assert.equal(harness.button("Send question").props.disabled, true);
  await harness.submit();
  assert.equal(server.calls.some((call) => call.method === "POST"), false);
  assert.ok(harness.text().includes("Chat is not connected yet"));
});

test("lost session-create acknowledgement never transmits the question", async (t) => {
  const server = fakeServer();
  server.createFail = true;
  const harness = await startHarness(t, server);
  await harness.draft("First repair question");
  await harness.consent();
  await harness.submit();
  assert.equal(server.calls.filter((call) => call.path.endsWith("/messages")).length, 0);
  assert.equal(harness.find((element) => element.type === "textarea").props.value, "First repair question");
  assert.ok(harness.text().includes("Your question has not been sent"));
});

test("lost message acknowledgement reconciles without duplicates and refresh restores the pending chat", async (t) => {
  const server = fakeServer();
  server.sendMode = "lostAck";
  const harness = await startHarness(t, server);
  await harness.draft("Black screen after a drop");
  await harness.consent();
  await harness.submit();
  assert.equal(server.messages.length, 1);
  assert.equal(server.calls.filter((call) => call.path.endsWith("/messages")).length, 1);
  assert.equal(harness.find((element) => element.type === "textarea").props.readOnly, true);
  assert.equal(harness.text().includes("Delivery is not confirmed"), false);
  assert.ok(harness.text().includes("Waiting for the assistant"));

  const reads = server.calls.filter((call) => call.method === "GET").length;
  await harness.hide(true);
  await harness.advance(4000);
  assert.equal(server.calls.filter((call) => call.method === "GET").length, reads);
  await harness.hide(false);
  assert.equal(server.calls.filter((call) => call.method === "GET").length, reads + 1);

  harness.unmount();
  const resumed = await startHarness(t, server, harness.stored);
  assert.ok(resumed.text().includes("Black screen after a drop"));
  assert.equal(server.calls.filter((call) => call.path.endsWith("/messages")).length, 1);
  assert.equal(resumed.find((element) => element.type === "textarea").props.readOnly, true);
});

test("the verified staff reply link resumes only in its original session and clears on chat end", async (t) => {
  const server = fakeServer();
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + 604800000).toISOString();
  server.session = { id, expiresAt, status: "open", context: { branch: "gangbyeon", reference: null } };
  const stored = new Map([[STORAGE_KEY, JSON.stringify({
    version: 1, session: { id, token: TEST_TOKEN, expiresAt },
    draft: "", pending: null, ending: false, ownerReviewLinked: true,
  })]]);
  const h = await startHarness(t, server, stored);
  const staff = h.find((node) => node.type === "OwnerReviewReplies");
  assert.ok(staff, "staff-answer viewer is attached to the original room");
  assert.equal(staff.props.session.id, id);
  assert.equal(staff.props.linked, true);
  assert.equal(JSON.parse(stored.get(STORAGE_KEY)).ownerReviewLinked, true);
  await h.click("End and clear chat");
  await h.click("End and clear");
  assert.equal(stored.has(STORAGE_KEY), false);

  const other = await startHarness(t, fakeServer(), new Map([[STORAGE_KEY, JSON.stringify({
    version: 1, session: null, ownerReviewLinked: true,
  })]]));
  assert.equal(other.find((node) => node.type === "OwnerReviewReplies").props.linked, false);
});

test("an uncertain send reads before retrying with the original UUID and text", async (t) => {
  const server = fakeServer();
  server.sendMode = "unrecorded";
  const harness = await startHarness(t, server);
  await harness.draft("Will you inspect an iPad?");
  await harness.consent();
  await harness.submit();
  assert.equal(server.messages.length, 0);
  assert.equal(harness.find((element) => element.type === "textarea").props.readOnly, true);
  const before = server.calls.length;
  await harness.click("Check and retry question");
  const sends = server.calls.filter((call) => call.path.endsWith("/messages"));
  assert.equal(sends.length, 2);
  assert.deepEqual(sends[0].body, sends[1].body);
  assert.equal(server.calls[before].method, "GET");
  assert.equal(server.messages.length, 1);
});

test("a close timeout retains the token until the server confirms closing", async (t) => {
  const server = fakeServer();
  const harness = await startHarness(t, server);
  await harness.draft("Check repair options");
  await harness.consent();
  await harness.submit();
  server.closeFail = true;
  await harness.click("End and clear chat");
  await harness.click("End and clear");
  const saved = JSON.parse(harness.stored.get(STORAGE_KEY));
  assert.equal(saved.session.token, TEST_TOKEN);
  assert.equal(saved.ending, true);
  assert.ok(harness.text().includes("Closing is not confirmed"));
  server.closeFail = false;
  await harness.click("Retry closing chat");
  assert.equal(server.session.status, "closed");
  assert.equal(harness.stored.has(STORAGE_KEY), false);
});

for (const rejection of [
  { status: 503, code: "worker_offline" },
  { status: 429, code: "rate_limited" },
  { status: 400, code: "invalid_request" },
  { status: 413, code: "invalid_request" },
]) {
  test(`an unknown delivery followed by ${rejection.status} never releases its immutable pending question`, async (t) => {
    const server = fakeServer();
    server.sendMode = "unrecorded";
    const harness = await startHarness(t, server);
    await harness.draft("Original question with an unknown result");
    await harness.consent();
    await harness.submit();
    const original = JSON.parse(harness.stored.get(STORAGE_KEY)).pending;
    assert.equal(original.everUncertain, true);
    server.rejectNext = rejection;
    await harness.click("Check and retry question");
    const retained = JSON.parse(harness.stored.get(STORAGE_KEY)).pending;
    assert.equal(retained.clientMessageId, original.clientMessageId);
    assert.equal(retained.text, original.text);
    assert.equal(retained.everUncertain, true);
    assert.equal(harness.find((element) => element.type === "textarea").props.readOnly, true);
    assert.equal(harness.button("Send question").props.disabled, true);
    const sends = server.calls.filter((call) => call.path.endsWith("/messages"));
    assert.deepEqual(sends[0].body, sends[1].body);

    if ([400, 413].includes(rejection.status)) {
      await harness.click("Check delivery");
      assert.equal(server.calls.filter((call) => call.path.endsWith("/messages")).length, 2);
      harness.unmount();
      const restored = await startHarness(t, server, harness.stored);
      assert.equal(JSON.parse(harness.stored.get(STORAGE_KEY)).pending.retryBlocked, true);
      assert.ok(restored.button("Check delivery"));
    } else {
      server.available = true;
      await harness.click("Check and retry question");
      const allSends = server.calls.filter((call) => call.path.endsWith("/messages"));
      assert.equal(allSends.length, 3);
      assert.deepEqual(allSends[0].body, allSends[2].body);
    }
  });
}

test("canonical newlines match the server and a completed reply allows the next question", async (t) => {
  const server = fakeServer();
  const harness = await startHarness(t, server);
  await harness.draft("  Line one\r\nLine two\rLine three  ");
  await harness.consent();
  await harness.submit();
  assert.equal(server.messages[0].content, "Line one\nLine two\nLine three");
  server.messages[0].state = "completed";
  server.messages.push({
    id: randomUUID(), role: "assistant", content: "A worker reply supplied by the test server.",
    state: "completed", replyTo: server.messages[0].id,
  });
  await harness.advance(2000);
  assert.equal(JSON.parse(harness.stored.get(STORAGE_KEY)).pending, null);
  await harness.draft("Follow-up question");
  assert.equal(harness.button("Send question").props.disabled, false);
  assert.ok(harness.text().includes("A worker reply supplied by the test server."));
});

test("real React SSR defaults to disconnected, sends nothing, and asks for no contact details", () => {
  const componentModule = { exports: {} };
  vm.runInNewContext(componentCode, {
    module: componentModule, exports: componentModule.exports,
    require(name) {
      if (name === "@/lib/branchSeo") return { branchSlugs: BRANCHES };
      if (name === "@/lib/assistantChatHandoff") return handoff;
      if (name === "./AgentInquiryForm") return { __esModule: true, default: "AgentInquiryForm" };
      if (name === "./OwnerReviewReplies") return { __esModule: true, default: "OwnerReviewReplies" };
      if (name === "./AgentChat.module.css") return new Proxy({}, { get: (_, key) => key });
      if (name === "react" || name === "react/jsx-runtime") return require(name);
      throw new Error(`Unexpected component dependency: ${name}`);
    },
  });
  const React = require("react");
  const html = require("react-dom/server").renderToStaticMarkup(React.createElement(componentModule.exports.default, { initialBranch: "seolleung" }));
  assert.ok(html.includes("Chat is not connected yet"));
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled/);
  assert.doesNotMatch(html, /<input[^>]*type="(?:email|tel)"/);
  assert.ok(html.includes('action="/assistant"'));
  assert.ok(html.includes('method="post"'));
  assert.ok(html.includes('href="/privacy#assistant-chat"'));
  assert.ok(!html.includes("Bearer"));
  assert.ok(!html.includes(TEST_TOKEN));
});

async function completedChat(t, reply = "Owner review: exact panel and price require confirmation.") {
  const server = fakeServer();
  const harness = await startHarness(t, server);
  await harness.draft("Lenovo screen question. Reply address mentioned in chat: customer@example.com");
  await harness.consent();
  await harness.submit();
  assert.equal(harness.button("Prepare staff inquiry"), undefined);
  server.messages[0].state = "completed";
  server.messages.push({ id: randomUUID(), role: "assistant", content: reply, state: "completed", replyTo: server.messages[0].id });
  await harness.advance(2000);
  return { server, harness };
}

test("staff draft requires a deliberate action, preserves all text and pins public session context", async (t) => {
  const reply = "Owner review summary\n" + "Full uncertain repair information. ".repeat(100);
  const { server, harness } = await completedChat(t, reply);
  server.session.context = { branch: "gangbyeon", reference: { kind: "repair_case", slug: "lenovo-case", label: "Original repair case", token: "must-not-copy" } };
  await harness.click("Check connection");
  harness.props = { initialBranch: "sindorim", reference: { kind: "repair_service", slug: "surface", label: "New page" } };
  harness.render();
  await harness.flush();
  assert.equal(harness.find((node) => node.type === "AgentInquiryForm"), undefined);
  const before = server.calls.length;
  await harness.click("Prepare staff inquiry");
  const form = harness.find((node) => node.type === "AgentInquiryForm");
  assert.ok(form);
  assert.equal(server.calls.length, before);
  assert.equal(form.props.initialBranch, "gangbyeon");
  assert.equal(form.props.reference.slug, "lenovo-case");
  assert.equal(form.props.reference.token, undefined);
  assert.match(form.props.initialSymptom, /희망 지점.*강변점/);
  assert.ok(form.props.initialSymptom.includes("대화 전체 고객 질문"));
  assert.ok(form.props.initialSymptom.includes(server.messages[0].content));
  assert.ok(form.props.initialSymptom.includes("마지막 AI 답변"));
  assert.ok(form.props.initialSymptom.includes(reply));
  assert.equal(form.props.initialSymptom.includes("must-not-copy"), false);
  assert.ok(form.props.initialSymptom.length > 2000);
  assert.equal(form.props.reviewDraft, true);
  assert.equal(form.props.isDraftCurrent(), true);
  assert.equal(form.props.reply_to_email, undefined);
  assert.equal(form.props.phone, undefined);
  // The private room bearer belongs only to the guarded review-link callback,
  // never to the display fields, reference or text sent as an inquiry.
  assert.equal(form.props.reviewLink.token, TEST_TOKEN);
  assert.equal(form.props.reviewLink.sessionId, server.session.id);
  const { reviewLink, ...publicProps } = form.props;
  assert.equal(JSON.stringify({ ...publicProps, isDraftCurrent: undefined }).includes(TEST_TOKEN), false);
  assert.equal(JSON.stringify({ ...publicProps, isDraftCurrent: undefined }).includes(server.session.id), false);
  assert.equal(harness.stored.get(STORAGE_KEY).includes(reply), false);
});

test("later pending questions and completed replies do not replace an opened staff draft", async (t) => {
  const { server, harness } = await completedChat(t);
  await harness.click("Prepare staff inquiry");
  const original = harness.find((node) => node.type === "AgentInquiryForm");
  await harness.draft("A further question that is not part of the earlier draft");
  await harness.submit();
  assert.equal(harness.button("Prepare staff inquiry"), undefined);
  assert.equal(harness.find((node) => node.type === "AgentInquiryForm").props.initialSymptom, original.props.initialSymptom);
  server.messages.at(-1).state = "completed";
  server.messages.push({ id: randomUUID(), role: "assistant", content: "Later owner review summary", state: "completed", replyTo: server.messages.at(-1).id });
  await harness.advance(2000);
  await harness.click("View staff inquiry");
  const retained = harness.find((node) => node.type === "AgentInquiryForm");
  assert.equal(retained.key, original.key);
  assert.equal(retained.props.initialSymptom, original.props.initialSymptom);
});

test("ending a private chat clears its staff draft and a stale action cannot recreate it", async (t) => {
  const { harness } = await completedChat(t);
  const stalePrepare = harness.button("Prepare staff inquiry").props.onClick;
  await harness.click("Prepare staff inquiry");
  const formerForm = harness.find((node) => node.type === "AgentInquiryForm");
  await harness.click("End and clear chat");
  await harness.click("End and clear");
  stalePrepare();
  await harness.flush();
  assert.equal(formerForm.props.isDraftCurrent(), false);
  assert.equal(harness.find((node) => node.type === "AgentInquiryForm"), undefined);
  assert.equal(harness.button("Prepare staff inquiry"), undefined);
});

test("private expiry clears the staff draft and ignores a delayed older session read", async (t) => {
  const { server, harness } = await completedChat(t);
  server.session.expiresAt = new Date(harness.now + 1000).toISOString();
  await harness.click("Check connection");
  await harness.click("Prepare staff inquiry");
  const formerForm = harness.find((node) => node.type === "AgentInquiryForm");
  server.holdRead = true;
  const pendingRead = harness.button("Check connection").props.onClick();
  await harness.flush();
  assert.equal(typeof server.releaseRead, "function");
  await harness.advance(1001);
  assert.equal(harness.find((node) => node.type === "AgentInquiryForm"), undefined);
  assert.equal(formerForm.props.isDraftCurrent(), false);
  server.releaseRead();
  await pendingRead;
  await harness.flush();
  assert.equal(harness.find((node) => node.type === "AgentInquiryForm"), undefined);
  assert.equal(harness.button("Prepare staff inquiry"), undefined);
  assert.equal(JSON.parse(harness.stored.get(STORAGE_KEY)).session.expiresAt, server.session.expiresAt);
  assert.ok(harness.button("Clear and start again"));
});
