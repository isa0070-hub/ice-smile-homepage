import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test, { before } from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const swc = require("next/dist/build/swc");
const { renderToStaticMarkup } = require("react-dom/server");
const NOW = Date.parse("2026-12-15T03:00:00Z");
const FIRST_ID = "c0dc946a-12db-40b2-8f32-29ac206aa1bc";
const SECOND_ID = "50e03d58-8673-4dc4-baf0-c48284e827af";
let componentCode;

before(async () => {
  await swc.loadBindings();
  const source = await readFile(new URL("../src/app/admin/assistant-chat/page.js", import.meta.url), "utf8");
  const result = await swc.transform(source, {
    filename: "page.js",
    jsc: { target: "es2022", parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } },
    module: { type: "commonjs" },
  });
  componentCode = result.code;
});

function session(id = FIRST_ID, overrides = {}) {
  return {
    id, createdAt: new Date(NOW - 60000).toISOString(), startedAt: new Date(NOW - 59000).toISOString(),
    expiresAt: new Date(NOW + 86400000).toISOString(), closedAt: null, status: "open",
    context: { branch: "gangbyeon", reference: null }, questionCount: 1, replyCount: 1,
    lastActivityAt: new Date(NOW - 30000).toISOString(), lastQuestionState: "completed",
    firstQuestion: id === FIRST_ID ? "첫 번째 상담의 질문" : "두 번째 상담의 질문", ...overrides,
  };
}

function overview(sessions = [session(), session(SECOND_ID)]) {
  const summary = { conversations: 2, questions: 4, replies: 3 };
  return {
    success: true, asOf: new Date(NOW).toISOString(), timezone: "Asia/Seoul",
    trackingStartedAt: new Date(NOW - 300000).toISOString(), historyCompleteFrom: new Date(NOW - 300000).toISOString(),
    backfilledFrom: null, summary: { today: summary, month: summary, allTime: summary },
    daily: [{ date: "2026-12-15", ...summary }], retainedSessions: sessions.length, sessions,
    page: { offset: 0, limit: 25, hasMore: false }, featureEnabled: false,
  };
}

function transcript(room, content = "상담 답변 원문") {
  return {
    success: true, session: room,
    messages: [{ id: `${room.id}-reply`, role: "assistant", content, state: "completed", createdAt: new Date(NOW - 30000).toISOString(), replyTo: "fixture-question" }],
  };
}

// The real component's hooks and event handlers execute with in-memory requests
// and a controllable clock. This is not a browser/layout or React concurrency
// test; explicit delayed effect cleanup exercises the stale-response window.
// React's installed SSR renderer separately verifies text escaping.
function harness() {
  const h = { hooks: [], index: 0, effects: [], pendingEffects: [], deferEffects: false, queued: false, active: true, now: NOW, timers: new Map(), nextTimer: 1, requests: [] };
  const sameDependencies = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const schedule = () => {
    if (h.queued || !h.active) return;
    h.queued = true;
    queueMicrotask(() => { h.queued = false; if (h.active) h.render(); });
  };
  const hooks = {
    useState(initial) {
      const index = h.index++;
      if (!h.hooks[index]) h.hooks[index] = { value: typeof initial === "function" ? initial() : initial };
      return [h.hooks[index].value, (update) => {
        const value = typeof update === "function" ? update(h.hooks[index].value) : update;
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
      if (!previous || !sameDependencies(previous.dependencies, dependencies)) {
        h.hooks[index] = { dependencies, cleanup: previous?.cleanup };
        h.effects.push(() => { previous?.cleanup?.(); h.hooks[index].cleanup = effect(); });
      }
    },
  };
  const listeners = { document: new Map(), window: new Map() };
  const listenerApi = (target) => ({
    addEventListener: (name, callback) => listeners[target].set(name, callback),
    removeEventListener: (name, callback) => { if (listeners[target].get(name) === callback) listeners[target].delete(name); },
  });
  const fakeWindow = {
    ...listenerApi("window"),
    setTimeout: (callback, delay = 0) => { const id = h.nextTimer++; h.timers.set(id, { callback, at: h.now + delay }); return id; },
    clearTimeout: (id) => h.timers.delete(id),
  };
  const document = { hidden: false, ...listenerApi("document") };
  class FixtureDate extends Date {
    constructor(...args) { super(...(args.length ? args : [h.now])); }
    static now() { return h.now; }
  }
  const mod = { exports: {} };
  vm.runInNewContext(componentCode, {
    module: mod, exports: mod.exports, window: fakeWindow, document, Date: FixtureDate, AbortController,
    require(name) {
      if (name === "react") return hooks;
      if (name === "react/jsx-runtime") return require(name);
      if (name === "next/link") return { __esModule: true, default: "a" };
      if (name === "./page.module.css") return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
      if (name === "@/lib/adminClient") return {
        adminFetch(path, options) {
          assert.ok(path.startsWith("/api/admin/assistant-chat"));
          assert.ok(options.signal instanceof AbortSignal);
          return new Promise((resolve, reject) => h.requests.push({ path, options, resolve, reject }));
        },
      };
      throw new Error(`Unexpected UI dependency: ${name}`);
    },
  });
  h.render = () => {
    h.index = 0;
    h.effects = [];
    h.tree = mod.exports.default();
    const effects = h.effects;
    h.effects = [];
    if (h.deferEffects) h.pendingEffects.push(...effects);
    else effects.forEach((effect) => effect());
  };
  h.flushEffects = () => {
    const effects = h.pendingEffects;
    h.pendingEffects = [];
    effects.forEach((effect) => effect());
  };
  const expand = (node) => node && typeof node === "object" && typeof node.type === "function" ? expand(node.type(node.props)) : node;
  const walk = (node) => {
    if (Array.isArray(node)) return node.flatMap(walk);
    node = expand(node);
    return node && typeof node === "object" ? [node, ...walk(node.props?.children)] : [];
  };
  const text = (node) => {
    if (Array.isArray(node)) return node.map(text).join("");
    node = expand(node);
    return node && typeof node === "object" ? text(node.props?.children) : node == null || typeof node === "boolean" ? "" : String(node);
  };
  h.find = (fn) => walk(h.tree).find(fn);
  h.text = () => text(h.tree);
  h.button = (label) => h.find((element) => element.type === "button" && text(element) === label);
  h.sessionButton = (label) => h.find((element) => element.type === "button" && element.props.className?.includes("sessionButton") && text(element).includes(label));
  h.metricValues = () => walk(h.tree).filter((node) => node.props.className === "metricValue").map(text);
  h.flush = async () => { for (let index = 0; index < 50; index++) await Promise.resolve(); };
  h.advance = async (milliseconds) => {
    h.now += milliseconds;
    for (let count = 0; count < 15; count++) {
      const ready = [...h.timers].filter(([, timer]) => timer.at <= h.now);
      if (!ready.length) break;
      for (const [id, timer] of ready) { h.timers.delete(id); timer.callback(); }
      await h.flush();
    }
  };
  h.unmount = () => { h.active = false; h.hooks.forEach((hook) => hook?.cleanup?.()); };
  h.render();
  return h;
}

async function loadedHarness(t, data = overview()) {
  const h = harness();
  t.after(() => h.unmount());
  h.requests[0].resolve(data);
  await h.flush();
  return h;
}

test("admin chat loading and backend errors remain unknown rather than showing zero consultations", async (t) => {
  const h = harness();
  t.after(() => h.unmount());
  assert.deepEqual(h.metricValues(), ["—건", "—건", "—건"]);
  h.requests[0].reject(new Error("상담 저장소 연결이 아직 준비되지 않았습니다."));
  await h.flush();
  assert.deepEqual(h.metricValues(), ["—건", "—건", "—건"]);
  assert.ok(h.text().includes("상담 저장소 연결이 아직 준비되지 않았습니다."));
  assert.equal(h.text().includes("현재 조회 가능한 대화 원문이 없습니다."), false);
});

test("admin chat shows actual zero counts only after a successful empty response", async (t) => {
  const data = overview([]);
  const zero = { conversations: 0, questions: 0, replies: 0 };
  data.summary = { today: zero, month: zero, allTime: zero };
  data.daily = [{ date: "2026-12-15", ...zero }];
  const h = await loadedHarness(t, data);
  assert.deepEqual(h.metricValues(), ["0건", "0건", "0건"]);
  assert.ok(h.text().includes("현재 조회 가능한 대화 원문이 없습니다."));
  assert.ok(h.text().includes("상담 접수 설정 꺼짐"));
  assert.ok(h.text().includes("한국시간"));
});

test("switching rooms ignores an old response even before its passive-effect cleanup", async (t) => {
  const h = await loadedHarness(t);
  h.sessionButton("첫 번째 상담의 질문").props.onClick();
  await h.flush();
  const oldRequest = h.requests[1];
  h.deferEffects = true;
  h.sessionButton("두 번째 상담의 질문").props.onClick();
  await h.flush();
  assert.equal(oldRequest.options.signal.aborted, false, "the old effect deliberately has not cleaned up yet");
  oldRequest.resolve(transcript(session(), "이전 상담의 민감한 답변"));
  await h.flush();
  assert.equal(h.text().includes("이전 상담의 민감한 답변"), false);
  assert.ok(h.text().includes("선택한 상담을 불러오는 중입니다."));
  h.deferEffects = false;
  h.flushEffects();
  h.requests[2].resolve(transcript(session(SECOND_ID), "선택한 상담의 답변"));
  await h.flush();
  assert.ok(h.text().includes("선택한 상담의 답변"));
  assert.equal(h.text().includes("이전 상담의 민감한 답변"), false);
});

test("a transcript refresh clears the old text and a failed refresh cannot restore it", async (t) => {
  const h = await loadedHarness(t);
  h.sessionButton("첫 번째 상담의 질문").props.onClick();
  await h.flush();
  h.requests[1].resolve(transcript(session(), "이전 조회 답변"));
  await h.flush();
  assert.ok(h.text().includes("이전 조회 답변"));
  h.button("대화 새로고침").props.onClick();
  await h.flush();
  assert.equal(h.text().includes("이전 조회 답변"), false);
  h.requests[2].reject(new Error("이 상담은 만료되었거나 조회할 수 없습니다."));
  await h.flush();
  assert.equal(h.text().includes("이전 조회 답변"), false);
  assert.ok(h.text().includes("이 상담은 만료되었거나 조회할 수 없습니다."));
});

test("expiry removes loaded transcript and first-question preview without another API request", async (t) => {
  const room = session(FIRST_ID, { expiresAt: new Date(NOW + 2000).toISOString() });
  const h = await loadedHarness(t, overview([room]));
  h.sessionButton("첫 번째 상담의 질문").props.onClick();
  await h.flush();
  h.requests[1].resolve(transcript(room, "만료 전 원문"));
  await h.flush();
  assert.ok(h.text().includes("만료 전 원문"));
  await h.advance(2100);
  assert.equal(h.text().includes("만료 전 원문"), false);
  assert.equal(h.text().includes("첫 번째 상담의 질문"), false);
  assert.ok(h.text().includes("보관 기간이 만료되어 대화 내용을 닫았습니다."));
  assert.equal(h.requests.length, 2);
  assert.deepEqual(h.metricValues(), ["2건", "2건", "2건"], "anonymous saved counters remain available");
});

test("transcript and first question are escaped as ordinary text in real React output", async (t) => {
  const text = '<img src=x onerror="alert(1)"> [링크](javascript:alert(1))';
  const room = session(FIRST_ID, { firstQuestion: text });
  const h = await loadedHarness(t, overview([room]));
  h.sessionButton("<img").props.onClick();
  await h.flush();
  h.requests[1].resolve(transcript(room, text));
  await h.flush();
  const html = renderToStaticMarkup(h.tree);
  assert.equal(html.includes("<img"), false);
  assert.ok(html.includes("&lt;img"));
  assert.equal(html.includes('href="javascript:'), false);
  assert.ok(html.includes("[링크](javascript:alert(1))"));
});
