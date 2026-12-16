import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { chmod, link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import helper from "../scripts/assistant-prepare-preview-access.cjs";

const { preparePreviewAccess, confirmClipboardReady, readClipboard, runCli, PreviewAccessSetupError,
  WORKER_KEY, BYPASS_KEY, PREVIEW_ENDPOINT } = helper;
const worker = "4a".repeat(32);
const secret = "fixture_preview_access#=literal".padEnd(32, "x");

async function fixture(t) {
  const home = await realpath(await mkdtemp(join(tmpdir(), "ismile-preview-access-")));
  t.after(() => rm(home, { recursive: true, force: true }));
  const profile = join(home, ".openclaw-ismile-ai-desk");
  const installed = join(profile, "extensions", "ismile-ai-desk");
  await mkdir(installed, { recursive: true, mode: 0o700 });
  const configPath = join(profile, "openclaw.json");
  const packagePath = join(installed, "package.json");
  const envPath = join(profile, ".env");
  const config = {
    agents: { entries: { "customer-desk": { model: "openai/gpt-6-astra" } } },
    plugins: { entries: { "ismile-ai-desk": { enabled: false } } },
    channels: { "ismile-ai-desk": { enabled: false, agentId: "customer-desk", workerId: "shop-imac-01", endpoint: PREVIEW_ENDPOINT } },
    gateway: { mode: "local", auth: { mode: "token", token: "FAKE_GATEWAY_SECRET" } },
    auth: { sentinel: "FAKE_AUTH_PRESERVE" },
  };
  await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });
  await writeFile(packagePath, JSON.stringify({ name: "@ismileagain/openclaw-ai-desk", version: "0.1.2" }), { mode: 0o600 });
  await writeFile(join(installed, "index.mjs"), "// existing runtime\n", { mode: 0o600 });
  await writeFile(join(home, ".env"), "OTHER_PROFILE=untouched\n", { mode: 0o600 });
  const original = "# preserve existing settings\nOTHER='keep exactly'\n" + WORKER_KEY + "=" + worker + "\n";
  await writeFile(envPath, original, { mode: 0o600 });
  const events = [], logs = [];
  const options = { apply: true, platform: "darwin", homeDir: home, uid: process.getuid(), env: {},
    confirm: async () => { events.push("confirmed"); },
    clipboard: () => { events.push("clipboard"); return secret; },
  };
  return { home, profile, installed, configPath, packagePath, envPath, config, original, events, logs, options,
    cli: (overrides = {}) => runCli({ args: ["--apply"], options: { ...options, ...overrides }, write: (text) => logs.push(text) }) };
}

test("acknowledges before reading clipboard, appends only bypass and preserves worker/config/runtime", async (t) => {
  const f = await fixture(t);
  const paths = [f.configPath, f.packagePath, join(f.installed, "index.mjs"), join(f.home, ".env")];
  const before = await Promise.all(paths.map((path) => readFile(path)));
  assert.equal(await f.cli(), 0);
  assert.deepEqual(f.events, ["confirmed", "clipboard"]);
  assert.equal(await readFile(f.envPath, "utf8"), f.original + BYPASS_KEY + '="' + secret + '"\n');
  assert.equal((await lstat(f.envPath)).mode & 0o777, 0o600);
  assert.deepEqual(await Promise.all(paths.map((path) => readFile(path))), before);
  assert.deepEqual((await readdir(f.profile)).sort(), [".env", "extensions", "openclaw.json"]);
  assert.match(f.logs.join(""), /AI_DESK_PREVIEW_ACCESS_READY: saved; worker_key=present; plugin=disabled; channel=disabled; gateway.mode=local; gateway.auth.mode=token/);
  for (const value of [worker, secret, "FAKE_AUTH", "FAKE_GATEWAY"]) assert.equal(f.logs.join("").includes(value), false);
});

test("matching bypass is reused without rotation and different existing bypass is left unchanged", async (t) => {
  for (const saved of [secret, "old_preview_access_value".padEnd(32, "x")]) {
    const f = await fixture(t);
    const original = f.original + "export " + BYPASS_KEY + '="' + saved + '" # retained\n';
    await writeFile(f.envPath, original, { mode: 0o600 });
    assert.equal(await f.cli(), saved === secret ? 0 : 1);
    assert.equal(await readFile(f.envPath, "utf8"), original);
    assert.match(f.logs.join(""), saved === secret ? /READY: reused/ : /existing_preview_access_requires_review/);
    assert.equal(f.logs.join("").includes(saved), false);
  }
});

test("invalid clipboard, worker key, commands and ambiguous quoting cannot change env", async (t) => {
  const invalid = ["x y", "x\ny", "x\ry", "한글", "node;", "curl;", "https://vercel.com/key", "$(pbpaste)", "abc\\def", 'abc"def', "abc`def", "export KEY=secret"];
  for (const value of ["", worker, ...invalid.map((value) => value.padEnd(32, "x"))]) {
    const f = await fixture(t);
    assert.equal(await f.cli({ clipboard: () => value }), 1);
    assert.equal(await readFile(f.envPath, "utf8"), f.original);
    assert.doesNotMatch(f.logs.join(""), /READY|4a4a4a4a|vercel\.com\/key|pbpaste/);
  }
});

test("requires the observed Vercel UI length of exactly 32, including quoted literal hash", async (t) => {
  for (const value of ["a".repeat(31), "a".repeat(33), "a".repeat(64)]) {
    const f = await fixture(t);
    assert.equal(await f.cli({ clipboard: () => value }), 1);
    assert.match(f.logs.join(""), /invalid_preview_access/);
    assert.equal(await readFile(f.envPath, "utf8"), f.original);
  }
  for (const value of [secret, "a".repeat(32)]) {
    assert.equal(value.length, 32);
    const f = await fixture(t);
    assert.equal(await f.cli({ clipboard: () => value }), 0);
    assert.equal(await readFile(f.envPath, "utf8"), f.original + BYPASS_KEY + '="' + value + '"\n');
  }
});

test("cancelled confirmation never reads clipboard or writes anything", async (t) => {
  const f = await fixture(t);
  assert.equal(await f.cli({ confirm: () => { throw new PreviewAccessSetupError("confirmation_cancelled"); } }), 1);
  assert.deepEqual(f.events, []);
  assert.equal(await readFile(f.envPath, "utf8"), f.original);
  assert.match(f.logs.join(""), /confirmation_cancelled/);
});

test("clipboard failure is sanitized and does not persist a value", async (t) => {
  const f = await fixture(t);
  assert.equal(await f.cli({ clipboard: () => { throw new Error(secret + " PRIVATE_DIAGNOSTIC"); } }), 1);
  assert.match(f.logs.join(""), /clipboard_unavailable/);
  assert.doesNotMatch(f.logs.join(""), /PRIVATE_DIAGNOSTIC|fixture_preview_access/);
  assert.equal(await readFile(f.envPath, "utf8"), f.original);
});

test("duplicate, malformed, multiline-hidden or escaped assignments stop before clipboard", async (t) => {
  const envs = [
    WORKER_KEY + "=" + worker + "\n" + WORKER_KEY + "=" + worker + "\n",
    WORKER_KEY + "=invalid\n",
    'OTHER="first\n' + WORKER_KEY + "=" + worker + '\nlast"\n',
    'OTHER="first\\"\n' + WORKER_KEY + "=" + worker + '\nlast"\n',
    WORKER_KEY + "=" + worker + "\n" + BYPASS_KEY + "=\n",
    WORKER_KEY + "=" + worker + "\n" + BYPASS_KEY + "=one\n" + BYPASS_KEY + "=two\n",
  ];
  for (const original of envs) {
    const f = await fixture(t);
    await writeFile(f.envPath, original, { mode: 0o600 });
    assert.equal(await f.cli(), 1);
    assert.deepEqual(f.events, []);
    assert.equal(await readFile(f.envPath, "utf8"), original);
  }
});

test("append preserves CRLF and absent final newline and restricts mode to0600", async (t) => {
  const f = await fixture(t);
  const original = "OTHER=keep\r\n" + WORKER_KEY + "='" + worker + "'";
  await writeFile(f.envPath, original);
  await chmod(f.envPath, 0o644);
  assert.equal(await f.cli(), 0);
  assert.equal(await readFile(f.envPath, "utf8"), original + "\r\n" + BYPASS_KEY + '="' + secret + '"\r\n');
  assert.equal((await lstat(f.envPath)).mode & 0o777, 0o600);
});

test("apply/platform/ownership and exact disabled endpoint/package prerequisites are enforced", async (t) => {
  const f = await fixture(t);
  await assert.rejects(preparePreviewAccess({ ...f.options, apply: false }), /apply_required/);
  await assert.rejects(preparePreviewAccess({ ...f.options, platform: "linux" }), /run_on_the_shop_mac/);
  await assert.rejects(preparePreviewAccess({ ...f.options, uid: process.getuid() + 1 }), /unsafe_profile_directory/);
  assert.equal(await runCli({ args: [], options: f.options, write: (s) => f.logs.push(s) }), 1);
  for (const mutate of [
    (config) => { config.channels["ismile-ai-desk"].enabled = true; },
    (config) => { delete config.plugins.entries["ismile-ai-desk"].enabled; },
    (config) => { config.channels["ismile-ai-desk"].endpoint = "https://example.invalid/api/assistant-chat/worker"; },
    (config) => { config.channels["ismile-ai-desk"].workerId = "other-worker"; },
    (config) => { delete config.agents.entries["customer-desk"]; },
  ]) {
    const f = await fixture(t);
    mutate(f.config);
    await writeFile(f.configPath, JSON.stringify(f.config));
    assert.equal(await f.cli(), 1);
    assert.deepEqual(f.events, []);
    assert.equal(await readFile(f.envPath, "utf8"), f.original);
  }
  await writeFile(f.packagePath, JSON.stringify({ name: "@ismileagain/openclaw-ai-desk", version: "0.1.1" }));
  assert.equal(await f.cli(), 1);
  assert.deepEqual(f.events, []);
});

test("symlinks, hardlinks and another worker-key helper lock are preserved and refused", async (t) => {
  for (const kind of ["env", "config", "package", "profile"]) {
    const f = await fixture(t);
    const path = kind === "env" ? f.envPath : kind === "config" ? f.configPath : kind === "package" ? f.packagePath : f.profile;
    const target = path + ".original";
    await rename(path, target);
    await symlink(target, path);
    const before = kind === "profile" ? await readFile(join(target, "openclaw.json")) : await readFile(target);
    assert.equal(await f.cli(), 1);
    assert.deepEqual(kind === "profile" ? await readFile(join(target, "openclaw.json")) : await readFile(target), before);
    assert.deepEqual(f.events, []);
  }
  const hard = await fixture(t);
  await link(hard.envPath, join(hard.home, "linked-env"));
  assert.equal(await hard.cli(), 1);
  assert.equal(await readFile(hard.envPath, "utf8"), hard.original);
  const locked = await fixture(t);
  const lockPath = join(locked.profile, ".env.ismile-worker-key.lock");
  await writeFile(lockPath, "existing helper", { mode: 0o600 });
  assert.equal(await locked.cli(), 1);
  assert.match(locked.logs.join(""), /setup_locked/);
  assert.equal(await readFile(lockPath, "utf8"), "existing helper");
});

test("concurrent env/config edits are retained and no bypass is appended", async (t) => {
  for (const duringConfirmation of [true, false]) {
    const f = await fixture(t);
    const changed = f.original + "CONCURRENT=preserve\n";
    const change = async () => { await writeFile(f.envPath, changed); };
    assert.equal(await f.cli(duringConfirmation ? { confirm: change } : { beforePersist: change }), 1);
    assert.equal(await readFile(f.envPath, "utf8"), changed);
    assert.match(f.logs.join(""), /env_changed/);
  }
  const f = await fixture(t);
  assert.equal(await f.cli({ beforePersist: async () => {
    f.config.channels["ismile-ai-desk"].enabled = true;
    await writeFile(f.configPath, JSON.stringify(f.config));
  } }), 1);
  assert.equal(await readFile(f.envPath, "utf8"), f.original);
  assert.match(f.logs.join(""), /profile_changed/);
});

test("shell overrides cannot silently select a different worker or bypass", async (t) => {
  for (const env of [{ [WORKER_KEY]: "ab".repeat(32) }, { [BYPASS_KEY]: "different_preview_key" }]) {
    const f = await fixture(t);
    assert.equal(await f.cli({ env }), 1);
    assert.equal(await readFile(f.envPath, "utf8"), f.original);
    assert.doesNotMatch(f.logs.join(""), /different_preview_key|abababab/);
  }
});

test("gateway receipt allowlists values rather than echoing config fields", async (t) => {
  const f = await fixture(t);
  f.config.gateway.mode = { secret: "DO_NOT_PRINT" };
  delete f.config.gateway.auth.mode;
  await writeFile(f.configPath, JSON.stringify(f.config));
  assert.equal(await f.cli(), 0);
  assert.match(f.logs.join(""), /gateway.mode=requires_review; gateway.auth.mode=not_set/);
  assert.doesNotMatch(f.logs.join(""), /DO_NOT_PRINT/);
});

test("pbpaste has no secret argv, uses no shell and suppresses native stderr", () => {
  assert.equal(readClipboard((command, args, options) => {
    assert.equal(command, "/usr/bin/pbpaste");
    assert.deepEqual(args, []);
    assert.equal(options.shell, false);
    assert.deepEqual(options.stdio, ["ignore", "pipe", "ignore"]);
    assert.equal(options.maxBuffer, 8192);
    return { status: 0, stdout: secret };
  }), secret);
  assert.throws(() => readClipboard(() => ({ status: 1, stderr: "PRIVATE_ERROR" })), /clipboard_unavailable/);
});

function fakeTty() {
  const input = new EventEmitter();
  input.isTTY = true; input.isRaw = false;
  const modes = [], writes = [], signals = new EventEmitter();
  input.setRawMode = (mode) => { input.isRaw = mode; modes.push(mode); };
  input.resume = () => {};
  input.pause = () => {};
  input.destroy = () => { input.destroyed = true; };
  return { input, modes, writes, signals, openTty: () => ({ input, write: (text) => writes.push(text) }) };
}

test("controlling TTY confirmation accepts Enter and restores mode/listeners", async () => {
  for (const enter of ["\r", "\n", "\r\n"]) {
    const tty = fakeTty();
    const pending = confirmClipboardReady(tty);
    assert.deepEqual(tty.modes, [true]);
    tty.input.emit("data", Buffer.from(enter));
    await pending;
    assert.deepEqual(tty.modes, [true, false]);
    assert.equal(tty.input.destroyed, true);
    assert.equal(tty.signals.listenerCount("SIGINT"), 0);
    assert.equal(tty.signals.listenerCount("SIGTERM"), 0);
  }
});

test("typed/pasted non-Enter, Ctrl-C, termination and read errors cancel without echo", async () => {
  for (const action of [
    (tty) => tty.input.emit("data", Buffer.from("MISTAKEN_SECRET_PASTE")),
    (tty) => tty.input.emit("data", Buffer.from([3])),
    (tty) => tty.signals.emit("SIGTERM"),
    (tty) => tty.input.emit("error", new Error("PRIVATE_TTY_ERROR")),
  ]) {
    const tty = fakeTty();
    const pending = confirmClipboardReady(tty);
    action(tty);
    await assert.rejects(pending, /confirmation_cancelled|terminal_unavailable/);
    assert.deepEqual(tty.modes, [true, false]);
    assert.equal(tty.input.destroyed, true);
    assert.doesNotMatch(tty.writes.join(""), /MISTAKEN_SECRET_PASTE|PRIVATE_TTY_ERROR/);
    assert.equal(tty.input.listenerCount("data"), 0);
    assert.equal(tty.signals.listenerCount("SIGINT"), 0);
  }
});

test("missing controlling TTY fails closed", async () => {
  await assert.rejects(confirmClipboardReady({ openTty: () => { throw new Error("PRIVATE_OS_ERROR"); }, signals: new EventEmitter() }), /terminal_unavailable/);
});
