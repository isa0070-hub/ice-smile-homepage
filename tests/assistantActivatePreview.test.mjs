import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPreparationPlan, createPublicWorkspace } from "../integrations/openclaw-ai-desk/setup/prepare-mac.mjs";
import helper from "../scripts/assistant-activate-preview.cjs";

const { activatePreview, checkPreviewStatus, runCli, PATCH, STATUS_URL, ENDPOINT, RUNTIME_HASHES } = helper;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../integrations/openclaw-ai-desk");
const worker = "4a".repeat(32), bypass = "fixture_preview_key#".padEnd(32, "a");
const result = (data) => ({ status: 0, stdout: JSON.stringify(data), stderr: "" });
function merge(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete target[key];
    else if (value && typeof value === "object" && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== "object") target[key] = {};
      merge(target[key], value);
    } else target[key] = value;
  }
  return target;
}
function response(data = { ok: true, available: false, reason: "worker_offline" }, options = {}) {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  const value = new Response(body, { status: options.status ?? 200, headers: { "content-type": options.type ?? "application/json" } });
  Object.defineProperty(value, "url", { value: options.url ?? STATUS_URL });
  Object.defineProperty(value, "redirected", { value: options.redirected ?? false });
  return value;
}
async function fixture(t, opts = {}) {
  const home = await realpath(await mkdtemp(join(tmpdir(), "ismile-activate-preview-")));
  t.after(() => rm(home, { recursive: true, force: true }));
  const base = join(home, ".ismile-ai-desk"), profile = join(home, ".openclaw-ismile-ai-desk");
  const runtime = join(base, "runtime"), installed = join(profile, "extensions", "ismile-ai-desk");
  await mkdir(join(runtime, "bin"), { recursive: true, mode: 0o700 });
  await mkdir(join(installed, "src"), { recursive: true, mode: 0o700 });
  await mkdir(join(base, "operator-workspace"), { mode: 0o700 });
  await createPublicWorkspace(join(base, "customer-desk-public"));
  for (const name of Object.keys(RUNTIME_HASHES)) await copyFile(join(root, name), join(installed, name));
  const binary = join(runtime, "bin", "openclaw");
  await writeFile(binary, "#!/usr/bin/env node\n", { mode: 0o700 });
  const configPath = join(profile, "openclaw.json"), envPath = join(profile, ".env");
  const initial = {
    agents: { defaults: { model: "openai/gpt-6-astra", workspace: join(home, "old-default") },
      entries: { "customer-desk": { workspace: join(base, "old-customer-workspace") }, main: { workspace: join(profile, "workspace") } } },
    auth: { profiles: { fixture: { provider: "openai", mode: "oauth", token: "AUTH_SENTINEL_DO_NOT_PRINT" } } },
    gateway: { auth: { token: "GATEWAY_SENTINEL_DO_NOT_PRINT" } },
    meta: { lastTouchedVersion: "2026.12.12", lastTouchedAt: "previous", unrelated: "KEEP_META" },
    anotherSetting: { preserve: true },
  };
  merge(initial, buildPreparationPlan({ homeDir: home, config: initial }).patch);
  if (opts.enabled) merge(initial, structuredClone(PATCH));
  await writeFile(configPath, JSON.stringify(initial), { mode: 0o600 });
  const envText = "OTHER=preserve\nASSISTANT_CHAT_WORKER_TOKEN=" + worker
    + '\nASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS="' + bypass + '"\n';
  await writeFile(envPath, envText, { mode: 0o600 });
  const authPath = join(profile, "auth-profiles.json");
  await writeFile(authPath, "FAKE_AUTH_FILE_MUST_REMAIN_UNTOUCHED\n", { mode: 0o600 });
  const calls = [], fetchCalls = [], logs = [];
  const run = (command, args, options) => {
    calls.push({ command, args: [...args], options });
    assert.equal(command, binary);
    assert.deepEqual(args.slice(0, 2), ["--profile", "ismile-ai-desk"]);
    assert.equal(options.cwd, profile);
    assert.equal(options.env.HOME, home);
    assert.equal(options.env.PATH, join(runtime, "tools", "node", "bin") + ":" + join(runtime, "bin") + ":/usr/bin:/bin:/usr/sbin:/sbin");
    const cmd = args.slice(2);
    if (cmd[0] === "--version") return { status: 0, stdout: opts.version ?? "OpenClaw 2026.12.12 (7ee53db)\n" };
    if (cmd.join(" ") === "config file --json") return result({ path: opts.location ?? configPath });
    if (cmd.join(" ") === "config validate --json") return result({ valid: opts.valid ?? true, path: opts.validationPath ?? configPath });
    if (cmd.join(" ") === "gateway status --no-probe --json") return result(opts.gateway ?? { service: { loaded: false, runtime: { status: "stopped" } }, port: { status: "free", listeners: [] } });
    if (cmd[0] === "config" && cmd[1] === "patch") {
      const path = cmd[cmd.indexOf("--file") + 1];
      assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), PATCH);
      assert.equal(readFileSync(path, "utf8").includes(worker), false);
      assert.equal(readFileSync(path, "utf8").includes(bypass), false);
      if (cmd.includes("--dry-run")) return result(opts.dry ?? { ok: true, configPath, checks: { schema: true, resolvability: true, resolvabilityComplete: true }, skippedExecRefs: 0 });
      assert.equal(cmd.includes("--json"), false);
      const changed = merge(JSON.parse(readFileSync(configPath, "utf8")), JSON.parse(readFileSync(path, "utf8")));
      changed.meta.lastTouchedVersion = "2026.12.12";
      changed.meta.lastTouchedAt = "native-updated";
      opts.afterPatch?.(changed);
      writeFileSync(configPath, JSON.stringify(changed));
      if (opts.uncertainApply) return { status: 1, stdout: worker, stderr: bypass };
      return { status: 0, stdout: "Native patch saved.\n", stderr: "" };
    }
    throw new Error("Unexpected command must not run");
  };
  const fetchImpl = async (url, options) => {
    fetchCalls.push({ url, options });
    assert.equal(url, STATUS_URL);
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.equal(options.headers["x-vercel-protection-bypass"], bypass);
    assert.equal(options.headers.authorization, undefined);
    assert.equal(JSON.stringify(options).includes(worker), false);
    return opts.response ? opts.response() : response();
  };
  const options = { apply: true, platform: "darwin", uid: process.getuid(), homeDir: home, env: { HOME: home, PATH: "/untrusted/ignored" }, run, fetchImpl };
  return { home, base, profile, installed, binary, configPath, envPath, authPath, envText, initial, calls, fetchCalls, logs, options,
    cli: (overrides = {}) => runCli({ args: ["--apply"], options: { ...options, ...overrides }, write: (text) => logs.push(text) }) };
}
const writes = (f) => f.calls.filter(({ args }) => args.includes("patch") && !args.includes("--dry-run"));

test("only the three approved values change; auth, env, restricted agent, workspace and runtime are preserved", async (t) => {
  const f = await fixture(t);
  const paths = [f.envPath, f.authPath, join(f.base, "customer-desk-public", "AGENTS.md"), ...Object.keys(RUNTIME_HASHES).map((name) => join(f.installed, name))];
  const before = await Promise.all(paths.map((path) => readFile(path)));
  assert.equal(await f.cli(), 0);
  const saved = JSON.parse(await readFile(f.configPath, "utf8"));
  const expected = merge(structuredClone(f.initial), structuredClone(PATCH));
  expected.meta.lastTouchedAt = "native-updated";
  assert.deepEqual(saved, expected);
  assert.deepEqual(await Promise.all(paths.map((path) => readFile(path))), before);
  assert.equal((await lstat(f.envPath)).mode & 0o777, 0o600);
  assert.equal(f.fetchCalls.length, 1);
  assert.equal(writes(f).length, 1);
  assert.equal(f.calls.some(({ args }) => args.includes("start") || args.includes("run") || args.includes("agent") || args.includes("login") || args.includes("install")), false);
  assert.deepEqual((await readdir(f.profile)).sort(), [".env", "auth-profiles.json", "extensions", "openclaw.json"]);
  assert.match(f.logs.join(""), /ACTIVATION_READY: saved; preview_status=worker_offline; gateway.mode=local; plugin=enabled; channel=enabled; gateway_started=false/);
  for (const value of [worker, bypass, "AUTH_SENTINEL", "GATEWAY_SENTINEL"]) assert.equal(f.logs.join("").includes(value), false);
});

test("already enabled valid settings are verified and reused without another native write", async (t) => {
  const f = await fixture(t, { enabled: true });
  const before = await readFile(f.configPath);
  assert.equal(await f.cli(), 0);
  assert.deepEqual(await readFile(f.configPath), before);
  assert.equal(writes(f).length, 0);
  assert.match(f.logs.join(""), /ACTIVATION_READY: reused/);
});

test("site configuration, redirects, HTTP errors, malformed or oversized status cannot activate", async (t) => {
  for (const make of [
    () => response({ ok: true, available: false, reason: "not_configured" }),
    () => response({ ok: true, available: false, reason: "backend_unavailable" }),
    () => response({ ok: true, available: true, reason: "ready" }),
    () => response({}, { status: 403 }),
    () => response({}, { redirected: true }),
    () => response({}, { url: "https://example.invalid/status" }),
    () => response("PRIVATE_RESPONSE", { type: "text/html" }),
    () => response("PRIVATE_RESPONSE"),
    () => response("x".repeat(16385)),
  ]) {
    const f = await fixture(t, { response: make });
    assert.equal(await f.cli(), 1);
    assert.equal(f.calls.length, 0);
    assert.deepEqual(JSON.parse(await readFile(f.configPath, "utf8")), f.initial);
    assert.doesNotMatch(f.logs.join(""), /READY|PRIVATE_RESPONSE/);
  }
  await assert.rejects(checkPreviewStatus(bypass, async () => { throw new Error(bypass); }), /preview_status_unconfirmed/);
});

test("native location, version, stopped state and complete dry-run results are required", async (t) => {
  for (const opts of [
    { version: "OpenClaw 2027.1.1" }, { location: "/wrong/openclaw.json" }, { valid: false },
    { validationPath: "/wrong/openclaw.json" },
    { gateway: { service: { loaded: true, runtime: { status: "running" } }, port: { status: "busy", listeners: [{}] } } },
    { dry: { ok: true, configPath: "/wrong/openclaw.json", checks: { schema: true, resolvabilityComplete: true }, skippedExecRefs: 0 } },
    { dry: { ok: true, checks: { schema: true, resolvabilityComplete: false }, skippedExecRefs: 1 } },
  ]) {
    const f = await fixture(t, opts);
    assert.equal(await f.cli(), 1);
    assert.equal(writes(f).length, 0);
    assert.deepEqual(JSON.parse(await readFile(f.configPath, "utf8")), f.initial);
  }
  for (const defect of ["missing_skip_count", "failed_resolvability"]) {
    const f = await fixture(t);
    const native = f.options.run;
    const dry = { ok: true, configPath: f.configPath, checks: { schema: true, resolvability: true, resolvabilityComplete: true }, skippedExecRefs: 0 };
    if (defect === "missing_skip_count") delete dry.skippedExecRefs;
    else dry.checks.resolvability = false;
    assert.equal(await f.cli({ run: (binary, args, options) => args.includes("--dry-run")
      ? result(dry) : native(binary, args, options) }), 1);
    assert.equal(writes(f).length, 0);
  }
});

test("uncertain or unexpected native writes stop without replay or broad rollback", async (t) => {
  for (const opts of [
    { uncertainApply: true },
    { afterPatch: (config) => { config.auth.profiles.fixture.token = "UNEXPECTED_AUTH_CHANGE"; } },
    { afterPatch: (config) => { config.meta.unrelated = "UNEXPECTED_META_CHANGE"; } },
    { afterPatch: (config) => { config.agents.entries["customer-desk"].tools.deny = []; } },
  ]) {
    const f = await fixture(t, opts);
    assert.equal(await f.cli(), 1);
    assert.equal(writes(f).length, 1);
    assert.equal(JSON.parse(await readFile(f.configPath, "utf8")).channels["ismile-ai-desk"].enabled, true);
    assert.equal(await readFile(f.envPath, "utf8"), f.envText);
    assert.doesNotMatch(f.logs.join(""), /READY|UNEXPECTED_|4a4a4a|fixture_preview_key/);
  }
});

test("public-agent restrictions, exact endpoint and reviewed files refuse before network or CLI", async (t) => {
  for (const change of [
    (config) => { config.agents.entries["customer-desk"].tools.deny = []; },
    (config) => { config.agents.entries["customer-desk"].subagents.allowAgents = ["main"]; },
    (config) => { config.agents.entries["customer-desk"].contextInjection = "always"; },
    (config) => { config.channels["ismile-ai-desk"].endpoint = ENDPOINT + "?other=1"; },
    (config) => { config.channels["ismile-ai-desk"].workerId = "another-worker"; },
    (config) => { config.plugins.entries["ismile-ai-desk"].enabled = true; },
    (config) => { config.gateway.mode = "remote"; },
    (config) => { config.auth.$include = "secret.json"; },
  ]) {
    const f = await fixture(t); change(f.initial);
    await writeFile(f.configPath, JSON.stringify(f.initial));
    assert.equal(await f.cli(), 1);
    assert.equal(f.fetchCalls.length, 0); assert.equal(f.calls.length, 0);
  }
  for (const name of ["runtime", "public"]) {
    const f = await fixture(t);
    await writeFile(name === "runtime" ? join(f.installed, "src", "transport.mjs") : join(f.base, "customer-desk-public", "USER.md"), "CHANGED_PRIVATE_CONTENT");
    assert.equal(await f.cli(), 1);
    assert.equal(f.fetchCalls.length, 0); assert.equal(f.calls.length, 0);
  }
});

test("private secrets, parser ambiguity and conflicting process/dotenv overrides are enforced", async (t) => {
  for (const text of [
    "ASSISTANT_CHAT_WORKER_TOKEN=short\nASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS=" + bypass + "\n",
    "ASSISTANT_CHAT_WORKER_TOKEN=" + worker + "\nASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS=" + "a".repeat(64) + "\n",
    'OTHER="first\\"\nASSISTANT_CHAT_WORKER_TOKEN=' + worker + '\nlast"\n',
  ]) {
    const f = await fixture(t); await writeFile(f.envPath, text);
    assert.equal(await f.cli(), 1); assert.equal(f.fetchCalls.length, 0); assert.equal(f.calls.length, 0);
    assert.equal(await readFile(f.envPath, "utf8"), text);
  }
  for (const extra of [{ HOME: "/wrong/home" }, { OPENCLAW_STATE_DIR: "/other" }, { OPENCLAW_PROFILE: "other" }, { NODE_OPTIONS: "--require=/untrusted" }, { ASSISTANT_CHAT_WORKER_TOKEN: "ab".repeat(32) }]) {
    const f = await fixture(t);
    assert.equal(await f.cli({ env: { ...f.options.env, ...extra } }), 1);
    assert.equal(f.fetchCalls.length, 0); assert.equal(f.calls.length, 0);
  }
  const f = await fixture(t);
  await writeFile(f.envPath, f.envText + "OPENCLAW_CONFIG_PATH=/other/config.json\n");
  assert.equal(await f.cli(), 1); assert.equal(f.fetchCalls.length, 0);
  await writeFile(f.envPath, f.envText); await chmod(f.envPath, 0o644);
  assert.equal(await f.cli(), 1); assert.equal(f.fetchCalls.length, 0);
});

test("host, ownership, symlinks, locks and concurrent edits cannot be overwritten", async (t) => {
  const f = await fixture(t);
  await assert.rejects(activatePreview({ ...f.options, apply: false }), /apply_required/);
  await assert.rejects(activatePreview({ ...f.options, platform: "linux" }), /run_on_the_shop_mac/);
  await assert.rejects(activatePreview({ ...f.options, uid: process.getuid() + 1 }), /unsafe_profile_directory/);
  for (const name of ["env", "config", "runtime"]) {
    const f = await fixture(t);
    const path = name === "env" ? f.envPath : name === "config" ? f.configPath : join(f.installed, "index.mjs");
    await rename(path, path + ".original"); await symlink(path + ".original", path);
    assert.equal(await f.cli(), 1); assert.equal(f.fetchCalls.length, 0);
  }
  const locked = await fixture(t);
  const lock = join(locked.profile, ".env.ismile-worker-key.lock");
  await writeFile(lock, "existing helper", { mode: 0o600 });
  assert.equal(await locked.cli(), 1); assert.equal(await readFile(lock, "utf8"), "existing helper");
  assert.equal(locked.fetchCalls.length, 0);
  for (const target of ["config", "env"]) {
    const f = await fixture(t);
    const path = target === "config" ? f.configPath : f.envPath;
    const changed = target === "config" ? JSON.stringify({ ...f.initial, concurrent: true }) : f.envText + "CONCURRENT=preserve\n";
    assert.equal(await f.cli({ beforeApply: () => writeFile(path, changed) }), 1);
    assert.equal(writes(f).length, 0); assert.equal(await readFile(path, "utf8"), changed);
  }
});
