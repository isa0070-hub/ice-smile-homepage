import test from "node:test";
import assert from "node:assert/strict";
import { chmod, link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import helper from "../scripts/assistant-prepare-worker-key.cjs";

const { prepareWorkerKey, runCli, copyToClipboard, KEY } = helper;
const sample = "4a".repeat(32);

async function fixture(t) {
  const home = await realpath(await mkdtemp(join(tmpdir(), "ismile-worker-key-")));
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
    channels: { "ismile-ai-desk": { enabled: false } },
    gateway: { mode: "local", auth: { mode: "token", token: "FAKE_GATEWAY_SECRET_NEVER_PRINT" } },
    auth: { sentinel: "FAKE_AUTH_PRESERVE" },
  };
  await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });
  await writeFile(packagePath, JSON.stringify({ name: "@ismileagain/openclaw-ai-desk", version: "0.1.2" }), { mode: 0o600 });
  await writeFile(join(installed, "index.mjs"), "// Existing reviewed runtime: do not touch.\n", { mode: 0o600 });
  await writeFile(join(home, ".env"), "OTHER_PROFILE_SECRET=preserve\n", { mode: 0o600 });
  const copied = [];
  const logs = [];
  let generated = 0;
  const options = {
    apply: true, platform: "darwin", homeDir: home, uid: process.getuid(), env: {},
    random: (size) => { assert.equal(size, 32); generated++; return Buffer.alloc(32, 0x4a); },
    clipboard: async (value) => { copied.push(value); return true; },
  };
  return { home, profile, installed, configPath, packagePath, envPath, config, copied, logs, options,
    generated: () => generated,
    cli: (overrides = {}) => runCli({ args: ["--apply"], write: (text) => logs.push(text), options: { ...options, ...overrides } }),
  };
}

test("creates a private key, copies only its value, and leaves config/runtime/other env unchanged", async (t) => {
  const f = await fixture(t);
  const paths = [f.configPath, f.packagePath, join(f.installed, "index.mjs"), join(f.home, ".env")];
  const before = await Promise.all(paths.map((path) => readFile(path)));
  assert.equal(await f.cli(), 0);
  assert.equal(await readFile(f.envPath, "utf8"), KEY + "=" + sample + "\n");
  assert.equal((await lstat(f.envPath)).mode & 0o777, 0o600);
  assert.deepEqual(f.copied, [sample]);
  assert.equal(f.generated(), 1);
  assert.match(f.logs.join(""), /AI_DESK_WORKER_KEY_READY.*gateway.mode=local.*gateway.auth.mode=token/);
  assert.doesNotMatch(f.logs.join(""), new RegExp(sample + "|FAKE_GATEWAY|FAKE_AUTH"));
  assert.deepEqual(await Promise.all(paths.map((path) => readFile(path))), before);
  assert.deepEqual((await readdir(f.profile)).sort(), [".env", "extensions", "openclaw.json"]);
});

test("appends without changing existing lines, preserving CRLF and fixing file mode", async (t) => {
  const f = await fixture(t);
  const original = "# keep this comment\r\nOTHER='keep # literal'\r\nLAST=value";
  await writeFile(f.envPath, original, { mode: 0o644 });
  await prepareWorkerKey(f.options);
  assert.equal(await readFile(f.envPath, "utf8"), original + "\r\n" + KEY + "=" + sample + "\r\n");
  assert.equal((await lstat(f.envPath)).mode & 0o777, 0o600);
});

test("reuses valid unquoted, quoted and export assignments without generating or rewriting", async (t) => {
  for (const line of [KEY + "=" + sample, KEY + "='" + sample + "'", "export " + KEY + '="' + sample + '" # retained', "  " + KEY + " = " + sample]) {
    const f = await fixture(t);
    const original = "# " + KEY + "=comment-only\nUNRELATED=keep\n" + line + "\n";
    await writeFile(f.envPath, original, { mode: 0o644 });
    const result = await prepareWorkerKey({ ...f.options, random: () => { throw new Error("must not rotate"); } });
    assert.equal(result.reused, true);
    assert.equal(await readFile(f.envPath, "utf8"), original);
    assert.deepEqual(f.copied, [sample]);
    assert.equal((await lstat(f.envPath)).mode & 0o777, 0o600);
  }
});

test("invalid or duplicate assignments stop without editing or copying", async (t) => {
  const invalid = [KEY + "=", KEY + "=INVALID_SECRET_DO_NOT_PRINT", KEY + "=" + sample.toUpperCase(),
    KEY + "='" + sample, KEY + ": " + sample, "export " + KEY + " " + sample, "\u00a0" + KEY + "=" + sample,
    KEY + "=" + sample + "\nexport " + KEY + "=" + sample];
  for (const original of invalid) {
    const f = await fixture(t);
    await writeFile(f.envPath, original, { mode: 0o600 });
    assert.equal(await f.cli(), 1);
    assert.equal(await readFile(f.envPath, "utf8"), original);
    assert.equal(f.copied.length, 0);
    assert.equal(f.generated(), 0);
    assert.doesNotMatch(f.logs.join(""), /INVALID_SECRET_DO_NOT_PRINT|4a4a4a4a/);
    assert.equal((await readdir(f.profile)).some((name) => /\.lock$|\.tmp$/.test(name)), false);
  }
});

test("conflicting or shell-only key stops, while the identical shell key is reused", async (t) => {
  for (const saved of [false, true]) {
    const f = await fixture(t);
    if (saved) await writeFile(f.envPath, KEY + "=" + sample + "\n", { mode: 0o600 });
    assert.equal(await f.cli({ env: { [KEY]: "ab".repeat(32) } }), 1);
    assert.match(f.logs.join(""), /shell_worker_key_conflict/);
    assert.equal(f.copied.length, 0);
    assert.equal(f.generated(), 0);
    if (!saved) await assert.rejects(lstat(f.envPath), { code: "ENOENT" });
  }
  const f = await fixture(t);
  await writeFile(f.envPath, KEY + "=" + sample + "\n", { mode: 0o600 });
  assert.equal(await f.cli({ env: { [KEY]: sample } }), 0);
  assert.equal(f.generated(), 0);
});

test("a key-shaped line inside another multiline value is not accepted as a worker key", async (t) => {
  const f = await fixture(t);
  const original = 'OTHER="PRIVATE_MULTILINE_VALUE\n' + KEY + "=" + sample + '\nstill another value"\n';
  await writeFile(f.envPath, original, { mode: 0o600 });
  assert.equal(await f.cli(), 1);
  assert.match(f.logs.join(""), /ambiguous_env_assignment/);
  assert.doesNotMatch(f.logs.join(""), /READY|PRIVATE_MULTILINE_VALUE|4a4a4a4a/);
  assert.equal(await readFile(f.envPath, "utf8"), original);
  assert.equal(f.generated(), 0);
  assert.equal(f.copied.length, 0);
});

test("a separate valid key after another multiline value is reused without changing that value", async (t) => {
  const f = await fixture(t);
  const original = 'OTHER="PRIVATE_MULTILINE_VALUE\nsecond line"\n' + KEY + "=" + sample + "\n";
  await writeFile(f.envPath, original, { mode: 0o600 });
  assert.equal(await f.cli(), 0);
  assert.equal(await readFile(f.envPath, "utf8"), original);
  assert.equal(f.generated(), 0);
  assert.deepEqual(f.copied, [sample]);
  assert.doesNotMatch(f.logs.join(""), /PRIVATE_MULTILINE_VALUE|4a4a4a4a/);
});

test("escaped quote and backtick dotenv ambiguity stops before generation, writes or copying", async (t) => {
  const fixtures = [
    'OTHER="first\\"\n' + KEY + "=" + sample + '\nlast"\n',
    "OTHER='first\\'\n" + KEY + "=" + sample + "\nlast'\n",
    "OTHER=`PRIVATE_BACKTICK_VALUE\n" + KEY + "=" + sample + "\nlast`\n",
    'OTHER="first\\"\n# looks like a comment but is inside a quoted value\nlast"\n',
  ];
  for (const original of fixtures) {
    const f = await fixture(t);
    await writeFile(f.envPath, original, { mode: 0o644 });
    assert.equal(await f.cli(), 1);
    assert.match(f.logs.join(""), /AI_DESK_WORKER_KEY_STOPPED: ambiguous_env_quoting/);
    assert.doesNotMatch(f.logs.join(""), /READY|PRIVATE_BACKTICK_VALUE|4a4a4a4a/);
    assert.equal(await readFile(f.envPath, "utf8"), original);
    assert.equal((await lstat(f.envPath)).mode & 0o777, 0o644);
    assert.equal(f.generated(), 0);
    assert.equal(f.copied.length, 0);
  }
});

test("requires explicit apply and the Mac platform before writing anything", async (t) => {
  const f = await fixture(t);
  assert.equal(await runCli({ args: [], options: f.options, write: (s) => f.logs.push(s) }), 1);
  await assert.rejects(prepareWorkerKey({ ...f.options, apply: false }), /apply_required/);
  await assert.rejects(prepareWorkerKey({ ...f.options, platform: "linux" }), /run_on_the_shop_mac/);
  await assert.rejects(prepareWorkerKey({ ...f.options, uid: process.getuid() + 1 }), /unsafe_profile_directory/);
  await assert.rejects(lstat(f.envPath), { code: "ENOENT" });
  assert.equal(f.copied.length, 0);
});

test("active or implicit activation, missing agent and wrong installed version refuse", async (t) => {
  const changes = [
    (f) => { f.config.plugins.entries["ismile-ai-desk"].enabled = true; },
    (f) => { delete f.config.plugins.entries["ismile-ai-desk"].enabled; },
    (f) => { f.config.channels["ismile-ai-desk"].enabled = true; },
    (f) => { delete f.config.agents.entries["customer-desk"]; },
  ];
  for (const change of changes) {
    const f = await fixture(t);
    change(f);
    await writeFile(f.configPath, JSON.stringify(f.config));
    assert.equal(await f.cli(), 1);
    await assert.rejects(lstat(f.envPath), { code: "ENOENT" });
    assert.equal(f.copied.length, 0);
  }
  const f = await fixture(t);
  await writeFile(f.packagePath, JSON.stringify({ name: "@ismileagain/openclaw-ai-desk", version: "0.1.1" }));
  assert.equal(await f.cli(), 1);
  assert.match(f.logs.join(""), /installed_package_requires_review/);
});

test("symlinked env, config, package and profile paths are refused without touching targets", async (t) => {
  for (const kind of ["env", "config", "package", "profile"]) {
    const f = await fixture(t);
    let path = kind === "env" ? f.envPath : kind === "config" ? f.configPath : kind === "package" ? f.packagePath : f.profile;
    if (kind === "env") await writeFile(path, "OTHER=untouched\n", { mode: 0o600 });
    const target = path + ".original";
    await rename(path, target);
    await symlink(target, path);
    const before = kind === "profile" ? await readFile(join(target, "openclaw.json")) : await readFile(target);
    assert.equal(await f.cli(), 1);
    assert.deepEqual(kind === "profile" ? await readFile(join(target, "openclaw.json")) : await readFile(target), before);
    assert.equal(f.copied.length, 0);
  }
});

test("hardlinked env and another helper's lock are refused and preserved", async (t) => {
  const f = await fixture(t);
  const other = join(f.home, "other-settings");
  await writeFile(other, "OTHER=untouched\n", { mode: 0o600 });
  await link(other, f.envPath);
  assert.equal(await f.cli(), 1);
  assert.equal(await readFile(other, "utf8"), "OTHER=untouched\n");
  const locked = await fixture(t);
  const lock = join(locked.profile, ".env.ismile-worker-key.lock");
  await writeFile(lock, "another helper", { mode: 0o600 });
  assert.equal(await locked.cli(), 1);
  assert.match(locked.logs.join(""), /setup_locked/);
  assert.equal(await readFile(lock, "utf8"), "another helper");
});

test("concurrent env edits and creation are retained without copying a stale key", async (t) => {
  for (const initiallyPresent of [false, true]) {
    const f = await fixture(t);
    if (initiallyPresent) await writeFile(f.envPath, "OTHER=original\n", { mode: 0o600 });
    const changed = "OTHER=concurrent edit\n";
    assert.equal(await f.cli({ beforePersist: () => writeFile(f.envPath, changed, { mode: 0o600 }) }), 1);
    assert.match(f.logs.join(""), /env_changed/);
    assert.equal(await readFile(f.envPath, "utf8"), changed);
    assert.equal(f.copied.length, 0);
  }
});

test("concurrent config activation stops before key persistence", async (t) => {
  const f = await fixture(t);
  assert.equal(await f.cli({ beforePersist: async () => {
    f.config.channels["ismile-ai-desk"].enabled = true;
    await writeFile(f.configPath, JSON.stringify(f.config));
  } }), 1);
  assert.match(f.logs.join(""), /profile_changed/);
  await assert.rejects(lstat(f.envPath), { code: "ENOENT" });
  assert.equal(f.copied.length, 0);
});

test("clipboard failure reports saved only; retry copies the same key without rotation", async (t) => {
  const f = await fixture(t);
  assert.equal(await f.cli({ clipboard: () => { throw new Error(sample + " PRIVATE_CLIPBOARD_ERROR"); } }), 2);
  const saved = await readFile(f.envPath, "utf8");
  assert.match(f.logs.join(""), /AI_DESK_WORKER_KEY_SAVED: clipboard_unavailable/);
  assert.doesNotMatch(f.logs.join(""), /READY|PRIVATE_CLIPBOARD_ERROR|4a4a4a4a/);
  assert.equal(await f.cli({ random: () => { throw new Error("must reuse"); } }), 0);
  assert.equal(await readFile(f.envPath, "utf8"), saved);
  assert.deepEqual(f.copied, [sample]);
});

test("gateway metadata is allowlisted and arbitrary values never appear in output", async (t) => {
  const f = await fixture(t);
  f.config.gateway.mode = "FAKE_SECRET_IN_MODE";
  f.config.gateway.auth.mode = { secret: "FAKE_SECRET_IN_AUTH_MODE" };
  await writeFile(f.configPath, JSON.stringify(f.config));
  assert.equal(await f.cli(), 0);
  assert.match(f.logs.join(""), /gateway.mode=requires_review; gateway.auth.mode=requires_review/);
  assert.doesNotMatch(f.logs.join(""), /FAKE_SECRET/);
});

test("pbcopy receives only the token on stdin with no shell or captured diagnostics", () => {
  assert.equal(copyToClipboard(sample, (command, args, options) => {
    assert.equal(command, "/usr/bin/pbcopy");
    assert.deepEqual(args, []);
    assert.equal(options.input, sample);
    assert.equal(options.shell, false);
    assert.deepEqual(options.stdio, ["pipe", "ignore", "ignore"]);
    return { status: 0 };
  }), true);
  assert.equal(copyToClipboard(sample, () => ({ status: 1, stderr: "DO_NOT_PRINT" })), false);
});

test("unsafe writable profile directory is refused", async (t) => {
  const f = await fixture(t);
  await chmod(f.profile, 0o777);
  assert.equal(await f.cli(), 1);
  assert.match(f.logs.join(""), /unsafe_profile_directory/);
  await assert.rejects(lstat(f.envPath), { code: "ENOENT" });
});
