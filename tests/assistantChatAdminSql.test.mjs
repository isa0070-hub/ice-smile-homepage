import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { createAssistantChatAdminHandlers } from "../src/lib/assistantChatAdmin.js";

// Real, local PostgreSQL semantics only. This fixture has no network, model
// request, deployment credentials, or access to the shop's database.
function localEnginePath() {
  const resolvers = [createRequire(import.meta.url)];
  if (process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES) {
    resolvers.push(createRequire(join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, "__chat_admin_sql_fixture__.cjs")));
  }
  for (const resolver of resolvers) {
    try { return resolver.resolve("@electric-sql/pglite"); }
    catch (error) { if (error.code !== "MODULE_NOT_FOUND") throw error; }
  }
  return null;
}

const enginePath = localEnginePath();
const hash = (value) => createHash("sha256").update(value).digest("hex");
const workerId = "admin-fixture-worker";
const emptyCounts = { conversations: 0, questions: 0, replies: 0 };
const baseMigrationUrl = new URL("../supabase/migrations/20261215120000_assistant_chat.sql", import.meta.url);
const adminMigrationUrl = new URL("../supabase/migrations/20261215160000_assistant_chat_admin.sql", import.meta.url);

test("AI chat admin migration and counts execute in isolated PostgreSQL", {
  skip: enginePath ? false : "No installed local PostgreSQL/PGlite engine; admin SQL was NOT executed.",
  concurrency: false,
  timeout: 120000,
}, async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Network access is forbidden in the SQL fixture."); };
  let db;
  try {
    const engine = await import(pathToFileURL(enginePath).href);
    db = new (engine.PGlite || engine.default?.PGlite)();
    await db.exec([
      "create role anon; create role authenticated; create role service_role bypassrls;",
      "create schema private; grant usage on schema private to anon, authenticated;",
      "create table private.existing_application_state(id integer primary key);",
      "insert into private.existing_application_state values (1);",
      "grant select on private.existing_application_state to anon, authenticated;",
    ].join("\n"));
    await db.exec(await readFile(baseMigrationUrl, "utf8"));
    const migration = await readFile(adminMigrationUrl, "utf8");

    async function call(name, action, payload = {}) {
      await db.exec("set role service_role");
      try {
        const result = await db.query(`select public.${name}($1, $2::jsonb) as result`, [action, JSON.stringify(payload)]);
        return result.rows[0].result;
      } finally { await db.exec("reset role"); }
    }
    const rpc = (action, payload) => call("assistant_chat_operation", action, payload);
    const admin = (action = "overview", payload = {}) => call("assistant_chat_admin", action, payload);
    const scalar = async (sql, params = []) => (await db.query(sql, params)).rows[0].value;
    const access = (room) => ({ id: room.id, tokenHash: room.tokenHash });
    async function ready() { assert.deepEqual(await rpc("heartbeat", { workerId }), { ok: true }); }
    async function createRoom() {
      const id = randomUUID();
      const payload = { id, tokenHash: hash("token-" + id), ipHash: hash("ip-" + id),
        context: { branch: "gangbyeon", reference: null }, privacyVersion: "2026-12-15" };
      assert.equal((await rpc("create", payload)).ok, true);
      return payload;
    }
    async function send(room, text = "아이폰 화면 수리 문의", messageId = randomUUID()) {
      const payload = { ...access(room), text, messageId };
      return { payload, result: await rpc("send", payload) };
    }
    async function completeNext(text = "화면 상태를 먼저 확인할게요.") {
      const leaseHash = hash(randomUUID());
      const assigned = await rpc("claim", { workerId, leaseHash });
      assert.ok(assigned.job, JSON.stringify(assigned));
      const payload = { workerId, jobId: assigned.job.id, leaseHash, text, textHash: hash(text) };
      const result = await rpc("complete", payload);
      assert.equal(result.ok, true, JSON.stringify(result));
      return { payload, assigned, result };
    }
    async function seedRoom({ at = new Date().toISOString(), expiresAt = null, text = "상담 질문", reply = false, empty = false } = {}) {
      const id = randomUUID();
      const payload = { id, tokenHash: hash("seed-token-" + id), ipHash: hash("seed-ip-" + id) };
      await db.query(`insert into private.assistant_chat_sessions
        (id, token_hash, ip_hash, privacy_version, created_at, expires_at, context)
        values ($1, $2, $3, '2026-12-15', $4::timestamptz,
          coalesce($5::timestamptz, clock_timestamp() + interval '7 days'),
          '{"branch":"seolleung","reference":null}'::jsonb)`, [id, payload.tokenHash, payload.ipHash, at, expiresAt]);
      if (!empty) {
        const messageId = randomUUID();
        await db.query(`insert into private.assistant_chat_messages
          (session_id, id, client_message_id, role, content, state, created_at)
          values ($1, $2, $2, 'user', $3, 'completed', $4::timestamptz)`, [id, messageId, text, at]);
        if (reply) await db.query(`insert into private.assistant_chat_messages
          (session_id, id, role, content, state, created_at, reply_to)
          values ($1, $2, 'assistant', '저장된 답변', 'completed', $3::timestamptz, $4)`, [id, randomUUID(), at, messageId]);
        payload.messageId = messageId;
      }
      return payload;
    }
    async function run(name, fn) {
      await t.test(name, async () => {
        await db.exec(`reset role;
          truncate private.assistant_chat_sessions, private.assistant_chat_messages,
            private.assistant_chat_jobs, private.assistant_chat_workers,
            private.assistant_chat_budgets, private.assistant_chat_daily_totals
            restart identity cascade;`);
        await fn();
      });
    }

    const countingTrigger = async () => (await db.query(`
      select oid::text as id, tgfoid::regprocedure::text as function,
        tgenabled as enabled, pg_get_triggerdef(oid) as definition
      from pg_trigger
      where tgrelid = 'private.assistant_chat_messages'::regclass
        and tgname = 'assistant_chat_count_message' and not tgisinternal
    `)).rows;

    await t.test("an existing namesake trigger is preserved and the fresh admin install rolls back", async () => {
      await db.exec(`
        create function private.admin_fixture_existing_count() returns trigger
          language plpgsql as $f$ begin return new; end; $f$;
        create trigger assistant_chat_count_message
          after insert on private.assistant_chat_messages
          for each row execute function private.admin_fixture_existing_count();
      `);
      try {
        const originalTrigger = await countingTrigger();
        assert.equal(originalTrigger.length, 1);
        try {
          await assert.rejects(db.exec(migration), (error) => error.code === "42710");
        } finally {
          await db.exec("rollback");
        }
        assert.deepEqual(await countingTrigger(), originalTrigger);
        for (const table of ["assistant_chat_daily_totals", "assistant_chat_tracking"]) {
          assert.equal(await scalar("select to_regclass($1)::text as value", ["private." + table]), null);
        }
        assert.equal(await scalar("select to_regprocedure('private.assistant_chat_count_message()')::text as value"), null);
        assert.equal(await scalar("select to_regprocedure('public.assistant_chat_admin(text,jsonb)')::text as value"), null);
        assert.equal(await scalar("select count(*)::integer as value from private.existing_application_state"), 1);
      } finally {
        await db.exec(`
          drop trigger assistant_chat_count_message on private.assistant_chat_messages;
          drop function private.admin_fixture_existing_count();
        `);
      }
    });

    await t.test("one-time backfill has explicit coverage and a rejected replay preserves it", async () => {
      const earlier = new Date(Date.now() - 2 * 86400000).toISOString();
      const retained = await seedRoom({ at: earlier, reply: true });
      const alreadyDeleted = await seedRoom({ at: new Date(Date.now() - 9 * 86400000).toISOString() });
      await db.query("delete from private.assistant_chat_sessions where id = $1", [alreadyDeleted.id]);
      await db.exec(migration);
      const first = await admin();
      assert.equal(first.ok, true);
      assert.deepEqual(first.summary.allTime, { conversations: 1, questions: 1, replies: 1 });
      assert.equal(Date.parse(first.backfilledFrom), Date.parse(earlier));
      assert.equal(first.trackingStartedAt, first.historyCompleteFrom);
      assert.ok(Date.parse(first.historyCompleteFrom) > Date.parse(first.backfilledFrom));
      assert.equal(first.sessions[0].id, retained.id);
      const originalTrigger = await countingTrigger();
      assert.equal(originalTrigger.length, 1);
      try {
        await assert.rejects(db.exec(migration), (error) => error.code === "42710");
      } finally {
        await db.exec("rollback");
      }
      const repeated = await admin();
      assert.deepEqual(repeated.summary, first.summary);
      assert.equal(repeated.trackingStartedAt, first.trackingStartedAt);
      assert.equal(repeated.backfilledFrom, first.backfilledFrom);
      assert.deepEqual(await countingTrigger(), originalTrigger);
    });

    await run("browser roles cannot read counters, transcripts or admin functions", async () => {
      for (const role of ["anon", "authenticated"]) {
        await db.exec("set role " + role);
        try {
          assert.equal(await scalar("select count(*)::integer as value from private.existing_application_state"), 1);
          await assert.rejects(db.query("select public.assistant_chat_admin('overview', '{}'::jsonb)"), (error) => error.code === "42501");
          for (const table of ["daily_totals", "tracking", "sessions", "messages"]) {
            await assert.rejects(db.query("select * from private.assistant_chat_" + table), (error) => error.code === "42501");
          }
          await assert.rejects(db.query("select private.assistant_chat_count_message()"), (error) => error.code === "42501");
        } finally { await db.exec("reset role"); }
      }
      assert.equal(await scalar("select prosecdef as value from pg_proc where oid = 'public.assistant_chat_admin(text,jsonb)'::regprocedure"), false);
      assert.equal(await scalar("select count(*)::integer as value from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname in ('assistant_chat_daily_totals','assistant_chat_tracking') and c.relrowsecurity"), 2);
      assert.equal((await admin()).ok, true);
    });

    await run("empty rooms do not count and exactly seven KST daily rows include zeros", async () => {
      await ready();
      const room = await createRoom();
      const view = await admin();
      assert.deepEqual(view.summary, { today: emptyCounts, month: emptyCounts, allTime: emptyCounts });
      assert.equal(view.timezone, "Asia/Seoul");
      assert.equal(view.daily.length, 7);
      assert.equal(new Set(view.daily.map((day) => day.date)).size, 7);
      for (const day of view.daily) assert.deepEqual({ conversations: day.conversations, questions: day.questions, replies: day.replies }, emptyCounts);
      assert.deepEqual(view.sessions, []);
      assert.equal(view.retainedSessions, 0);
      assert.deepEqual(view.page, { offset: 0, limit: 25, hasMore: false });
      assert.deepEqual(await admin("read", { id: room.id }), { ok: false, code: "not_found" });
    });

    await run("accepted questions and saved replies count once through retries and failures", async () => {
      await ready();
      const room = await createRoom();
      const submitted = await send(room);
      assert.equal(submitted.result.ok, true);
      assert.equal((await rpc("send", submitted.payload)).deduplicated, true);
      assert.equal((await rpc("send", { ...submitted.payload, text: "충돌하는 질문" })).code, "conflict");
      assert.equal((await send(room, "대기 중 추가 질문")).result.code, "pending_message");
      const completed = await completeNext();
      assert.equal((await rpc("complete", completed.payload)).deduplicated, true);
      assert.equal((await rpc("complete", { ...completed.payload, text: "변경된 응답" })).code, "conflict");
      assert.equal((await send(room, "두 번째 질문")).result.ok, true);
      const leaseHash = hash(randomUUID());
      const assigned = await rpc("claim", { workerId, leaseHash });
      const failed = { workerId, jobId: assigned.job.id, leaseHash, code: "generation_failed" };
      assert.equal((await rpc("fail", failed)).ok, true);
      assert.equal((await rpc("fail", failed)).ok, true);
      const view = await admin();
      assert.deepEqual(view.summary.allTime, { conversations: 1, questions: 2, replies: 1 });
      assert.equal(view.sessions[0].questionCount, 2);
      assert.equal(view.sessions[0].replyCount, 1);
      assert.equal(view.sessions[0].lastQuestionState, "failed");
      assert.equal((await admin("read", { id: room.id })).messages.length, 3);
    });

    await run("a transaction that cannot save its job also rolls back aggregate changes", async () => {
      await ready();
      const room = await createRoom();
      await db.exec(`create function private.admin_fixture_fail_job() returns trigger language plpgsql as $f$
        begin raise exception 'fixture job failure'; end; $f$;
        create trigger admin_fixture_fail_job before insert on private.assistant_chat_jobs
          for each row execute function private.admin_fixture_fail_job();`);
      try {
        assert.equal((await send(room)).result.code, "backend_unavailable");
        assert.deepEqual((await admin()).summary.allTime, emptyCounts);
        assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_messages"), 0);
        assert.equal(await scalar("select turn_count as value from private.assistant_chat_sessions where id = $1", [room.id]), 0);
      } finally {
        await db.exec("drop trigger admin_fixture_fail_job on private.assistant_chat_jobs; drop function private.admin_fixture_fail_job();");
      }
    });

    await run("closing and physical cleanup preserve counts but expired raw data is inaccessible", async () => {
      await ready();
      const room = await createRoom();
      assert.equal((await send(room)).result.ok, true);
      const completed = await completeNext();
      await rpc("close", access(room));
      assert.equal((await admin("read", { id: room.id })).session.status, "closed");
      assert.equal((await rpc("complete", completed.payload)).deduplicated, true);
      const before = (await admin()).summary;
      await db.query("update private.assistant_chat_sessions set expires_at = clock_timestamp() - interval '1 second' where id = $1", [room.id]);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_messages"), 2);
      assert.deepEqual(await admin("read", { id: room.id }), { ok: false, code: "not_found" });
      const expired = await admin();
      assert.equal(expired.retainedSessions, 0);
      assert.deepEqual(expired.sessions, []);
      assert.deepEqual(expired.summary, before);
      await ready();
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_sessions"), 0);
      assert.equal(await scalar("select count(*)::integer as value from private.assistant_chat_messages"), 0);
      assert.deepEqual((await admin()).summary, before);
    });

    await run("stale queue and processing states project as failed without admin writes", async () => {
      await ready();
      const queued = await createRoom();
      assert.equal((await send(queued)).result.ok, true);
      await db.query("update private.assistant_chat_jobs set created_at = clock_timestamp() - interval '16 minutes' where session_id = $1", [queued.id]);
      assert.equal((await admin("read", { id: queued.id })).messages[0].state, "failed");
      assert.equal((await admin()).sessions[0].lastQuestionState, "failed");
      assert.equal(await scalar("select state as value from private.assistant_chat_jobs where session_id = $1", [queued.id]), "queued");
      const processing = await createRoom();
      assert.equal((await send(processing)).result.ok, true);
      const assigned = await rpc("claim", { workerId, leaseHash: hash(randomUUID()) });
      assert.equal(assigned.job.sessionId, processing.id);
      await db.query("update private.assistant_chat_jobs set lease_expires_at = clock_timestamp() - interval '1 second' where session_id = $1", [processing.id]);
      assert.equal((await admin("read", { id: processing.id })).messages[0].state, "failed");
      assert.equal(await scalar("select state as value from private.assistant_chat_jobs where session_id = $1", [processing.id]), "processing");
      assert.deepEqual((await admin()).summary.allTime, { conversations: 2, questions: 2, replies: 0 });
    });

    await run("KST day and month boundaries count first questions separately from later turns", async () => {
      const today = await scalar("select (clock_timestamp() at time zone 'Asia/Seoul')::date::text as value");
      const midnight = Date.parse(today + "T00:00:00+09:00");
      const before = new Date(midnight - 1000).toISOString();
      const after = new Date(midnight + 1000).toISOString();
      const room = await seedRoom({ at: before });
      const secondId = randomUUID();
      await db.query(`insert into private.assistant_chat_messages
        (session_id, id, client_message_id, role, content, state, created_at)
        values ($1, $2, $2, 'user', '자정 이후의 추가 질문', 'completed', $3::timestamptz)`, [room.id, secondId, after]);
      await db.query(`insert into private.assistant_chat_messages
        (session_id, id, role, content, state, created_at, reply_to)
        values ($1, $2, 'assistant', '자정 이후 답변', 'completed', $3::timestamptz, $4)`, [room.id, randomUUID(), after, secondId]);
      await seedRoom({ at: after });
      let view = await admin();
      assert.equal(view.daily[6].date, today);
      assert.deepEqual(view.summary.today, { conversations: 1, questions: 2, replies: 1 });
      assert.deepEqual({ ...view.daily[5], date: null }, { date: null, conversations: 1, questions: 1, replies: 0 });
      assert.equal(view.sessions.find((s) => s.id === room.id).startedAt.slice(0, 10), before.slice(0, 10));
      const monthStart = Date.parse(today.slice(0, 7) + "-01T00:00:00+09:00");
      const older = new Date(monthStart - 1000).toISOString();
      const totalsBefore = view.summary;
      await seedRoom({ at: older });
      view = await admin();
      assert.deepEqual(view.summary.month, totalsBefore.month);
      assert.equal(view.summary.allTime.conversations, totalsBefore.allTime.conversations + 1);
      assert.equal(view.summary.allTime.questions, totalsBefore.allTime.questions + 1);
    });

    await run("bounded pagination omits empty and expired rooms and returns no private hashes", async () => {
      const now = Date.now();
      const ids = [];
      for (let index = 0; index < 28; index++) {
        ids.push((await seedRoom({ at: new Date(now - index * 1000).toISOString(), text: "가".repeat(250) })).id);
      }
      await seedRoom({ empty: true });
      await seedRoom({ expiresAt: new Date(now - 1000).toISOString() });
      const first = await admin("overview", { offset: 0 });
      const second = await admin("overview", { offset: 25 });
      assert.equal(first.retainedSessions, 28);
      assert.equal(first.sessions.length, 25);
      assert.equal(first.page.hasMore, true);
      assert.equal(second.sessions.length, 3);
      assert.equal(second.page.hasMore, false);
      assert.deepEqual([...first.sessions, ...second.sessions].map((s) => s.id), ids);
      assert.equal(first.sessions[0].firstQuestion.length, 160);
      const detail = await admin("read", { id: ids[0] });
      assert.equal(detail.messages[0].content.length, 250);
      for (const value of [first, second, detail]) {
        assert.doesNotMatch(JSON.stringify(value), /token_hash|tokenHash|ip_hash|ipHash|lease_hash|leaseHash|worker_id|workerId|privacy_version|response_hash/);
      }
      assert.deepEqual(Object.keys(detail.messages[0]).sort(), ["content", "createdAt", "id", "replyTo", "role", "state"].sort());
      const aggregateColumns = (await db.query("select column_name from information_schema.columns where table_schema = 'private' and table_name = 'assistant_chat_daily_totals' order by ordinal_position")).rows.map((row) => row.column_name);
      assert.deepEqual(aggregateColumns, ["day", "conversations", "questions", "replies"]);
      assert.deepEqual((await admin("overview", { offset: 10000 })).sessions, []);
    });

    await run("admin RPC rejects arbitrary filters, malformed types and unsupported actions", async () => {
      for (const payload of [null, [], 1, { offset: -1 }, { offset: 10001 }, { offset: "0" }, { offset: 0.5 }, { offset: null }, { offset: true }, { limit: 500 }, { sql: "select secret" }]) {
        assert.deepEqual(await admin("overview", payload), { ok: false, code: "invalid_request" });
      }
      for (const payload of [{}, { id: "not-an-id" }, { id: randomUUID(), tokenHash: "unused" }, { id: 1 }, { id: null }]) {
        assert.deepEqual(await admin("read", payload), { ok: false, code: "invalid_request" });
      }
      assert.deepEqual(await admin("read", { id: randomUUID() }), { ok: false, code: "not_found" });
      assert.deepEqual(await admin("delete", {}), { ok: false, code: "invalid_request" });
    });

    await run("actual PostgreSQL results cross the HTTP projection without schema mismatch", async () => {
      await ready();
      const room = await createRoom();
      assert.equal((await send(room, "실제 저장된 상담 질문")).result.ok, true);
      await completeNext("실제 저장된 상담 답변");
      const handlers = createAssistantChatAdminHandlers({
        authorize: async () => null,
        store: admin,
        env: { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid", SUPABASE_SECRET_KEY: "fixture-only-not-a-key", ASSISTANT_CHAT_ENABLED: "false" },
      });
      const overview = await handlers.overview(new Request("https://shop.invalid/api/admin/assistant-chat"));
      assert.equal(overview.status, 200);
      const summary = await overview.json();
      assert.equal(summary.success, true);
      assert.equal(summary.featureEnabled, false);
      assert.deepEqual(summary.summary.allTime, { conversations: 1, questions: 1, replies: 1 });
      const transcript = await handlers.read(new Request("https://shop.invalid/api/admin/assistant-chat/" + room.id), room.id);
      assert.equal(transcript.status, 200);
      const detail = await transcript.json();
      assert.deepEqual(detail.messages.map((m) => m.content), ["실제 저장된 상담 질문", "실제 저장된 상담 답변"]);
      assert.match(transcript.headers.get("cache-control"), /no-store/);
      assert.equal(transcript.headers.get("x-robots-tag"), "noindex, nofollow");
    });
  } finally {
    try { if (db) await db.close(); }
    finally { globalThis.fetch = originalFetch; }
  }
});
