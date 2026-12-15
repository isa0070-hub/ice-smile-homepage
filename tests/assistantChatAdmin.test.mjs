import assert from "node:assert/strict";
import test from "node:test";
import { createAssistantChatAdminHandlers } from "../src/lib/assistantChatAdmin.js";

const id = "13246578-abcd-4a12-8b12-123456789012";
const messageId = "23246578-abcd-4a12-8b12-123456789012";
const env = { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid", SUPABASE_SECRET_KEY: "fixture-only", ASSISTANT_CHAT_ENABLED: "false" };
const at = "2026-12-15T04:00:00Z";
const counters = { conversations: 1, questions: 2, replies: 1 };
const sensitive = "private-credential-must-not-leave-server";

function room() {
  return {
    id, createdAt: at, startedAt: at, expiresAt: "2026-12-22T04:00:00Z", closedAt: null,
    status: "open", context: { branch: "seolleung", reference: { kind: "repair_service", slug: "iphone", label: "아이폰", href: "/repair-services/iphone", tokenHash: sensitive }, token: sensitive },
    questionCount: 2, replyCount: 1, lastActivityAt: at, lastQuestionState: "queued", firstQuestion: "화면이 검게 나와요.",
    tokenHash: sensitive, ipHash: sensitive, leaseHash: sensitive,
  };
}

function overview() {
  return {
    ok: true, asOf: at, timezone: "Asia/Seoul", trackingStartedAt: at, historyCompleteFrom: at, backfilledFrom: null,
    summary: { today: counters, month: counters, allTime: counters },
    daily: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(9 + i).padStart(2, "0")}`, ...counters })),
    retainedSessions: 1, sessions: [room()], page: { offset: 0, limit: 25, hasMore: false },
    credentials: sensitive,
  };
}

function request(query = "") { return new Request(`https://desk.example/api/admin/assistant-chat${query}`); }
function handlers(extra = {}) {
  return createAssistantChatAdminHandlers({ authorize: () => null, store: async () => overview(), env, ...extra });
}

test("admin denial happens before query parsing, environment checks and database access", async () => {
  let calls = 0;
  const h = handlers({ env: {}, authorize: () => Response.json({ success: false }, { status: 401 }), store: async () => { calls++; assert.fail("unauthenticated DB read"); } });
  for (const response of [await h.overview(request("?offset=invalid")), await h.read(request(), id)]) {
    assert.equal(response.status, 401);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  }
  assert.equal(calls, 0);
});

test("paused customer chat still allows an authenticated owner to read saved counts", async () => {
  let payload;
  const h = handlers({ store: async (action, value) => { assert.equal(action, "overview"); payload = value; return overview(); } });
  const response = await h.overview(request());
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.featureEnabled, false);
  assert.deepEqual(result.summary.today, counters);
  assert.deepEqual(payload, { offset: 0 });
  assert.equal(JSON.stringify(result).includes(sensitive), false);
  assert.equal(result.sessions[0].firstQuestion, "화면이 검게 나와요.");
  assert.equal(response.headers.get("vary"), "Cookie");
});

test("missing storage or migration is unknown rather than a fabricated zero count", async () => {
  const unconfigured = handlers({ env: {}, store: async () => assert.fail("missing settings accessed storage") });
  const missing = handlers({ store: async () => { const error = new Error(sensitive); error.code = "CHAT_ADMIN_NOT_CONFIGURED"; throw error; } });
  for (const h of [unconfigured, missing]) {
    const response = await h.overview(request());
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.equal(result.code, "not_configured");
    assert.equal(Object.hasOwn(result, "summary"), false);
    assert.equal(JSON.stringify(result).includes(sensitive), false);
  }
});

test("query bounds and unexpected parameters cannot select arbitrary RPC actions", async () => {
  const h = handlers({ store: async () => assert.fail("invalid query reached storage") });
  for (const query of ["?offset=-1", "?offset=10001", "?offset=1.5", "?offset=0&offset=1", "?action=delete", "?token=abc", "?offset=Infinity"]) {
    assert.equal((await h.overview(request(query))).status, 400);
  }
  assert.equal((await h.read(request("?action=delete"), id)).status, 400);
  assert.equal((await h.read(request(), "../different-table")).status, 400);
});

test("database failures and malformed snapshots reveal neither diagnostics nor false counts", async () => {
  for (const store of [
    async () => { throw new Error(sensitive); },
    async () => ({ ok: false, code: "internal_detail", message: sensitive }),
    async () => ({ ok: true }),
    async () => ({ ...overview(), summary: { ...overview().summary, today: { ...counters, conversations: -1 } } }),
  ]) {
    const response = await handlers({ store }).overview(request());
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.equal(result.code, "backend_unavailable");
    assert.equal(Object.hasOwn(result, "summary"), false);
    assert.equal(JSON.stringify(result).includes(sensitive), false);
  }
});

test("only the requested transcript is returned, with approved fields and plain message text", async () => {
  const text = "<script>not executable</script> 화면 증상";
  const h = handlers({ store: async (action, payload) => {
    assert.equal(action, "read"); assert.deepEqual(payload, { id });
    return { ok: true, session: room(), messages: [{ id: messageId, role: "user", content: text, state: "queued", createdAt: at, replyTo: null, tokenHash: sensitive }] };
  } });
  const response = await h.read(request(), id.toUpperCase());
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.messages[0].content, text);
  assert.equal(JSON.stringify(result).includes(sensitive), false);
  const wrong = handlers({ store: async () => ({ ok: true, session: { ...room(), id: messageId }, messages: [] }) });
  assert.equal((await wrong.read(request(), id)).status, 503);
});

test("expired or missing conversations have an explicit error instead of stale or empty content", async () => {
  const h = handlers({ store: async () => ({ ok: false, code: "not_found", message: sensitive }) });
  const response = await h.read(request(), id);
  assert.equal(response.status, 404);
  const result = await response.json();
  assert.equal(result.code, "not_found");
  assert.equal(Object.hasOwn(result, "messages"), false);
  assert.equal(JSON.stringify(result).includes(sensitive), false);
});

test("genuine zero activity is distinct from an unavailable database", async () => {
  const zero = { conversations: 0, questions: 0, replies: 0 };
  const h = handlers({ store: async () => ({ ...overview(), summary: { today: zero, month: zero, allTime: zero }, sessions: [], retainedSessions: 0 }) });
  const result = await (await h.overview(request())).json();
  assert.equal(result.success, true);
  assert.equal(result.summary.today.conversations, 0);
  assert.deepEqual(result.sessions, []);
});
