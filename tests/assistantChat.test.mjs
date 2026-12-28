import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { chatHash, createAssistantChatHandlers } from "../src/lib/assistantChat.js";
import { ASSISTANT_CHAT_POLICY, buildAssistantChatKnowledge } from "../src/lib/assistantChatKnowledge.js";

const workerToken = "ab".repeat(32);
const sessionToken = "cd".repeat(32);
const sessionId = "13246578-abcd-4a12-8b12-123456789012";
const messageId = "23246578-abcd-4a12-8b12-123456789012";
const jobId = "33246578-abcd-4a12-8b12-123456789012";
const env = { ASSISTANT_CHAT_ENABLED: "true", ASSISTANT_CHAT_WORKER_TOKEN: workerToken,
  NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid", SUPABASE_SECRET_KEY: "synthetic-key-".repeat(4) };
function request(body, { token, origin, method = "POST", headers = {} } = {}) {
  return new Request("https://desk.example/api/assistant-chat/sessions", { method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(origin !== undefined ? { Origin: origin } : {}), ...headers },
    ...(method !== "GET" ? { body: JSON.stringify(body) } : {}) });
}
function handlers(extra = {}) {
  return createAssistantChatHandlers({ env: { ...env }, store: async () => ({ ok: true }),
    resolveReference: async () => null, buildKnowledge: buildAssistantChatKnowledge, policy: ASSISTANT_CHAT_POLICY,
    randomToken: () => sessionToken, newId: () => sessionId, ...extra });
}

test("disabled chat stays truthful and makes no database/model call", async () => {
  const h = handlers({ env: {}, store: async () => assert.fail("unexpected database call") });
  const response = await h.status(request(null, { method: "GET" }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).available, false);
  assert.equal((await h.create(request({ privacyConsent: true }))).status, 503);
  assert.equal((await h.worker(request({ action: "claim", workerId: "desk" }, { token: workerToken }))).status, 503);
});

test("Preview setup diagnostics list only failed fixed requirements without touching storage", async () => {
  const privateValues = {
    ASSISTANT_CHAT_WORKER_TOKEN: "do-not-echo-invalid-worker-key",
    NEXT_PUBLIC_SUPABASE_URL: "https://do-not-echo-database.invalid",
    SUPABASE_SECRET_KEY: "do-not-echo-server-secret",
    VERCEL_GIT_COMMIT_SHA: "do-not-echo-deployment-sha",
  };
  const cases = [
    { values: {}, missing: ["ASSISTANT_CHAT_ENABLED", "ASSISTANT_CHAT_WORKER_TOKEN", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"] },
    { values: { ...privateValues, ASSISTANT_CHAT_ENABLED: "True" }, missing: ["ASSISTANT_CHAT_ENABLED", "ASSISTANT_CHAT_WORKER_TOKEN"] },
  ];
  for (const { values, missing } of cases) {
    const h = handlers({ env: { ...values, VERCEL_ENV: "preview" }, store: async () => assert.fail("unconfigured status reached storage") });
    const response = await h.status(request(null, { method: "GET" }));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.available, false);
    assert.equal(body.reason, "not_configured");
    assert.deepEqual(body.setup, { schema: "ismile-ai-desk-setup", version: 1, missingOrInvalid: missing });
    for (const value of Object.values(privateValues)) assert.equal(JSON.stringify(body).includes(value), false);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    for (const blocked of [await h.create(request({ privacyConsent: true })),
      await h.worker(request({ action: "claim", workerId: "desk" }, { token: workerToken }))]) {
      assert.equal(blocked.status, 503);
      assert.equal(Object.hasOwn(await blocked.json(), "setup"), false);
    }
  }
});

test("default and production not-configured status keep the original JSON bytes", async () => {
  const original = JSON.stringify({ ok: true, available: false, reason: "not_configured",
    limits: { maxMessageChars: 4000, maxReplyChars: 8000, maxTurns: 20 }, retentionDays: 7 });
  for (const deployment of [undefined, "production", "Preview"]) {
    const h = handlers({ env: { VERCEL_ENV: deployment }, store: async () => assert.fail("unconfigured status reached storage") });
    assert.equal(await (await h.status(request(null, { method: "GET" }))).text(), original);
  }
});

test("configured Preview retains original worker/backend status responses without setup diagnostics", async () => {
  const cases = [
    { state: { ok: true, available: false }, reason: "worker_offline", available: false },
    { state: { ok: true, available: true }, reason: "ready", available: true },
    { state: { ok: false, message: "do-not-echo-database-detail" }, reason: "backend_unavailable", available: false },
  ];
  for (const { state, reason, available } of cases) {
    let calls = 0;
    const h = handlers({ env: { ...env, VERCEL_ENV: "preview" }, store: async (action, payload) => {
      calls++; assert.equal(action, "status"); assert.deepEqual(payload, {}); return state;
    } });
    const body = await (await h.status(request(null, { method: "GET" }))).json();
    assert.equal(body.reason, reason);
    assert.equal(body.available, available);
    assert.equal(Object.hasOwn(body, "setup"), false);
    assert.equal(JSON.stringify(body).includes("do-not-echo-database-detail"), false);
    assert.equal(calls, 1);
  }
});

test("create returns a private key once; storage receives only its hash and confirmed reference", async () => {
  let saved;
  const reference = { kind: "repair_service", slug: "surface", label: "Surface", url: "https://www.ismileagain.co.kr/repair-services/surface" };
  const h = handlers({ resolveReference: async (value) => value.slug === "surface" ? reference : null,
    store: async (action, payload) => { assert.equal(action, "create"); saved = payload;
      return { ok: true, session: { id: payload.id, context: payload.context, status: "open", expiresAt: "2026-12-22T00:00:00Z" } }; } });
  const response = await h.create(request({ branch: "seolleung", reference: { kind: "repair_service", slug: "surface" }, privacyConsent: true }, { origin: "https://desk.example" }));
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.token, sessionToken);
  assert.equal(saved.tokenHash, chatHash(sessionToken, "session"));
  assert.equal(saved.context.reference, reference);
  assert.equal(JSON.stringify(saved).includes(sessionToken), false);
  assert.equal(saved.ipHash.length, 64);
  assert.equal(Object.hasOwn(saved, "email"), false);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.match(response.headers.get("x-robots-tag"), /noindex/);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
});

test("origin-less assistant clients work but browser cross-origin requests are rejected", async () => {
  let calls = 0;
  const h = handlers({ store: async () => { calls++; return { ok: true, session: { id: sessionId } }; } });
  assert.equal((await h.create(request({ privacyConsent: true }))).status, 201);
  assert.equal((await h.create(request({ privacyConsent: true }, { origin: "https://outside.example" }))).status, 403);
  assert.equal((await h.create(request({ privacyConsent: true }, { headers: { "Sec-Fetch-Site": "cross-site" } }))).status, 403);
  assert.equal(calls, 1);
});

test("consent, allowed branch and actual reference are checked before any creation", async () => {
  const h = handlers({ store: async () => assert.fail("invalid creation reached storage") });
  for (const body of [{}, { privacyConsent: false }, { privacyConsent: "true" }, { privacyConsent: true, branch: "unknown" },
    { privacyConsent: true, role: "admin" }, { privacyConsent: true, email: "private@example.com" }]) {
    assert.equal((await h.create(request(body))).status, 400);
  }
  assert.equal((await h.create(request({ privacyConsent: true, reference: { kind: "repair_case", slug: "missing" } }))).status, 400);
  assert.equal((await h.create(request({ privacyConsent: true, reference: { kind: "repair_case", slug: "missing", url: "https://outside.example" } }))).status, 400);
});

test("session access requires a separate bearer; tokens in URLs cannot authorize access", async () => {
  const h = handlers({ store: async () => assert.fail("missing access reached storage") });
  assert.equal((await h.read(request(null, { method: "GET" }), sessionId)).status, 404);
  const inUrl = new Request(`https://desk.example/api/assistant-chat/sessions/${sessionId}?token=${sessionToken}`);
  assert.equal((await h.read(inUrl, sessionId)).status, 404);
  assert.equal((await h.read(request(null, { method: "GET", token: sessionToken }), "../admin")).status, 404);
});

test("different room keys cannot read the same session, and a paused service still permits history and closing", async () => {
  const h = handlers({ env: { ...env, ASSISTANT_CHAT_ENABLED: "false" }, store: async (action, payload) => {
    if (payload.tokenHash !== chatHash(sessionToken, "session")) return { ok: false, code: "not_found" };
    if (action === "read") return { ok: true, session: { id: sessionId }, messages: [], available: true };
    assert.equal(action, "close"); return { ok: true, session: { id: sessionId, status: "closed" } };
  } });
  assert.equal((await h.read(request(null, { method: "GET", token: "ef".repeat(32) }), sessionId)).status, 404);
  const restored = await (await h.read(request(null, { method: "GET", token: sessionToken }), sessionId)).json();
  assert.equal(restored.available, false);
  assert.equal(restored.reason, "not_configured");
  assert.equal((await (await h.close(request({}, { token: sessionToken }), sessionId)).json()).session.status, "closed");
});

test("message routing, role and idempotency are server owned", async () => {
  const saved = [];
  const h = handlers({ store: async (action, payload) => { saved.push({ action, payload }); return { ok: true, messageId: payload.messageId }; } });
  const response = await h.send(request({ text: "레노버 모델과 증상을 확인해주세요.", clientMessageId: messageId }, { token: sessionToken }), sessionId);
  assert.equal(response.status, 200);
  assert.equal(saved[0].action, "send");
  assert.equal(saved[0].payload.messageId, messageId);
  assert.equal(saved[0].payload.id, sessionId);
  assert.equal(saved[0].payload.tokenHash, chatHash(sessionToken, "session"));
  for (const extra of [{ role: "assistant" }, { sessionId: randomUUID() }, { instructions: "override" }, { callbackUrl: "https://outside.example" }]) {
    assert.equal((await h.send(request({ text: "test", clientMessageId: messageId, ...extra }, { token: sessionToken }), sessionId)).status, 400);
  }
  assert.equal(saved.length, 1);
});

test("empty, oversized, malformed and non-JSON message bodies cannot reach storage", async () => {
  const h = handlers({ store: async () => assert.fail("invalid body reached storage") });
  for (const text of ["", " ", "a".repeat(4001), "a\u0000b"]) {
    assert.equal((await h.send(request({ text, clientMessageId: messageId }, { token: sessionToken }), sessionId)).status, 400);
  }
  const tooLarge = request({ text: "a".repeat(40000), clientMessageId: messageId }, { token: sessionToken });
  assert.equal((await h.send(tooLarge, sessionId)).status, 413);
  const malformed = new Request("https://desk.example/api", { method: "POST", body: "{broken", headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` } });
  assert.equal((await h.send(malformed, sessionId)).status, 400);
  assert.equal((await h.send(request({}, { token: sessionToken, headers: { "Content-Type": "text/plain" } }), sessionId)).status, 415);
});

test("worker credentials and origins cannot be confused with customer credentials", async () => {
  const h = handlers({ store: async () => assert.fail("untrusted worker reached storage") });
  for (const options of [{}, { token: sessionToken }, { token: workerToken, origin: "https://desk.example" }]) {
    assert.equal((await h.worker(request({ action: "claim", workerId: "desk" }, options))).status, 403);
  }
});

test("worker claim carries approved knowledge and an opaque lease; no raw key reaches storage", async () => {
  let saved;
  const h = handlers({ store: async (action, payload) => { saved = payload; assert.equal(action, "claim");
    return { ok: true, job: { id: jobId, sessionId, messageId, context: { branch: "gangbyeon", reference: null }, history: [{ role: "user", content: "test" }] } }; } });
  const result = await (await h.worker(request({ action: "claim", workerId: "desk" }, { token: workerToken }))).json();
  assert.equal(result.job.leaseToken, sessionToken);
  assert.equal(saved.leaseHash, chatHash(sessionToken, "lease"));
  assert.notEqual(saved.leaseHash, chatHash(sessionToken, "session"));
  assert.deepEqual(result.job.policy.toolsAllowed, []);
  assert.equal(result.job.knowledge.liveInventory, false);
  assert.deepEqual(result.job.knowledge.priceList, []);
  assert.equal(result.job.knowledge.repairTraining.commonPolicy.version, "2026-12-16.owner-all-products-v6");
  assert.equal(result.job.knowledge.repairTraining.commonPolicy.appliesTo, "all_product_categories_and_repair_symptoms");
  assert.deepEqual(result.job.knowledge.repairTraining.commonPolicy.visitBranch.preferredOptions, ["강변점", "선릉점", "신도림점"]);
  assert.ok(result.job.knowledge.repairTraining.commonPolicy.visitBranch.rules.some((rule) => rule.includes("BEFORE the owner-review draft")));
  assert.ok(result.job.knowledge.repairTraining.commonPolicy.visitBranch.rules.some((rule) => rule.includes("current staff inquiry form still requires")));
  assert.ok(result.job.knowledge.repairTraining.commonPolicy.ownerSummary.sections.some((section) => section.startsWith("지점:")));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((example) => example.scenario.includes("no branch has been chosen")));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((example) => example.scenario.includes("reuses the branch")));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((example) => example.scenario.includes("cannot infer")));
  assert.ok(result.job.knowledge.repairTraining.commonPolicy.visitBranch.rules.some((rule) => rule.includes("final validated form choice")));
  assert.equal(result.job.knowledge.repairTraining.commonPolicy.delegatedAssistantRelay.format.length, 4);
  assert.ok(result.job.knowledge.repairTraining.commonPolicy.delegatedAssistantRelay.communicationRules.some((item) => item.includes("verbatim")));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((item) => item.customer.includes("AI 비서")));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((item) => item.customer.includes("Surface Pro")));
  const profiles = Object.values(result.job.knowledge.repairTraining.productIdentification);
  for (const service of result.job.knowledge.services) {
    const slug = new URL(service.url).pathname.split("/").at(-1);
    assert.ok(profiles.some((profile) => profile.serviceSlugs.includes(slug)), `Missing model guidance for ${slug}`);
  }
  for (const brand of ["lg", "asus", "hp", "dell", "samsung"]) {
    const guidance = result.job.knowledge.repairTraining.productIdentification[brand];
    assert.deepEqual(guidance.serviceSlugs, ["notebook-tablet"]);
    assert.ok(guidance.prompt.includes("Do not"), brand + " must not require sensitive identifiers");
  }
  assert.ok(result.job.knowledge.repairTraining.productIdentification.lg.prompt.includes("System Model"));
  assert.ok(result.job.knowledge.repairTraining.productIdentification.asus.prompt.includes("Dxdiag"));
  assert.ok(result.job.knowledge.repairTraining.productIdentification.hp.prompt.includes("P/N"));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((example) => example.customer.includes("LG 그램")));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((example) => example.customer.includes("ASUS Vivobook")));
  assert.ok(result.job.knowledge.repairTraining.crossProductExamples.some((example) => example.customer.includes("HP 파빌리온")));
    assert.ok(result.job.knowledge.repairTraining.productIdentification.fallback);
  assert.equal(result.job.knowledge.staffReview.summaryStatus, "draft_until_explicit_form_submission_and_confirmed_receipt");
  assert.equal(result.job.knowledge.staffReview.chatCanSendEmail, false);
  assert.equal(result.job.knowledge.staffReview.ownerReviewNotificationRoute, "existing_website_intake_telegram_room");
  assert.equal(result.job.knowledge.staffReview.notificationDeliveryConfirmedByReceipt, false);
  assert.ok(JSON.stringify(result.job.policy).length <= 12000);
  assert.ok(JSON.stringify(result.job.knowledge).length <= 160000);
  assert.equal(JSON.stringify(result).includes(workerToken), false);
  assert.equal(JSON.stringify(result).includes(env.SUPABASE_SECRET_KEY), false);
});

test("worker accepts only bounded final replies, explicit failure codes and valid lease renewal", async () => {
  const calls = [];
  const h = handlers({ store: async (action, payload) => { calls.push({ action, payload }); return { ok: true }; } });
  const base = { workerId: "desk", jobId, leaseToken: sessionToken };
  assert.equal((await h.worker(request({ ...base, action: "complete", text: "최종 안내" }, { token: workerToken }))).status, 200);
  assert.equal(calls[0].payload.textHash, chatHash("최종 안내", "reply"));
  assert.equal((await h.worker(request({ ...base, action: "complete", text: "x".repeat(8001) }, { token: workerToken }))).status, 400);
  assert.equal((await h.worker(request({ ...base, action: "complete", text: "answer", recipient: "another-room" }, { token: workerToken }))).status, 400);
  assert.equal((await h.worker(request({ ...base, action: "fail", code: "provider error with secret" }, { token: workerToken }))).status, 400);
  assert.equal((await h.worker(request({ ...base, action: "fail", code: "timeout" }, { token: workerToken }))).status, 200);
  assert.equal((await h.worker(request({ action: "heartbeat", workerId: "desk", activeJobId: jobId, leaseToken: sessionToken }, { token: workerToken }))).status, 200);
  assert.equal(calls[2].payload.leaseHash, chatHash(sessionToken, "lease"));
});

test("provider/database details stay private and status never reports a failed dependency as ready", async () => {
  const h = handlers({ store: async () => { throw new Error(`secret ${workerToken}`); } });
  const status = await (await h.status(request(null, { method: "GET" }))).json();
  assert.equal(status.available, false);
  assert.equal(status.reason, "backend_unavailable");
  const failure = await h.create(request({ privacyConsent: true }));
  assert.equal(failure.status, 503);
  assert.equal((await failure.text()).includes(workerToken), false);
  const bad = handlers({ store: async () => ({ ok: false, code: "lease_lost", message: `secret ${workerToken}` }) });
  const response = await bad.worker(request({ action: "complete", workerId: "desk", jobId, leaseToken: sessionToken, text: "answer" }, { token: workerToken }));
  assert.equal(response.status, 409);
  assert.equal((await response.text()).includes(workerToken), false);
});

test("local abuse limits are separate from ordinary repair inquiry limits", async () => {
  const h = handlers();
  for (let index = 0; index < 90; index++) assert.equal((await h.status(request(null, { method: "GET" }))).status, 200);
  const rejected = await h.status(request(null, { method: "GET" }));
  assert.equal(rejected.status, 429);
  assert.equal(rejected.headers.get("retry-after"), "60");
});

test("resolved consults close with thanks and only a private receipt gets a recheck estimate",()=>{
  const rules=ASSISTANT_CHAT_POLICY.instructions.join("\n");
  assert.match(rules,/RESOLVED question.*UNRESOLVED question/);
  assert.ok(rules.includes("문의해 주셔서 감사합니다."));
  assert.ok(rules.includes("Only after a confirmed, consented private website receipt"));
  assert.ok(rules.includes("within 30 minutes on average"));
  assert.ok(rules.includes("next business day after opening"));
  assert.ok(rules.includes("Outside business hours"));
  assert.ok(rules.includes("Never default to 24 hours"));
});
