import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_ID, PLUGIN_ID, PROFILE, assertReviewedPackage, buildPreparationPlan, createPublicWorkspace,
  inspectPublicWorkspace, prepareInstallation } from "../integrations/openclaw-ai-desk/setup/prepare-mac.mjs";

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../integrations/openclaw-ai-desk");
const clone = (value) => structuredClone(value);

function configFor(home) {
  return {
    agents: { defaults: { model: "openai/gpt-6-astra", workspace: join(home, "old-default") },
      entries: { [AGENT_ID]: { workspace: join(home, ".ismile-ai-desk", "customer-workspace") } } },
    auth: { profiles: { "test-siwc": { provider: "openai", mode: "oauth", privateSentinel: "DO_NOT_PRINT_OR_REWRITE" } } },
    gateway: { auth: { token: "KEEP_THIS_SECRET_UNCHANGED" } },
    anotherSetting: { preserved: true },
  };
}

function merge(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete target[key];
    else if (value && typeof value === "object" && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== "object" || Array.isArray(target[key])) target[key] = {};
      merge(target[key], value);
    } else target[key] = value;
  }
  return target;
}

async function fixture(t, opts = {}) {
  const home = await mkdtemp(join(tmpdir(), "ismile-mac-setup-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const baseDir = join(home, ".ismile-ai-desk");
  const stateDir = join(home, `.openclaw-${PROFILE}`);
  await mkdir(baseDir, { mode: 0o700 });
  await mkdir(stateDir, { mode: 0o700 });
  const configPath = join(stateDir, "openclaw.json");
  const initial = configFor(home);
  await mkdir(initial.agents.entries[AGENT_ID].workspace, { mode: 0o700 });
  await writeFile(join(initial.agents.entries[AGENT_ID].workspace, "USER.md"), "Existing owner's file: preserve it.\n", { mode: 0o600 });
  await writeFile(configPath, JSON.stringify(initial), { mode: 0o600 });
  const calls = [];
  let installed = false;
  const result = (value) => ({ status: 0, stdout: JSON.stringify(value), stderr: "" });
  const run = (binary, args) => {
    calls.push({ binary, args: [...args] });
    assert.deepEqual(args.slice(0, 2), ["--profile", PROFILE]);
    const command = args.slice(2);
    if (command[0] === "--version") return { status: 0, stdout: opts.version ?? "OpenClaw 2026.12.12 (7ee53db)\n", stderr: "" };
    if (command.join(" ") === "config file --json") return result({ path: configPath });
    if (command.join(" ") === "config validate --json") return result({ valid: true });
    if (command.join(" ") === "plugins list --json") return result({ plugins: installed || opts.existingPlugin ? [{ id: PLUGIN_ID, enabled: false, status: "disabled" }] : [], diagnostics: [] });
    if (command[0] === "plugins" && command[1] === "validate") return result({ ok: true });
    if (command[0] === "plugins" && command[1] === "install") {
      if (opts.failInstall) return { status: 1, stdout: "", stderr: "secret must not be printed" };
      installed = true;
      const cfg = JSON.parse(readFileSync(configPath, "utf8"));
      cfg.plugins = { entries: { [PLUGIN_ID]: { enabled: false } } };
      writeFileSync(configPath, JSON.stringify(cfg));
      return result({ installed: true });
    }
    if (command[0] === "config" && command[1] === "patch") {
      if (command.includes("--dry-run")) return result({ ok: !opts.rejectPatch, checks: { schema: true, resolvabilityComplete: true }, skippedExecRefs: 0 });
      const patchPath = command[command.indexOf("--file") + 1];
      const cfg = JSON.parse(readFileSync(configPath, "utf8"));
      merge(cfg, JSON.parse(readFileSync(patchPath, "utf8")));
      writeFileSync(configPath, JSON.stringify(cfg));
      if (opts.unknownApply) return { status: 1, stdout: "", stderr: "lost acknowledgement" };
      return result({ saved: true });
    }
    throw new Error(`Unexpected command: ${command.join(" ")}`);
  };
  return { home, baseDir, configPath, initial, calls, run,
    options: { homeDir: home, platform: "darwin", env: {}, pluginRoot, run } };
}

test("preparation plan keeps authentication out of the patch and selects a public dedicated workspace", () => {
  const original = configFor("/Users/mac");
  const before = clone(original);
  const plan = buildPreparationPlan({ homeDir: "/Users/mac", config: original });
  assert.deepEqual(original, before);
  assert.equal(plan.patch.auth, undefined);
  assert.equal(plan.patch.gateway, undefined);
  assert.equal(JSON.stringify(plan).includes("DO_NOT_PRINT"), false);
  assert.equal(plan.publicWorkspace, "/Users/mac/.ismile-ai-desk/customer-desk-public");
  assert.notEqual(plan.publicWorkspace, plan.previousWorkspace);
  assert.deepEqual(plan.patch.agents.entries[AGENT_ID].model, { primary: "openai/gpt-6-astra", fallbacks: [] });
  assert.equal(plan.patch.channels[PLUGIN_ID].enabled, false);
});

test("ambiguous agents, another model, includes, and an active channel refuse before setup", () => {
  for (const change of [
    (c) => { c.agents.entries.personal = {}; },
    (c) => { c.agents.defaults.model = "another/paid-model"; },
    (c) => { c.agents.$include = "another.json"; },
    (c) => { c.channels = { [PLUGIN_ID]: { enabled: true } }; },
    (c) => { c.plugins = { entries: { [PLUGIN_ID]: { enabled: true } } }; },
  ]) {
    const cfg = configFor("/Users/mac"); change(cfg);
    assert.throws(() => buildPreparationPlan({ homeDir: "/Users/mac", config: cfg }));
  }
});

test("preparation preserves the original workspace and refuses paths that contain it", () => {
  const cfg = configFor("/Users/mac");
  cfg.agents.entries[AGENT_ID].workspace = "/Users/mac/.ismile-ai-desk/customer-desk-public/private";
  assert.throws(() => buildPreparationPlan({ homeDir: "/Users/mac", config: cfg }), /workspace_overlap/);
});

test("native initial main plus customer-desk roster preserves main and all unrelated defaults", () => {
  const cfg = configFor("/Users/mac");
  cfg.agents.ownership = "explicit";
  cfg.agents.defaults.systemAgent = { agentId: "main" };
  cfg.agents.defaults.skipBootstrap = false;
  cfg.agents.entries.main = { workspace: "/Users/mac/.openclaw-ismile-ai-desk/workspace", identity: { name: "Main" } };
  const mainBefore = clone(cfg.agents.entries.main);
  const plan = buildPreparationPlan({ homeDir: "/Users/mac", config: cfg });
  const final = merge(clone(cfg), plan.patch);
  assert.deepEqual(final.agents.entries.main, mainBefore);
  assert.deepEqual(final.agents.defaults.systemAgent, { agentId: "main" });
  assert.equal(final.agents.defaults.skipBootstrap, false);
  assert.equal(final.agents.entries[AGENT_ID].contextInjection, "never");
  assert.deepEqual(final.auth, cfg.auth);
  cfg.agents.entries.main.workspace = plan.publicWorkspace;
  assert.throws(() => buildPreparationPlan({ homeDir: "/Users/mac", config: cfg }), /workspace_overlap/);
});

test("capability consent is limited to the reviewed single-channel package", async () => {
  const manifest = JSON.parse(await readFile(join(pluginRoot, "openclaw.plugin.json"), "utf8"));
  const pkg = JSON.parse(await readFile(join(pluginRoot, "package.json"), "utf8"));
  assert.doesNotThrow(() => assertReviewedPackage(manifest, pkg));
  const tools = clone(manifest); tools.tools = ["exec"];
  assert.throws(() => assertReviewedPackage(tools, pkg), /unreviewed_plugin_capabilities/);
  const anotherChannel = clone(manifest); anotherChannel.channels.push("another-channel");
  assert.throws(() => assertReviewedPackage(anotherChannel, pkg), /unreviewed_plugin_capabilities/);
  const changedSchema = clone(manifest); changedSchema.channelConfigs[PLUGIN_ID].schema.properties.command = { type: "string" };
  assert.throws(() => assertReviewedPackage(changedSchema, pkg), /unreviewed_plugin_capabilities/);
  const malformedSchema = clone(manifest); malformedSchema.channelConfigs[PLUGIN_ID].schema.required = null;
  assert.throws(() => assertReviewedPackage(malformedSchema, pkg), /unreviewed_plugin_capabilities/);
  const addedScript = clone(pkg); addedScript.scripts = { postinstall: "node unknown.mjs" };
  assert.throws(() => assertReviewedPackage(manifest, addedScript), /unreviewed_plugin_package/);
  const addedEntry = clone(pkg); addedEntry.openclaw.extensions.push("./other.mjs");
  assert.throws(() => assertReviewedPackage(manifest, addedEntry), /unreviewed_plugin_package/);
});

test("dry review does not install, create public files, back up, or change config", async (t) => {
  const f = await fixture(t);
  const before = await readFile(f.configPath, "utf8");
  const output = await prepareInstallation(f.options);
  assert.equal(output.state, "reviewed_not_installed");
  assert.equal(await readFile(f.configPath, "utf8"), before);
  assert.deepEqual(await readdir(f.baseDir), ["customer-workspace"]);
  assert.equal(f.calls.some(({ args }) => args.includes("install") || args.includes("patch")), false);
});

test("apply uses native local install and patch, preserves auth, and keeps all activation off", async (t) => {
  const f = await fixture(t);
  const phases = [];
  const originalConfig = JSON.parse(await readFile(f.configPath, "utf8"));
  originalConfig.agents.ownership = "explicit";
  originalConfig.agents.defaults.systemAgent = { agentId: "main" };
  originalConfig.agents.entries.main = { workspace: join(f.home, `.openclaw-${PROFILE}`, "workspace") };
  await writeFile(f.configPath, JSON.stringify(originalConfig));
  const receipt = await prepareInstallation({ ...f.options, apply: true, onProgress: (text) => phases.push(text) });
  const final = JSON.parse(await readFile(f.configPath, "utf8"));
  assert.equal(receipt.state, "prepared_channel_disabled");
  assert.deepEqual(final.auth, f.initial.auth);
  assert.deepEqual(final.gateway, f.initial.gateway);
  assert.deepEqual(final.anotherSetting, f.initial.anotherSetting);
  assert.equal(await readFile(join(f.initial.agents.entries[AGENT_ID].workspace, "USER.md"), "utf8"), "Existing owner's file: preserve it.\n");
  assert.deepEqual(JSON.parse(await readFile(receipt.backupPath, "utf8")), originalConfig);
  assert.deepEqual(final.agents.entries.main, originalConfig.agents.entries.main);
  assert.deepEqual(final.agents.defaults.systemAgent, { agentId: "main" });
  assert.equal((await lstat(receipt.backupPath)).mode & 0o777, 0o600);
  assert.equal(await inspectPublicWorkspace(receipt.publicWorkspace), "managed");
  assert.equal(final.channels[PLUGIN_ID].enabled, false);
  assert.equal(final.plugins.entries[PLUGIN_ID].enabled, false);
  const install = f.calls.find(({ args }) => args.includes("install")).args;
  assert.deepEqual(install.slice(-3), ["--no-enable", "--force", "--accept-capabilities"]);
  assert.equal(install.includes("--acknowledge-install-policy-warning"), false);
  const writes = f.calls.filter(({ args }) => args.includes("patch") && !args.includes("--dry-run"));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].args.includes("--json"), false);
  assert.equal(f.calls.some(({ args }) => args.includes("gateway") || args.includes("agent") || args.includes("login")), false);
  assert.equal(JSON.stringify(phases).includes("SECRET"), false);
});

test("unsupported host, changed version, and external config scope refuse without writes", async (t) => {
  const f = await fixture(t, { version: "OpenClaw 2027.1.1" });
  await assert.rejects(prepareInstallation({ ...f.options, platform: "linux", apply: true }), /run_on_the_shop_mac/);
  await assert.rejects(prepareInstallation({ ...f.options, env: { OPENCLAW_GATEWAY_URL: "https://example.invalid" }, apply: true }), /external_openclaw_environment/);
  await assert.rejects(prepareInstallation({ ...f.options, apply: true }), /installed_version_requires_review/);
  assert.equal(f.calls.some(({ args }) => args.includes("install") || args.includes("patch")), false);
});

test("preexisting local plugin is not overwritten or enabled", async (t) => {
  const f = await fixture(t, { existingPlugin: true });
  await assert.rejects(prepareInstallation({ ...f.options, apply: true }), /existing_plugin_requires_review/);
  assert.equal(f.calls.some(({ args }) => args.includes("install")), false);
});

test("public workspace content or symlinks are never silently replaced", async (t) => {
  const f = await fixture(t);
  const path = join(f.baseDir, "customer-desk-public");
  await mkdir(path);
  await writeFile(join(path, "USER.md"), "Personal notes");
  await assert.rejects(prepareInstallation({ ...f.options, apply: true }), /public_workspace_contains_other_files/);
  assert.equal(await readFile(join(path, "USER.md"), "utf8"), "Personal notes");
  assert.equal(f.calls.some(({ args }) => args.includes("install")), false);
  await rm(path, { recursive: true });
  await symlink(f.initial.agents.entries[AGENT_ID].workspace, path);
  await assert.rejects(inspectPublicWorkspace(path), /public_workspace_conflict/);
});

test("managed public files are reusable only if every file remains exactly as prepared", async (t) => {
  const f = await fixture(t);
  const path = join(f.baseDir, "customer-desk-public");
  await createPublicWorkspace(path);
  await createPublicWorkspace(path);
  await writeFile(join(path, "SOUL.md"), "An operator edited this file.");
  await assert.rejects(createPublicWorkspace(path), /public_workspace_was_modified/);
  assert.equal(await readFile(join(path, "SOUL.md"), "utf8"), "An operator edited this file.");
});

test("plugin install refusal is not retried and never starts the Gateway", async (t) => {
  const f = await fixture(t, { failInstall: true });
  await assert.rejects(prepareInstallation({ ...f.options, apply: true }), /plugin_install_unconfirmed_failed/);
  assert.equal(f.calls.filter(({ args }) => args.includes("install")).length, 1);
  assert.equal(f.calls.some(({ args }) => args.includes("patch") || args.includes("gateway")), false);
  assert.deepEqual(JSON.parse(await readFile(f.configPath, "utf8")), f.initial);
});

test("native patch validation failure leaves auth and original workspace intact", async (t) => {
  const f = await fixture(t, { rejectPatch: true });
  await assert.rejects(prepareInstallation({ ...f.options, apply: true }), /config_patch_preview_incomplete/);
  const final = JSON.parse(await readFile(f.configPath, "utf8"));
  assert.deepEqual(final.auth, f.initial.auth);
  assert.equal(final.agents.entries[AGENT_ID].workspace, f.initial.agents.entries[AGENT_ID].workspace);
  assert.equal(f.calls.filter(({ args }) => args.includes("patch") && !args.includes("--dry-run")).length, 0);
  assert.equal((await readdir(f.baseDir)).includes("customer-desk-public"), false);
});

test("uncertain native write is neither repeated nor automatically rolled back", async (t) => {
  const f = await fixture(t, { unknownApply: true });
  await assert.rejects(prepareInstallation({ ...f.options, apply: true }), /config_patch_unconfirmed_failed/);
  const final = JSON.parse(await readFile(f.configPath, "utf8"));
  assert.deepEqual(final.auth, f.initial.auth);
  assert.equal(final.channels[PLUGIN_ID].enabled, false);
  assert.equal(f.calls.filter(({ args }) => args.includes("patch") && !args.includes("--dry-run")).length, 1);
  assert.equal((await readdir(f.baseDir)).includes("setup-receipt.json"), false);
});
