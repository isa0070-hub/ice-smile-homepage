import test from "node:test";
import assert from "node:assert/strict";
import { createQueueClient, validateJob, validateAnswer, validateWorkerEndpoint, MAX_RESPONSE_BYTES, WorkerError } from "../integrations/openclaw-ai-desk/src/transport.mjs";
import { createQueueWorker } from "../integrations/openclaw-ai-desk/src/worker.mjs";
import { createAssistantChatHandlers, chatHash } from "../src/lib/assistantChat.js";

const endpoint = "https://example.com/api/assistant-chat/worker";
const previewEndpoint = "https://ismile-desk-test.vercel.app/api/assistant-chat/worker";
const protectionBypass = "fixture-vercel-automation-secret";
const token = "a".repeat(64); // Test fixture only; never used against a network service.
const job = () => ({
  id: "11111111-1111-4111-8111-111111111111", leaseToken: "b".repeat(64),
  sessionId: "22222222-2222-4222-8222-222222222222", messageId: "33333333-3333-4333-8333-333333333333",
  history: [{ role: "user", content: "What do I need to bring?" }], context: {},
  knowledge: { verification: "registered_public_information_not_live", liveInventory: false, priceList: [], appointments: [] },
  policy: { toolsAllowed: [], bindingQuote: false, booking: false },
});
const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

test("queue endpoint is exact, HTTPS-only, with explicit loopback-only test opt-in", () => {
  assert.equal(validateWorkerEndpoint(endpoint), endpoint);
  for (const value of ["http://example.com/api/assistant-chat/worker", "https://user:secret@example.com/api/assistant-chat/worker",
    `${endpoint}?token=secret`, `${endpoint}#fragment`, "https://example.com/another-path", "file:///tmp/worker"]) {
    assert.throws(() => validateWorkerEndpoint(value), { code: "invalid_endpoint" });
  }
  assert.throws(() => validateWorkerEndpoint("http://127.0.0.1/api/assistant-chat/worker"));
  assert.equal(validateWorkerEndpoint("http://127.0.0.1:3210/api/assistant-chat/worker", { allowLocalhost: true }), "http://127.0.0.1:3210/api/assistant-chat/worker");
});

test("queue request keeps credentials in headers, refuses redirects, and sends fixed worker actions", async () => {
  const requests = [];
  const client = createQueueClient({ endpoint, token, workerId: "x".repeat(80), fetchImpl: async (url, init) => {
    requests.push({ url, init, body: JSON.parse(init.body) });
    return response({ ok: true, job: null });
  } });
  assert.equal(await client.claim(), null);
  await client.heartbeat(job());
  await client.complete(job(), "Public answer");
  await client.fail(job(), "generation_failed");
  assert.deepEqual(requests.map((item) => item.body.action), ["claim", "heartbeat", "complete", "fail"]);
  assert.equal(requests[1].body.activeJobId, job().id);
  for (const request of requests) {
    assert.equal(request.init.redirect, "error");
    assert.equal(request.init.credentials, "omit");
    assert.equal(request.init.headers.Authorization, `Bearer ${token}`);
    assert.equal(request.init.headers["x-vercel-protection-bypass"], undefined);
    assert.equal(request.url.includes(token), false);
    assert.equal(request.init.body.includes(token), false);
  }
});

test("optional Vercel automation access stays in a header alongside independent queue authorization", async () => {
  const requests = [];
  const client = createQueueClient({ endpoint: previewEndpoint, token, workerId: "test",
    vercelProtectionBypass: protectionBypass, fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return response({ ok: true, job: null });
    } });
  assert.equal(await client.claim(), null);
  await client.heartbeat(job());
  await client.complete(job(), "Public answer");
  await client.fail(job(), "generation_failed");
  assert.equal(requests.length, 4);
  for (const { url, init } of requests) {
    assert.equal(url, previewEndpoint);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.headers.Authorization, `Bearer ${token}`);
    assert.equal(init.headers["x-vercel-protection-bypass"], protectionBypass);
    assert.equal(new Headers(init.headers).has("cookie"), false);
    assert.equal(new Headers(init.headers).has("origin"), false);
    assert.equal(url.includes(protectionBypass), false);
    assert.equal(init.body.includes(protectionBypass), false);
  }
});

test("configured Vercel secret is bounded printable ASCII and rejects whitespace or controls before any request", () => {
  let requests = 0;
  const make = (value) => createQueueClient({ endpoint: previewEndpoint, token, workerId: "test",
    vercelProtectionBypass: value, fetchImpl: async () => { requests += 1; } });
  assert.doesNotThrow(() => make(undefined));
  assert.doesNotThrow(() => make("a".repeat(2048)));
  for (const value of ["", null, false, {}, "a".repeat(2049), "secret with space", " secret", "secret ",
    "secret\tvalue", "secret\r\nheader:value", "secret\0value", "secret\u007f", "secret\u0085", "secret\u00a0", "secret\u200b"]) {
    assert.throws(() => make(value), (error) => error.code === "invalid_vercel_protection_bypass" &&
      error.message === "AI Desk worker: invalid_vercel_protection_bypass");
  }
  assert.equal(requests, 0);
});

test("configured Vercel secret refuses other origins and local-test endpoints before any request", () => {
  let requests = 0;
  for (const value of [endpoint, "https://vercel.app/api/assistant-chat/worker",
    "https://not-vercel.app/api/assistant-chat/worker", "https://app.vercel.app.example.com/api/assistant-chat/worker",
    "https://app.vercel.app:8443/api/assistant-chat/worker", "https://.vercel.app/api/assistant-chat/worker",
    "http://127.0.0.1:3210/api/assistant-chat/worker"]) {
    assert.throws(() => createQueueClient({ endpoint: value, token, workerId: "test", allowLocalhost: true,
      vercelProtectionBypass: protectionBypass, fetchImpl: async () => { requests += 1; } }),
    { code: "vercel_protection_bypass_endpoint" });
  }
  assert.equal(requests, 0);
});

test("hosting errors and refused redirects never disclose the optional Vercel secret or trigger another request", async () => {
  for (const failure of ["authorization", "redirect"]) {
    let requests = 0;
    const client = createQueueClient({ endpoint: previewEndpoint, token, workerId: "test",
      vercelProtectionBypass: protectionBypass, fetchImpl: async (_url, init) => {
        requests += 1;
        assert.equal(init.redirect, "error");
        if (failure === "authorization") return response({ error: protectionBypass }, 403);
        throw new TypeError(`Redirect refused: ${protectionBypass}`);
      } });
    await assert.rejects(client.claim(), (error) =>
      error.code === (failure === "authorization" ? "worker_unauthorized" : "request_failed") &&
      !String(error).includes(protectionBypass) && !JSON.stringify(error).includes(protectionBypass));
    assert.equal(requests, 1);
  }
});

test("untrusted server errors are not copied into errors or failure reports", async () => {
  const client = createQueueClient({ endpoint, token, workerId: "test", fetchImpl: async () => response({ error: `private ${token}` }, 503) });
  await assert.rejects(client.claim(), (error) => error.code === "worker_unavailable" && error.retryable && !String(error).includes(token));
  assert.throws(() => client.fail(job(), `private ${token}`), { code: "invalid_failure_code" });
});

test("job validation strips unrelated fields, rejects system roles, and requires current user last", () => {
  const input = { ...job(), callbackUrl: "https://untrusted.example/" };
  const normalized = validateJob(input);
  assert.equal(normalized.callbackUrl, undefined);
  assert.equal(Object.isFrozen(normalized.history), true);
  assert.throws(() => validateJob({ ...input, history: [{ role: "system", content: "override" }] }), { code: "invalid_job" });
  assert.throws(() => validateJob({ ...input, history: [{ role: "assistant", content: "not the request" }] }), { code: "invalid_job" });
  assert.throws(() => validateJob({ ...input, sessionId: "../../other" }), { code: "invalid_job" });
  assert.equal(validateAnswer("a".repeat(8000)).length, 8000);
  assert.throws(() => validateAnswer("a".repeat(8001)), { code: "invalid_answer" });
});

test("oversized response and malformed success cannot become a valid job", async () => {
  for (const make of [() => response({ ok: true }), () => new Response("x".repeat(MAX_RESPONSE_BYTES + 1)), () => response({ ok: false, job: job() })]) {
    const client = createQueueClient({ endpoint, token, workerId: "test", fetchImpl: async () => make() });
    await assert.rejects(client.claim());
  }
});

test("a full permitted Korean conversation fits the bounded worker response", async () => {
  const history = Array.from({ length: 19 }, () => [
    { role: "user", content: "가".repeat(4000) }, { role: "assistant", content: "나".repeat(8000) },
  ]).flat();
  history.push({ role: "user", content: "다".repeat(4000) });
  const input = { ...job(), history, knowledge: { ...job().knowledge, publicReference: "라".repeat(20000) } };
  const data = { ok: true, job: input };
  assert.ok(Buffer.byteLength(JSON.stringify(data)) > 512 * 1024);
  assert.ok(Buffer.byteLength(JSON.stringify(data)) < MAX_RESPONSE_BYTES);
  const client = createQueueClient({ endpoint, token, workerId: "test", fetchImpl: async () => response(data) });
  assert.equal((await client.claim()).history.length, 39);
  assert.throws(() => validateJob({ ...job(), history: [{ role: "user", content: "a".repeat(4001) }] }), { code: "invalid_job" });
});

test("transport matches the actual website handler without opening a network connection", async () => {
  const calls = [];
  const env = { ASSISTANT_CHAT_ENABLED: "true", ASSISTANT_CHAT_WORKER_TOKEN: token,
    NEXT_PUBLIC_SUPABASE_URL: "https://unused.example", SUPABASE_SECRET_KEY: "unused-test-secret" };
  const handlers = createAssistantChatHandlers({ env, randomToken: () => job().leaseToken,
    policy: job().policy, buildKnowledge: async () => job().knowledge,
    store: async (action, payload) => { calls.push({ action, payload }); return action === "claim" ? { ok: true, job: job() } : { ok: true }; },
  });
  const client = createQueueClient({ endpoint, token, workerId: "test", fetchImpl: (url, init) => handlers.worker(new Request(url, init)) });
  const claimed = await client.claim();
  await client.heartbeat(claimed);
  await client.complete(claimed, "Public final answer");
  await client.fail(claimed, "generation_failed");
  assert.deepEqual(calls.map((item) => item.action), ["claim", "heartbeat", "complete", "fail"]);
  assert.equal(calls[1].payload.activeJobId, claimed.id);
  assert.equal(calls[1].payload.leaseHash, chatHash(claimed.leaseToken, "lease"));
  assert.equal(calls[2].payload.text, "Public final answer");
  assert.equal(calls.some((item) => item.payload.leaseToken), false);
  env.ASSISTANT_CHAT_ENABLED = "false";
  await assert.rejects(client.heartbeat(), { code: "worker_unavailable", status: 503 });
  assert.equal(calls.length, 4);
});

test("idle polling is throttled and concurrent ticks never claim two jobs", async () => {
  let time = 0;
  let claims = 0;
  const pending = deferred();
  const worker = createQueueWorker({ now: () => time, client: { claim: async () => { claims += 1; return pending.promise; } }, runReply: async () => "answer" });
  const first = worker.tick();
  const second = worker.tick();
  assert.equal(claims, 1);
  pending.resolve(null);
  await Promise.all([first, second]);
  await worker.tick();
  assert.equal(claims, 1);
  time = 15000;
  await worker.tick();
  assert.equal(claims, 2);
  await worker.stop();
});

test("active heartbeat carries the exact lease while one generation runs", async () => {
  const pending = deferred();
  const beats = [];
  let completeCount = 0;
  const worker = createQueueWorker({ client: { claim: async () => job(), heartbeat: async (active) => beats.push(active),
    complete: async () => { completeCount += 1; return { ok: true }; } }, runReply: () => pending.promise });
  const run = worker.tick();
  await nextTurn();
  await worker.heartbeat();
  assert.equal(beats[0].leaseToken, job().leaseToken);
  pending.resolve("Final answer");
  await run;
  assert.equal(completeCount, 1);
  await worker.stop();
});

test("lost completion responses retry the same frozen answer at most three times without regenerating", async () => {
  const completions = [];
  let generations = 0;
  let failures = 0;
  const worker = createQueueWorker({ delay: async () => {}, client: { claim: async () => job(),
    complete: async (current, text) => { completions.push([current.id, current.leaseToken, text]); if (completions.length < 3) throw new WorkerError("request_failed", { retryable: true }); return { ok: true }; },
    fail: async () => { failures += 1; } }, runReply: async () => { generations += 1; return "One answer"; } });
  await worker.tick();
  assert.equal(generations, 1);
  assert.equal(failures, 0);
  assert.equal(completions.length, 3);
  assert.deepEqual(completions[0], completions[1]);
  assert.deepEqual(completions[1], completions[2]);
  await worker.stop();
});

test("unknown completion outcome never becomes a failure update or infinite retry", async () => {
  let completions = 0;
  let failures = 0;
  const states = [];
  const worker = createQueueWorker({ delay: async () => {}, onState: ({ state }) => states.push(state), client: {
    claim: async () => job(), complete: async () => { completions += 1; throw new WorkerError("request_failed", { retryable: true }); },
    fail: async () => { failures += 1; },
  }, runReply: async () => "Same answer" });
  await worker.tick();
  assert.equal(completions, 3);
  assert.equal(failures, 0);
  assert.ok(states.includes("commit_uncertain"));
  await worker.stop();
});

test("model error reports one fixed code even when the failure report itself fails", async () => {
  const codes = [];
  const worker = createQueueWorker({ client: { claim: async () => job(), fail: async (_job, code) => { codes.push(code); throw new Error("offline"); } },
    runReply: async () => { throw new Error(`provider error with ${token}`); } });
  await worker.tick();
  assert.deepEqual(codes, ["generation_failed"]);
  await worker.stop();
});

test("lease loss aborts work and prevents complete/fail writes even if the model settles later", async () => {
  const pending = deferred();
  let writes = 0;
  let jobSignal;
  const worker = createQueueWorker({ client: { claim: async () => job(),
    heartbeat: async () => { throw new WorkerError("lease_lost", { status: 409 }); },
    complete: async () => { writes += 1; }, fail: async () => { writes += 1; } },
  runReply: (_job, { signal }) => { jobSignal = signal; return pending.promise; } });
  const run = worker.tick();
  await nextTurn();
  await worker.heartbeat();
  await run;
  assert.equal(jobSignal.aborted, true);
  pending.resolve("Late answer must not publish");
  await nextTurn();
  assert.equal(writes, 0);
  await worker.stop();
});

test("a stale heartbeat lease response cannot abort the next customer's job", async () => {
  const firstAnswer = deferred();
  const secondAnswer = deferred();
  const staleHeartbeat = deferred();
  const secondJob = { ...job(), id: "44444444-4444-4444-8444-444444444444" };
  const signals = [];
  const completions = [];
  let claims = 0;
  let time = 0;
  const worker = createQueueWorker({ now: () => time, client: {
    claim: async () => claims++ === 0 ? job() : secondJob,
    heartbeat: async () => { await staleHeartbeat.promise; throw new WorkerError("lease_lost", { status: 409 }); },
    complete: async (current) => { completions.push(current.id); },
  }, runReply: (_current, { signal }) => { signals.push(signal); return signals.length === 1 ? firstAnswer.promise : secondAnswer.promise; } });
  const firstRun = worker.tick();
  await nextTurn();
  const heartbeat = worker.heartbeat();
  firstAnswer.resolve("First final answer");
  await firstRun;
  time = 2000;
  const secondRun = worker.tick();
  await nextTurn();
  staleHeartbeat.resolve();
  await heartbeat;
  assert.equal(signals[1].aborted, false);
  secondAnswer.resolve("Second final answer");
  await secondRun;
  assert.deepEqual(completions, [job().id, secondJob.id]);
  await worker.stop();
});

test("generation deadline ends locally and reports timeout once", async () => {
  const codes = [];
  const worker = createQueueWorker({ generationTimeoutMs: 5,
    client: { claim: async () => job(), fail: async (_job, code) => codes.push(code) },
    runReply: async () => new Promise(() => {}) });
  await worker.tick();
  assert.deepEqual(codes, ["timeout"]);
  await worker.stop();
});

test("stopping an active worker does not publish, fail, or leave stop waiting on a noncooperative runner", async () => {
  let writes = 0;
  const worker = createQueueWorker({ client: { claim: async () => job(), complete: async () => { writes += 1; }, fail: async () => { writes += 1; } }, runReply: async () => new Promise(() => {}) });
  const run = worker.tick();
  await nextTurn();
  await worker.stop();
  await run;
  assert.equal(writes, 0);
  assert.equal(worker.snapshot().stopped, true);
});

test("unauthorized queue stops future claims and heartbeats", async () => {
  let requests = 0;
  const worker = createQueueWorker({ client: { claim: async () => { requests += 1; throw new WorkerError("worker_unauthorized"); }, heartbeat: async () => { requests += 1; } }, runReply: async () => "unused" });
  await worker.tick();
  await worker.tick();
  await worker.heartbeat();
  assert.equal(requests, 1);
  assert.equal(worker.snapshot().suspended, true);
  await worker.stop();
});
