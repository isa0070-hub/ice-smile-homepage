import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_ID, PLUGIN_ID, PROFILE, buildPreparationPlan,
  prepareInstallation } from "../integrations/openclaw-ai-desk/setup/prepare-mac.mjs";
import { REVIEWED_RUNTIME_HASHES, upgradeInstallation,
  verifyReviewedRuntime } from "../integrations/openclaw-ai-desk/setup/upgrade-mac.mjs";

const repoPackage = resolve(dirname(fileURLToPath(import.meta.url)), "../integrations/openclaw-ai-desk");
const oldFixture = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures/openclaw-ai-desk-0.1.1");
const oldFiles = new Set(["package.json", "src/transport.mjs", "src/plugin.mjs"]);
const runtimeFiles = Object.keys(REVIEWED_RUNTIME_HASHES["0.1.1"]);

async function copyRelease(target, version) {
  await mkdir(join(target, "src"), { recursive: true, mode: 0o700 });
  for (const name of runtimeFiles) {
    await copyFile(join(version === "0.1.1" && oldFiles.has(name) ? oldFixture : repoPackage, name), join(target, name));
  }
}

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

async function fixture(t, opts = {}) {
  const home = await mkdtemp(join(tmpdir(), "ismile-mac-upgrade-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const base = join(home, ".ismile-ai-desk");
  const state = join(home, `.openclaw-${PROFILE}`);
  const installedRoot = join(state, "extensions", PLUGIN_ID);
  const candidate = join(home, "reviewed-0.1.2");
  await mkdir(base, { mode: 0o700 });
  await copyRelease(installedRoot, "0.1.1");
  await copyRelease(candidate, "0.1.2");
  const config = { agents: { defaults: { model: "openai/gpt-6-astra", workspace: join(home, "original-default") },
    entries: { main: { workspace: join(state, "workspace") },
      [AGENT_ID]: { workspace: join(base, "customer-workspace") } } },
  auth: { profiles: { "fixture-only": { provider: "openai", mode: "oauth", sentinel: "KEEP_AUTH_UNCHANGED" } } },
  gateway: { auth: { token: "FAKE_TOKEN_KEEP_UNCHANGED" } }, anotherSetting: { preserved: true } };
  merge(config, buildPreparationPlan({ homeDir: home, config }).patch);
  config.agents.entries[AGENT_ID].reasoningDefault = "stream";
  await mkdir(config.agents.defaults.workspace, { mode: 0o700 });
  await mkdir(config.agents.entries[AGENT_ID].workspace, { mode: 0o700 });
  const publicFile = join(config.agents.entries[AGENT_ID].workspace, "OPERATOR_GUIDANCE.md");
  await writeFile(publicFile, "Operator's reviewed repair guidance: preserve exactly.\n", { mode: 0o600 });
  const configPath = join(state, "openclaw.json");
  await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });
  const calls = [];
  const result = (value) => ({ status: 0, stdout: JSON.stringify(value), stderr: "" });
  const failure = () => ({ status: 1, stdout: "", stderr: "Fixture private diagnostic; never echo this." });
  const installedVersion = () => JSON.parse(readFileSync(join(installedRoot, "package.json"), "utf8")).version;
  const run = (binary, args) => {
    calls.push({ binary, args: [...args] });
    assert.deepEqual(args.slice(0, 2), ["--profile", PROFILE]);
    const command = args.slice(2);
    if (command[0] === "--version") return { status: 0, stdout: opts.hostVersion ?? "OpenClaw 2026.12.12 (7ee53db)\n" };
    if (command.join(" ") === "config file --json") return result({ path: configPath });
    if (command.join(" ") === "config validate --json") return result({ valid: true });
    if (command.join(" ") === "gateway status --no-probe --json") return result({
      service: { loaded: Boolean(opts.runningGateway), runtime: { status: opts.runningGateway ? "running" : "stopped" } },
      port: { status: opts.runningGateway ? "busy" : "free", listeners: [] },
    });
    if (command.join(" ") === "plugins list --json") return result({ plugins: [{
      id: PLUGIN_ID, version: installedVersion(), enabled: false, status: "disabled", origin: "global",
      trust: { installSource: "path" }, rootDir: installedRoot, source: join(installedRoot, "index.mjs"),
    }] });
    if (command[0] === "plugins" && command[1] === "validate") {
      if (opts.rejectCandidate && command[command.indexOf("--root") + 1] === candidate) return failure();
      if (opts.failFinalValidation && command[command.indexOf("--root") + 1] === installedRoot && installedVersion() === "0.1.2") return failure();
      return result({ ok: true });
    }
    if (command[0] === "plugins" && command[1] === "install") {
      const source = command[2];
      if (opts.rejectReplace || (opts.failRollback && source !== candidate)) return failure();
      for (const name of runtimeFiles) copyFileSync(join(source, name), join(installedRoot, name));
      if (opts.changeConfig && source === candidate) {
        const next = JSON.parse(readFileSync(configPath, "utf8"));
        next.anotherSetting.concurrentEdit = true;
        writeFileSync(configPath, JSON.stringify(next));
      }
      if (opts.unknownOutcome && source === candidate) return failure();
      return result({ installed: true });
    }
    throw new Error(`Unexpected upgrade command: ${command.join(" ")}`);
  };
  return { home, base, state, installedRoot, candidate, configPath, config, publicFile, calls, installedVersion,
    options: { homeDir: home, platform: "darwin", env: {}, pluginRoot: candidate, run } };
}

test("reviewed runtime fingerprints match both exact release fixtures", async (t) => {
  const f = await fixture(t);
  await verifyReviewedRuntime(f.installedRoot, "0.1.1");
  await verifyReviewedRuntime(f.candidate, "0.1.2");
});

test("read-only upgrade review does not replace files, back up or change configuration", async (t) => {
  const f = await fixture(t);
  const before = await readFile(f.configPath, "utf8");
  const result = await upgradeInstallation(f.options);
  assert.equal(result.state, "upgrade_reviewed_not_applied");
  assert.equal(f.installedVersion(), "0.1.1");
  assert.equal(await readFile(f.configPath, "utf8"), before);
  assert.equal((await readdir(f.base)).includes("setup-backups"), false);
  assert.equal(f.calls.some(({ args }) => args.includes("install") || args.includes("patch")), false);
});

test("upgrade preserves auth, custom guidance, reasoning settings and disabled policy with private backups", async (t) => {
  const f = await fixture(t);
  const before = await readFile(f.configPath, "utf8");
  const guidance = await readFile(f.publicFile, "utf8");
  const phases = [];
  const result = await upgradeInstallation({ ...f.options, apply: true, onProgress: (phase) => phases.push(phase) });
  assert.equal(result.state, "upgraded_channel_disabled");
  assert.equal(f.installedVersion(), "0.1.2");
  assert.equal(await readFile(f.configPath, "utf8"), before);
  assert.equal(await readFile(f.publicFile, "utf8"), guidance);
  assert.equal(await readFile(join(result.backupDir, "openclaw.before.json"), "utf8"), before);
  assert.equal((await lstat(result.backupDir)).mode & 0o777, 0o700);
  assert.equal((await lstat(join(result.backupDir, "openclaw.before.json"))).mode & 0o777, 0o600);
  await verifyReviewedRuntime(join(result.backupDir, "plugin-0.1.1"), "0.1.1");
  const installs = f.calls.filter(({ args }) => args.includes("install"));
  assert.equal(installs.length, 1);
  assert.deepEqual(installs[0].args.slice(-3), ["--no-enable", "--force", "--accept-capabilities"]);
  assert.equal(f.calls.some(({ args }) => args.includes("uninstall") || args.includes("patch") || args.includes("start") || args.includes("restart") || args.includes("agent")), false);
  assert.equal(JSON.stringify(phases).includes("KEEP_AUTH"), false);
});

test("active channel, active plugin and running Gateway refuse without mutation", async (t) => {
  for (const active of ["channel", "plugin", "gateway"]) {
    const f = await fixture(t, { runningGateway: active === "gateway" });
    if (active === "channel") f.config.channels[PLUGIN_ID].enabled = true;
    if (active === "plugin") f.config.plugins.entries[PLUGIN_ID].enabled = true;
    await writeFile(f.configPath, JSON.stringify(f.config));
    await assert.rejects(upgradeInstallation({ ...f.options, apply: true }));
    assert.equal(f.calls.some(({ args }) => args.includes("install")), false);
    assert.equal(f.installedVersion(), "0.1.1");
  }
});

test("wrong host/version and external profile scope refuse without replacement", async (t) => {
  const f = await fixture(t, { hostVersion: "OpenClaw 2027.1.1" });
  await assert.rejects(upgradeInstallation({ ...f.options, platform: "linux", apply: true }), /run_on_the_shop_mac/);
  await assert.rejects(upgradeInstallation({ ...f.options, env: { OPENCLAW_STATE_DIR: "/other-profile" }, apply: true }), /external_openclaw_environment/);
  await assert.rejects(upgradeInstallation({ ...f.options, apply: true }), /installed_version_requires_review/);
  assert.equal(f.calls.some(({ args }) => args.includes("install")), false);
});

test("changed runtime or symlinked candidate cannot enter replacement", async (t) => {
  for (const kind of ["old", "candidate", "symlink"]) {
    const f = await fixture(t);
    const path = join(kind === "old" ? f.installedRoot : f.candidate, "src/transport.mjs");
    if (kind === "symlink") {
      await rm(path);
      await symlink(join(repoPackage, "src/transport.mjs"), path);
    } else await writeFile(path, "Unreviewed replacement code\n");
    await assert.rejects(upgradeInstallation({ ...f.options, apply: true }));
    assert.equal(f.calls.some(({ args }) => args.includes("install")), false);
  }
});

test("candidate validation failure leaves the installed package and configuration intact", async (t) => {
  const f = await fixture(t, { rejectCandidate: true });
  const before = await readFile(f.configPath, "utf8");
  await assert.rejects(upgradeInstallation({ ...f.options, apply: true }), /upgrade_package_validation_failed/);
  assert.equal(f.installedVersion(), "0.1.1");
  assert.equal(await readFile(f.configPath, "utf8"), before);
  assert.equal(f.calls.some(({ args }) => args.includes("install")), false);
});

test("confirmed post-replacement validation failure restores only the prior package through the native installer", async (t) => {
  const f = await fixture(t, { failFinalValidation: true });
  const before = await readFile(f.configPath, "utf8");
  await assert.rejects(upgradeInstallation({ ...f.options, apply: true }), /upgrade_validation_failed_rolled_back/);
  assert.equal(f.installedVersion(), "0.1.1");
  await verifyReviewedRuntime(f.installedRoot, "0.1.1");
  assert.equal(await readFile(f.configPath, "utf8"), before);
  assert.equal(f.calls.filter(({ args }) => args.includes("install")).length, 2);
  assert.equal(f.calls.some(({ args }) => args.includes("uninstall") || args.includes("patch")), false);
});

test("unknown native replacement outcome is not replayed or automatically rolled back", async (t) => {
  const f = await fixture(t, { unknownOutcome: true });
  await assert.rejects(upgradeInstallation({ ...f.options, apply: true }), /upgrade_replacement_unconfirmed_failed/);
  assert.equal(f.installedVersion(), "0.1.2");
  assert.deepEqual(JSON.parse(await readFile(f.configPath, "utf8")), f.config);
  assert.equal(f.calls.filter(({ args }) => args.includes("install")).length, 1);
  assert.equal((await readdir(join(f.base, "setup-backups"))).length, 1);
});

test("concurrent authored settings are preserved and never overwritten by rollback", async (t) => {
  const f = await fixture(t, { changeConfig: true });
  await assert.rejects(upgradeInstallation({ ...f.options, apply: true }), /upgrade_validation_needs_manual_review/);
  const after = JSON.parse(await readFile(f.configPath, "utf8"));
  assert.deepEqual(after.auth, f.config.auth);
  assert.equal(after.anotherSetting.concurrentEdit, true);
  assert.equal(after.plugins.entries[PLUGIN_ID].enabled, false);
  assert.equal(after.channels[PLUGIN_ID].enabled, false);
  assert.equal(f.calls.filter(({ args }) => args.includes("install")).length, 1);
});

test("failed rollback preserves the backup and stops without another replacement", async (t) => {
  const f = await fixture(t, { failFinalValidation: true, failRollback: true });
  await assert.rejects(upgradeInstallation({ ...f.options, apply: true }), /upgrade_rollback_needs_manual_review/);
  assert.equal(f.calls.filter(({ args }) => args.includes("install")).length, 2);
  const backups = await readdir(join(f.base, "setup-backups"));
  await verifyReviewedRuntime(join(f.base, "setup-backups", backups[0], "plugin-0.1.1"), "0.1.1");
});

const sdkTestPackage = process.env.OPENCLAW_SDK_TEST_PACKAGE;
test("released 2026.12.12 CLI upgrades and rolls back the disabled local fixture without changing authored settings", {
  skip: !sdkTestPackage, timeout: 180000,
}, async (t) => {
  assert.equal(JSON.parse(await readFile(sdkTestPackage, "utf8")).version, "2026.12.12");
  const home = await mkdtemp(join(tmpdir(), "ismile-native-upgrade-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const base = join(home, ".ismile-ai-desk");
  const state = join(home, `.openclaw-${PROFILE}`);
  const configPath = join(state, "openclaw.json");
  const previous = join(home, "reviewed-0.1.1");
  const candidate = join(home, "reviewed-0.1.2");
  await mkdir(base, { mode: 0o700 });
  await copyRelease(previous, "0.1.1");
  await copyRelease(candidate, "0.1.2");
  const calls = [];
  let rejectFinalValidation = false;
  const run = (_binary, args) => {
    if (rejectFinalValidation && args[2] === "plugins" && args[3] === "validate" &&
        args[args.indexOf("--root") + 1] === join(state, "extensions", PLUGIN_ID)) {
      rejectFinalValidation = false;
      calls.push({ args, status: 1, injectedValidationFailure: true });
      return { status: 1, stdout: "", stderr: "Synthetic post-publication validation failure" };
    }
    const result = spawnSync(process.execPath, [join(dirname(sdkTestPackage), "openclaw.mjs"), ...args], {
      // Preserve the process HOME; isolate only OpenClaw's state/config using
      // the supported fixture overrides. No account is connected in this state.
      env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: "C.UTF-8",
        OPENCLAW_STATE_DIR: state, OPENCLAW_CONFIG_PATH: configPath },
      encoding: "utf8", timeout: 120000, maxBuffer: 8 * 1024 * 1024,
    });
    calls.push({ args, status: result.status });
    return result;
  };
  const created = run(null, ["--profile", PROFILE, "agents", "add", AGENT_ID, "--workspace",
    join(base, "customer-workspace"), "--model", "openai/gpt-6-astra", "--non-interactive", "--json"]);
  assert.equal(created.status, 0, "native fixture creation failed");
  await prepareInstallation({ apply: true, homeDir: home, platform: "darwin", env: {}, run, pluginRoot: previous });
  const before = JSON.parse(await readFile(configPath, "utf8"));
  // Both replacement and restoration run through the real CLI. Only one
  // post-publication validation result is injected to exercise recovery.
  rejectFinalValidation = true;
  await assert.rejects(upgradeInstallation({ apply: true, homeDir: home, platform: "darwin", env: {}, run, pluginRoot: candidate }),
    { code: "upgrade_validation_failed_rolled_back" });
  await verifyReviewedRuntime(join(state, "extensions", PLUGIN_ID), "0.1.1");
  const restored = JSON.parse(await readFile(configPath, "utf8"));
  assert.deepEqual(restored.auth, before.auth);
  assert.deepEqual(restored.agents, before.agents);
  assert.deepEqual(restored.channels, before.channels);
  assert.deepEqual(restored.plugins, before.plugins);
  const receipt = await upgradeInstallation({ apply: true, homeDir: home, platform: "darwin", env: {}, run, pluginRoot: candidate });
  const after = JSON.parse(await readFile(configPath, "utf8"));
  assert.equal(receipt.state, "upgraded_channel_disabled");
  assert.deepEqual(after.auth, before.auth);
  assert.deepEqual(after.agents, before.agents);
  assert.deepEqual(after.channels, before.channels);
  assert.deepEqual(after.plugins, before.plugins);
  await verifyReviewedRuntime(join(state, "extensions", PLUGIN_ID), "0.1.2");
  assert.equal(calls.some(({ args }) => args.includes("start") || args.includes("restart") || args.includes("agent") || args.includes("login") || args.includes("uninstall")), false);
  assert.equal(receipt.gatewayStarted, false);
  assert.equal(receipt.modelRequests, 0);
});
