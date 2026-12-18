import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

// Execute actual PostgreSQL operations, never SQL-text snapshots. No remote
// database URL or credentials are read. Missing local PGlite is a skipped gate.
function localEnginePath() {
  const resolvers = [createRequire(import.meta.url)];
  const runtimeModules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
  if (runtimeModules) resolvers.push(createRequire(join(runtimeModules, "__chat_sql_fixture__.cjs")));
  for (const resolver of resolvers) {
    try {
      return resolver.resolve("@electric-sql/pglite");
    } catch (error) {
      if (error.code !== "MODULE_NOT_FOUND") throw error;
    }
  }
  return null;
}

const enginePath = localEnginePath();
const digest = (value) => createHash("sha256").update(value).digest("hex");
const workerId = "local-contract-worker";
const reference = {
  kind: "repair_case", slug: "한글-수리-안내", label: "공개 수리 사례", branchSlug: "seolleung",
  href: "/repair-cases/" + encodeURIComponent("한글-수리-안내"),
  url: "https://www.ismileagain.co.kr/repair-cases/" + encodeURIComponent("한글-수리-안내"),
};
function createPayload(overrides = {}) {
  const id = randomUUID();
  return { id, tokenHash: digest("fixture-token-" + id), ipHash: digest("fixture-ip"),
    context: { branch: "", reference: null }, privacyVersion: "2026-12-15", ...overrides };
}

test("assistant chat SQL executes against an isolated local PostgreSQL engine", {
  skip: enginePath ? false : "No installed local PostgreSQL/PGlite engine; migration and SQL contracts were NOT executed.",
  concurrency: false,
  timeout: 120000,
}, async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Network access is forbidden in the SQL fixture."); };
  let db;
  try {
    const engine = await import(pathToFileURL(enginePath).href);
    const PGlite = engine.PGlite || engine.default?.PGlite;
    assert.equal(typeof PGlite, "function", "An installed engine must expose PGlite.");
    db = new PGlite(); // No data directory: the database exists only in memory.
    await db.exec([
      "create role anon; create role authenticated; create role service_role bypassrls;",
      "create schema private; grant usage on schema private to anon, authenticated;",
      "create table private.existing_application_state (id integer primary key);",
      "insert into private.existing_application_state values (1);",
      "grant select on private.existing_application_state to anon, authenticated;",
    ].join("\n"));
    const migration = await readFile(new URL("../supabase/migrations/20261215120000_assistant_chat.sql", import.meta.url), "utf8");
    await db.exec(migration);

    async function rpc(action, payload = {}) {
      await db.exec("set role service_role");
      try {
        const result = await db.query("select public.assistant_chat_operation($1, $2::jsonb) as result", [action, JSON.stringify(payload)]);
        return result.rows[0].result;
      } finally {
        await db.exec("reset role");
      }
    }
    async function scalar(sql, params = []) {
      return (await db.query(sql, params)).rows[0].value;
    }
    async function run(name, fn) {
      await t.test(name, async () => {
        await db.exec("reset role; truncate private.assistant_chat_sessions, private.assistant_chat_messages, private.assistant_chat_jobs, private.assistant_chat_workers, private.assistant_chat_budgets restart identity cascade;");
        await fn();
      });
    }
    async function ready(id = workerId) {
      assert.deepEqual(await rpc("heartbeat", { workerId: id }), { ok: true });
    }
    async function room(overrides = {}) {
      const payload = createPayload(overrides);
      const result = await rpc("create", payload);
      assert.equal(result.ok, true, JSON.stringify(result));
      return { ...payload, session: result.session };
    }
    const access = (session) => ({ id: session.id, tokenHash: session.tokenHash });
    async function send(session, text = "증상을 확인해 주세요.", messageId = randomUUID()) {
      const payload = { ...access(session), messageId, text };
      return { payload, result: await rpc("send", payload) };
    }
    async function claim(id = workerId, leaseHash = digest(randomUUID())) {
      const result = await rpc("claim", { workerId: id, leaseHash });
      assert.equal(result.ok, true, JSON.stringify(result));
      return { ...result, workerId: id, leaseHash };
    }
    async function finish(assigned, text = "확인 후 안내해 드립니다.") {
      const payload = { workerId: assigned.workerId, jobId: assigned.job.id, leaseHash: assigned.leaseHash, text, textHash: digest(text) };
      return { payload, result: await rpc("complete", payload) };
    }
    async function successfulTurn(session, text = "고객 질문", answer = "안내 응답") {
      const submitted = await send(session, text);
      assert.equal(submitted.result.ok, true, JSON.stringify(submitted.result));
      const assigned = await claim();
      assert.equal(assigned.job.messageId, submitted.payload.messageId);
      const completed = await finish(assigned, answer);
      assert.equal(completed.result.ok, true, JSON.stringify(completed.result));
      return { submitted, assigned, completed };
    }

    await run("browser roles cannot access chat while unrelated private schema access remains", async () => {
      for (const role of ["anon", "authenticated"]) {
        await db.exec("set role " + role);
        try {
          assert.equal(await scalar("select count(*)::integer as value from private.existing_application_state"), 1);
          await assert.rejects(db.query("select public.assistant_chat_operation('status', '{}'::jsonb)"), (error) => error.code === "42501");
          for (const table of ["sessions", "messages", "jobs", "workers", "budgets"]) {
            await assert.rejects(db.query("select * from private.assistant_chat_" + table), (error) => error.code === "42501");
          }
        } finally {
          await db.exec("reset role");
        }
      }
      assert.equal(await scalar("select count(*)::integer as value from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname like 'assistant_chat_%' and c.relkind = 'r' and c.relrowsecurity"), 5);
      assert.equal(await scalar("select prosecdef as value from pg_proc where oid = 'public.assistant_chat_operation(text,jsonb)'::regprocedure"), false);
      assert.equal((await rpc("status")).ok, true);
      await db.exec(migration);
      assert.equal(await scalar("select has_schema_privilege('anon', 'private', 'USAGE') as value"), true);
    });

    await run("readiness gates creation and each room has seven days of access", async () => {
      assert.deepEqual(await rpc("status"), { ok: true, available: false, reason: "worker_offline" });
      assert.equal((await rpc("create", createPayload())).code, "worker_offline");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_sessions"), 0);
      await ready();
      assert.deepEqual(await rpc("status"), { ok: true, available: true, reason: "ready" });
      const session = await room({ context: { branch: "seolleung", reference } });
      assert.deepEqual(session.session.context, { branch: "seolleung", reference });
      assert.equal(session.session.status, "open");
      assert.equal(await scalar("select extract(epoch from expires_at - created_at)::integer as value from private.assistant_chat_sessions where id = $1", [session.id]), 7 * 86400);
      const retry = { ...session };
      delete retry.session;
      assert.deepEqual((await rpc("create", retry)).session, session.session);
      await db.exec("update private.assistant_chat_workers set last_seen_at = clock_timestamp() - interval '91 seconds'");
      assert.equal((await rpc("status")).available, false);
    });

    await run("SQL validates types, exact keys, privacy version and canonical public references", async () => {
      await ready();
      const invalid = [
        { id: "bad-id" }, { id: "12345678-abcd-1a12-8b12-123456789012" },
        { tokenHash: "RAW-TOKEN" }, { ipHash: null }, { privacyVersion: "other" }, { context: null },
        { context: { branch: "unknown" } }, { context: { branch: null } },
        { context: { reference: { ...reference, url: "https://outside.invalid/" } } },
        { context: { reference: { ...reference, href: "/repair-cases/unrelated" } } },
        { context: { reference: { ...reference, slug: "../case" } } },
        { context: { reference: { ...reference, label: "가".repeat(141) } } },
        { context: { reference: { ...reference, branchSlug: "unknown" } } },
        { context: { reference: { ...reference, email: "private@example.invalid" } } },
        { context: { reference: { ...reference, kind: "repair_service", slug: "unlisted" } } },
        { arbitrary: "not permitted" },
      ];
      for (const override of invalid) assert.equal((await rpc("create", createPayload(override))).code, "invalid_request", JSON.stringify(override));
      assert.equal((await rpc("status", { extra: true })).code, "invalid_request");
      assert.equal((await rpc("unknown")).code, "invalid_request");
      assert.equal((await rpc("create", null)).code, "invalid_request");
      assert.equal((await rpc("create", [])).code, "invalid_request");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_sessions"), 0);
      const service = { kind: "repair_service", slug: "surface", label: "Surface", href: "/repair-services/surface", url: "https://www.ismileagain.co.kr/repair-services/surface", branchSlug: "" };
      assert.deepEqual((await room({ context: { reference: service } })).session.context.reference, service);
    });

    await run("wrong keys and expiry have the same response and cleanup cascades completed messages", async () => {
      await ready();
      const first = await room();
      const second = await room();
      await successfulTurn(first, "첫 방 질문");
      const denied = await rpc("read", { id: first.id, tokenHash: second.tokenHash });
      assert.deepEqual(denied, await rpc("read", { id: randomUUID(), tokenHash: first.tokenHash }));
      assert.equal(denied.code, "not_found");
      assert.deepEqual((await rpc("read", access(second))).messages, []);
      await db.query("update private.assistant_chat_sessions set expires_at = clock_timestamp() - interval '1 second' where id = $1", [first.id]);
      assert.deepEqual(await rpc("read", access(first)), denied);
      assert.equal((await rpc("send", { ...access(first), messageId: randomUUID(), text: "늦은 질문" })).code, "not_found");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_sessions"), 2);
      await ready();
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_sessions"), 1);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_messages"), 0);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_jobs"), 0);
    });

    await run("send is atomic and duplicate lookup precedes pending, offline, rate and closed checks", async () => {
      await ready();
      const session = await room();
      const first = await send(session);
      assert.equal(first.result.state, "queued");
      assert.equal(first.result.deduplicated, false);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_messages"), 1);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_jobs"), 1);
      assert.equal((await rpc("send", first.payload)).deduplicated, true);
      assert.equal((await rpc("send", { ...first.payload, text: "다른 내용" })).code, "conflict");
      assert.equal((await send(session, "별도 질문")).result.code, "pending_message");
      await db.exec("update private.assistant_chat_workers set last_seen_at = clock_timestamp() - interval '91 seconds'");
      await db.exec("update private.assistant_chat_budgets set request_count = 999");
      assert.equal((await rpc("send", first.payload)).deduplicated, true);
      assert.equal((await rpc("close", access(session))).session.status, "closed");
      const retry = await rpc("send", first.payload);
      assert.equal(retry.deduplicated, true);
      assert.equal(retry.state, "failed");
      assert.equal((await send(session, "새 질문")).result.code, "closed");
      assert.equal(await scalar("select turn_count as value from private.assistant_chat_sessions where id = $1", [session.id]), 1);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_jobs"), 1);
    });

    await run("message bounds and schema constraints reject empty, oversized and malformed turns", async () => {
      await ready();
      const session = await room();
      for (const text of ["", " \n\t", "가".repeat(4001), 42, null]) {
        assert.equal((await rpc("send", { ...access(session), messageId: randomUUID(), text })).code, "invalid_request");
      }
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_jobs"), 0);
      assert.equal(await scalar("select turn_count as value from private.assistant_chat_sessions where id = $1", [session.id]), 0);
      await assert.rejects(db.query("insert into private.assistant_chat_messages(session_id, id, role, content, state) values ($1, $2, 'user', 'missing client id', 'queued')", [session.id, randomUUID()]), (error) => error.code === "23514");
      assert.equal((await send(session, "가".repeat(4000))).result.ok, true);
      const assigned = await claim();
      assert.equal((await finish(assigned, "가".repeat(8001))).result.code, "invalid_request");
      assert.equal((await finish(assigned, "가".repeat(8000))).result.ok, true);
      assert.equal((await rpc("read", access(session))).messages[1].content.length, 8000);
    });

    await run("one lease saves one reply and completion acknowledgement survives closure and expiry", async () => {
      await ready();
      const session = await room();
      const submitted = await send(session, "대기 질문");
      const assigned = await claim();
      assert.deepEqual(assigned.job.history, [{ role: "user", content: "대기 질문" }]);
      assert.equal(assigned.job.sessionId, session.id);
      assert.equal(assigned.job.messageId, submitted.payload.messageId);
      const payload = { workerId, jobId: assigned.job.id, leaseHash: assigned.leaseHash, text: "최종 응답", textHash: digest("최종 응답") };
      assert.equal((await rpc("complete", { ...payload, leaseHash: digest("wrong lease") })).code, "lease_lost");
      assert.equal((await rpc("complete", { ...payload, workerId: "another-worker" })).code, "lease_lost");
      assert.equal((await rpc("complete", payload)).deduplicated, false);
      assert.equal((await rpc("complete", payload)).deduplicated, true);
      assert.equal((await rpc("complete", { ...payload, text: "변경 응답" })).code, "conflict");
      assert.equal((await rpc("complete", { ...payload, textHash: digest("different hash") })).code, "conflict");
      await rpc("close", access(session));
      await db.query("update private.assistant_chat_sessions set expires_at = clock_timestamp() - interval '1 second' where id = $1", [session.id]);
      assert.equal((await rpc("complete", payload)).deduplicated, true);
      assert.equal((await rpc("read", access(session))).code, "not_found");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_messages where role = 'assistant'"), 1);
      await ready();
      assert.equal((await rpc("complete", payload)).code, "lease_lost");
    });

    await run("expired processing is never automatically repeated and failed questions stay out of history", async () => {
      await ready();
      const session = await room();
      await successfulTurn(session, "완료 질문", "완료 안내");
      assert.equal((await send(session, "처리 중 실패할 질문")).result.ok, true);
      const expired = await claim();
      await db.query("update private.assistant_chat_jobs set lease_expires_at = clock_timestamp() - interval '1 second' where id = $1", [expired.job.id]);
      assert.equal((await claim()).job, null);
      assert.equal(await scalar("select state as value from private.assistant_chat_jobs where id = $1", [expired.job.id]), "failed");
      assert.equal(await scalar("select attempts as value from private.assistant_chat_jobs where id = $1", [expired.job.id]), 1);
      assert.equal((await finish(expired)).result.code, "lease_lost");
      assert.equal((await send(session, "사용자가 새로 보낸 질문")).result.ok, true);
      const next = await claim();
      assert.notEqual(next.job.id, expired.job.id);
      assert.deepEqual(next.job.history, [{ role: "user", content: "완료 질문" }, { role: "assistant", content: "완료 안내" }, { role: "user", content: "사용자가 새로 보낸 질문" }]);
    });

    await run("authenticated reads settle only their own stale turn when the worker is unavailable", async () => {
      await ready();
      const first = await room();
      const second = await room();
      assert.equal((await send(first, "첫 방 대기")).result.ok, true);
      assert.equal((await send(second, "둘째 방 대기")).result.ok, true);
      await db.exec("update private.assistant_chat_jobs set created_at = clock_timestamp() - interval '16 minutes'");
      await db.exec("update private.assistant_chat_workers set last_seen_at = clock_timestamp() - interval '91 seconds'");
      assert.equal((await rpc("read", { id: first.id, tokenHash: second.tokenHash })).code, "not_found");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_jobs where state = 'queued'"), 2);
      const read = await rpc("read", access(first));
      assert.equal(read.available, false);
      assert.equal(read.messages[0].state, "failed");
      assert.equal(await scalar("select state as value from private.assistant_chat_jobs where session_id = $1", [second.id]), "queued");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_sessions"), 2);
    });

    await run("processing follows its lease rather than queue age and heartbeat cannot revive expired work", async () => {
      await ready();
      const session = await room();
      assert.equal((await send(session)).result.ok, true);
      const assigned = await claim();
      await db.query("update private.assistant_chat_jobs set created_at = clock_timestamp() - interval '16 minutes', lease_expires_at = clock_timestamp() + interval '20 seconds' where id = $1", [assigned.job.id]);
      assert.equal((await rpc("read", access(session))).messages[0].state, "processing");
      const heartbeat = { workerId, activeJobId: assigned.job.id, leaseHash: assigned.leaseHash };
      assert.equal((await rpc("heartbeat", { ...heartbeat, leaseHash: digest("stale lease") })).code, "lease_lost");
      assert.equal((await rpc("heartbeat", heartbeat)).ok, true);
      assert.equal(await scalar("select (lease_expires_at > clock_timestamp() + interval '170 seconds') as value from private.assistant_chat_jobs where id = $1", [assigned.job.id]), true);
      await db.query("update private.assistant_chat_jobs set lease_expires_at = clock_timestamp() - interval '1 second' where id = $1", [assigned.job.id]);
      assert.equal((await rpc("heartbeat", heartbeat)).code, "lease_lost");
      assert.equal((await rpc("read", access(session))).messages[0].state, "failed");
      assert.equal((await claim()).job, null);
    });

    await run("a worker has one active job and explicit failure and close remain idempotent", async () => {
      await ready();
      const first = await room();
      const second = await room();
      await send(first, "첫 질문");
      await send(second, "둘째 질문");
      const assigned = await claim();
      assert.equal((await claim()).job, null);
      const failure = { workerId, jobId: assigned.job.id, leaseHash: assigned.leaseHash, code: "generation_failed" };
      assert.equal((await rpc("fail", { ...failure, code: "private provider exception" })).code, "invalid_request");
      assert.deepEqual(await rpc("fail", failure), { ok: true });
      assert.deepEqual(await rpc("fail", failure), { ok: true });
      assert.equal((await finish(assigned)).result.code, "lease_lost");
      const next = await claim();
      assert.notEqual(next.job.sessionId, assigned.job.sessionId);
      const pendingRoom = next.job.sessionId === first.id ? first : second;
      const closed = await rpc("close", access(pendingRoom));
      assert.equal(closed.session.status, "closed");
      assert.deepEqual(await rpc("close", access(pendingRoom)), closed);
      assert.equal((await finish(next)).result.code, "closed");
    });

    await run("creation quotas reject atomically without spending global budget on IP rejections", async () => {
      await ready();
      for (let index = 0; index < 5; index++) await room();
      const denied = await rpc("create", createPayload());
      assert.equal(denied.code, "rate_limited");
      assert.ok(denied.retryAfter > 0 && denied.retryAfter <= 600);
      assert.equal(await scalar("select request_count as value from private.assistant_chat_budgets where scope = 'create_global'"), 5);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_budgets where scope = 'send_global'"), 0);
      await db.exec("update private.assistant_chat_budgets set request_count = 29 where scope = 'create_global'");
      await room({ ipHash: digest("different ip") });
      assert.equal((await rpc("create", createPayload({ ipHash: digest("third ip") }))).code, "rate_limited");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_sessions"), 6);
    });

    await run("room and global message quotas reject before insertion without consuming a turn", async () => {
      await ready();
      const session = await room();
      for (let index = 0; index < 5; index++) await successfulTurn(session, "질문 " + index);
      assert.equal((await send(session, "너무 빠른 질문")).result.code, "rate_limited");
      assert.equal(await scalar("select request_count as value from private.assistant_chat_budgets where scope = 'send_global'"), 5);
      assert.equal(await scalar("select turn_count as value from private.assistant_chat_sessions where id = $1", [session.id]), 5);
      await db.exec("update private.assistant_chat_budgets set reset_at = clock_timestamp() - interval '1 second' where scope = 'send_room'");
      await db.exec("update private.assistant_chat_budgets set request_count = 119 where scope = 'send_global'");
      await successfulTurn(session, "시간이 지난 다음 질문");
      assert.equal((await send(session, "전체 한도 밖 질문")).result.code, "rate_limited");
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_jobs"), 6);
      assert.equal(await scalar("select turn_count as value from private.assistant_chat_sessions where id = $1", [session.id]), 6);
    });

    await run("a room stops after twenty explicit turns and still recovers the final acknowledgement", async () => {
      await ready();
      const session = await room();
      let last;
      for (let index = 0; index < 20; index++) {
        await db.exec("update private.assistant_chat_budgets set reset_at = clock_timestamp() - interval '1 second' where scope = 'send_room'");
        last = await successfulTurn(session, "질문 " + index);
      }
      assert.equal((await send(session, "한도 이후 질문")).result.code, "limit_reached");
      assert.equal((await rpc("send", last.submitted.payload)).deduplicated, true);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_jobs"), 20);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_messages"), 40);
    });
  } finally {
    try {
      if (db) await db.close();
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});
