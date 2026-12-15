#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { AGENT_ID, PLUGIN_ID, PROFILE, SetupError, assertReviewedPackage,
  buildPreparationPlan } from "./prepare-mac.mjs";

export const FROM_VERSION = "0.1.1";
export const TO_VERSION = "0.1.2";
// Runtime files from the reviewed 0.1.1 package and this exact 0.1.2 release.
// Documentation/setup files are not loaded by the plugin and are not installed
// from the rollback copy. No user workspace or credentials are copied here.
export const REVIEWED_RUNTIME_HASHES = Object.freeze({
  "0.1.1": Object.freeze({
    "package.json": "e576e7f0efe714c6d517f4da03a38383a321c7fb4d6be06c073e14241f5a479f",
    "openclaw.plugin.json": "e51d097b4dcadbb579853d610a472014740e5d12959704f200ebd2e3e7f12926",
    "index.mjs": "34c769fd02d81bee21e4a615c68741f6df9a3c1cf413e5c9c9f9310536c68796",
    "src/transport.mjs": "8aa29996a22f81baa73eec93aa6b31b39a3f697aa39fdf74fb9f68bc1956ccce",
    "src/plugin.mjs": "2a34ec7a786061bb3c1bb3be800eb2368de4d9b3bef8e3ae5a53ffd9bae4cbea",
    "src/worker.mjs": "af91af5c73c462b0aa207864522f640e99e55c0432ea897b12990788f42b16e6",
    "src/sdk-adapter.mjs": "0eec3636bc6284bc0634eb960eecd97ede225700c6a45f26ede496f51cc6104b",
  }),
  "0.1.2": Object.freeze({
    "package.json": "93ed11d932032fd81f83daba3b19d2636d5716fcf352ab434ccdfd78c1a1aa8b",
    "openclaw.plugin.json": "e51d097b4dcadbb579853d610a472014740e5d12959704f200ebd2e3e7f12926",
    "index.mjs": "34c769fd02d81bee21e4a615c68741f6df9a3c1cf413e5c9c9f9310536c68796",
    "src/transport.mjs": "c4bac7950df8d9c6a52f52630e8ba6462e7ae8fe3f598a17dce1dd98b47f2a03",
    "src/plugin.mjs": "feca2c800140aa7c8154990a70185a383512bc86b5f9c30b32a77cb6711acb89",
    "src/worker.mjs": "af91af5c73c462b0aa207864522f640e99e55c0432ea897b12990788f42b16e6",
    "src/sdk-adapter.mjs": "0eec3636bc6284bc0634eb960eecd97ede225700c6a45f26ede496f51cc6104b",
  }),
});

const hash = (value) => createHash("sha256").update(value).digest("hex");
const object = (value) => value && typeof value === "object" && !Array.isArray(value);

async function safePath(path, directory = false) {
  const stat = await lstat(path);
  if (stat.isSymbolicLink() || !(directory ? stat.isDirectory() : stat.isFile()) ||
      await realpath(path) !== resolve(path) ||
      (typeof process.getuid === "function" && stat.uid !== process.getuid())) {
    throw new SetupError("upgrade_path_requires_review");
  }
  return stat;
}

async function snapshot(path) {
  await safePath(path);
  const raw = await readFile(path, "utf8");
  let config;
  try { config = JSON.parse(raw); } catch { throw new SetupError("upgrade_config_requires_native_review"); }
  return { raw, config, digest: hash(raw) };
}

export async function verifyReviewedRuntime(root, version) {
  const expected = REVIEWED_RUNTIME_HASHES[version];
  if (!expected) throw new SetupError("upgrade_package_version_requires_review");
  await safePath(root, true);
  for (const [name, digest] of Object.entries(expected)) {
    const path = join(root, name);
    await safePath(path);
    if (hash(await readFile(path)) !== digest) throw new SetupError("upgrade_runtime_was_modified");
  }
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const manifest = JSON.parse(await readFile(join(root, "openclaw.plugin.json"), "utf8"));
  assertReviewedPackage(manifest, pkg);
  if (pkg.version !== version) throw new SetupError("upgrade_package_version_requires_review");
}

function assertDisabledProfile(config, home) {
  const plan = buildPreparationPlan({ homeDir: home, config });
  const agent = config.agents.entries[AGENT_ID];
  if (config.plugins?.entries?.[PLUGIN_ID]?.enabled !== false ||
      config.channels?.[PLUGIN_ID]?.enabled !== false ||
      agent.workspace !== plan.publicWorkspace || config.agents.defaults.workspace !== plan.operatorWorkspace ||
      !isDeepStrictEqual(agent.tools?.deny, ["*"]) || !isDeepStrictEqual(agent.skills, []) ||
      agent.memory?.search?.enabled !== false || agent.memory?.search?.rememberAcrossConversations !== false) {
    throw new SetupError("upgrade_requires_prepared_disabled_profile");
  }
}

function comparableConfig(config) {
  const result = structuredClone(config);
  if (object(result.meta)) {
    // The native writer owns these bookkeeping fields. All authored settings,
    // including auth, agents, workspace paths and plugin policy, must match.
    delete result.meta.lastTouchedAt;
    delete result.meta.lastTouchedVersion;
    if (!Object.keys(result.meta).length) delete result.meta;
  }
  return result;
}

function assertPreserved(before, after, home) {
  assertDisabledProfile(after.config, home);
  if (!isDeepStrictEqual(comparableConfig(before.config), comparableConfig(after.config))) {
    throw new SetupError("upgrade_config_changed_requires_review");
  }
}

function defaultRun(binary, args, env) {
  return spawnSync(binary, args, { encoding: "utf8", env, timeout: 120000,
    maxBuffer: 8 * 1024 * 1024, shell: false });
}

/** Offline tests may inject host/CLI parameters. The real entry accepts only --apply. */
export async function upgradeInstallation({ apply = false, homeDir = homedir(), platform = process.platform,
  env = process.env, run = defaultRun, onProgress = () => {}, now = () => new Date(),
  pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
} = {}) {
  if (platform !== "darwin") throw new SetupError("run_on_the_shop_mac");
  for (const key of ["OPENCLAW_CONFIG_PATH", "OPENCLAW_STATE_DIR", "OPENCLAW_GATEWAY_URL",
    "OPENCLAW_AGENT_DIR", "OPENCLAW_WORKSPACE_DIR", "OPENCLAW_HOME"]) {
    if (env[key]) throw new SetupError("external_openclaw_environment_requires_review");
  }
  const home = await realpath(homeDir);
  const baseDir = join(home, ".ismile-ai-desk");
  const profileDir = join(home, `.openclaw-${PROFILE}`);
  await safePath(baseDir, true);
  await safePath(profileDir, true);
  const configPath = join(profileDir, "openclaw.json");
  const installedRoot = join(profileDir, "extensions", PLUGIN_ID);
  const binary = join(baseDir, "runtime", "bin", "openclaw");
  const execute = (args, phase) => {
    const result = run(binary, ["--profile", PROFILE, ...args], env);
    if (result.error || result.signal || result.status !== 0) throw new SetupError(`${phase}_failed`);
    return result;
  };
  const json = (args, phase) => {
    const result = execute(args, phase);
    try { return JSON.parse(result.stdout.trim()); } catch { throw new SetupError(`${phase}_invalid_output`); }
  };
  const checkStopped = () => {
    const status = json(["gateway", "status", "--no-probe", "--json"], "upgrade_gateway_inspection");
    if (status.service?.loaded !== false || !["stopped", "unknown"].includes(status.service?.runtime?.status) ||
        status.port?.status !== "free" || (status.port.listeners?.length ?? 0) !== 0) {
      throw new SetupError("upgrade_requires_stopped_gateway");
    }
  };
  const inventory = (version) => {
    const data = json(["plugins", "list", "--json"], "upgrade_plugin_inventory");
    if (!Array.isArray(data.plugins)) throw new SetupError("upgrade_plugin_inventory_incomplete");
    const matches = data.plugins.filter((item) => item.id === PLUGIN_ID);
    const item = matches[0];
    if (matches.length !== 1 || item.version !== version || item.enabled !== false || item.status !== "disabled" ||
        item.rootDir !== installedRoot || item.source !== join(installedRoot, "index.mjs") ||
        item.origin !== "global" || item.trust?.installSource !== "path") {
      throw new SetupError("upgrade_plugin_ownership_requires_review");
    }
  };
  const validateConfig = () => {
    if (json(["config", "validate", "--json"], "upgrade_config_validation").valid !== true) {
      throw new SetupError("upgrade_config_invalid");
    }
  };
  const validatePackage = (root) => execute(["plugins", "validate", "--root", root, "--json"], "upgrade_package_validation");
  const replacePackage = (root, phase) => execute(["plugins", "install", root,
    "--no-enable", "--force", "--accept-capabilities"], phase);

  onProgress("Checking the existing disabled installation");
  const hostVersion = execute(["--version"], "upgrade_version_check").stdout.trim();
  if (!/^OpenClaw 2026\.12\.12(?: \(7ee53db\))?$/.test(hostVersion)) throw new SetupError("installed_version_requires_review");
  if (json(["config", "file", "--json"], "upgrade_config_location").path !== configPath) throw new SetupError("unexpected_profile_path");
  validateConfig();
  const before = await snapshot(configPath);
  assertDisabledProfile(before.config, home);
  checkStopped();
  inventory(FROM_VERSION);
  await verifyReviewedRuntime(installedRoot, FROM_VERSION);
  await verifyReviewedRuntime(pluginRoot, TO_VERSION);
  validatePackage(pluginRoot);
  if (!apply) return { state: "upgrade_reviewed_not_applied", from: FROM_VERSION, to: TO_VERSION, profile: PROFILE };

  const backups = join(baseDir, "setup-backups");
  await mkdir(backups, { recursive: true, mode: 0o700 });
  await safePath(backups, true);
  await chmod(backups, 0o700);
  const backupDir = await mkdtemp(join(backups, "ai-desk-upgrade-"));
  await chmod(backupDir, 0o700);
  const backupConfig = join(backupDir, "openclaw.before.json");
  const rollbackRoot = join(backupDir, "plugin-0.1.1");
  await mkdir(join(rollbackRoot, "src"), { recursive: true, mode: 0o700 });
  await copyFile(configPath, backupConfig, constants.COPYFILE_EXCL);
  await chmod(backupConfig, 0o600);
  for (const name of Object.keys(REVIEWED_RUNTIME_HASHES[FROM_VERSION])) {
    const path = join(rollbackRoot, name);
    await copyFile(join(installedRoot, name), path, constants.COPYFILE_EXCL);
    await chmod(path, 0o600);
  }
  await verifyReviewedRuntime(rollbackRoot, FROM_VERSION);
  validatePackage(rollbackRoot);
  if (hash(await readFile(backupConfig, "utf8")) !== before.digest ||
      (await snapshot(configPath)).digest !== before.digest) throw new SetupError("upgrade_config_changed_before_replace");
  await verifyReviewedRuntime(installedRoot, FROM_VERSION);
  await verifyReviewedRuntime(pluginRoot, TO_VERSION);
  checkStopped();

  onProgress("Replacing only the reviewed AI Desk package; activation stays disabled");
  // Native OpenClaw owns staging, offline state ownership, config/index commits
  // and transactional rollback. A failed/unknown result is never replayed here.
  replacePackage(pluginRoot, "upgrade_replacement_unconfirmed");
  try {
    assertPreserved(before, await snapshot(configPath), home);
    inventory(TO_VERSION);
    await verifyReviewedRuntime(installedRoot, TO_VERSION);
    validateConfig();
    validatePackage(installedRoot);
  } catch {
    // Roll back only a confirmed, still-disabled 0.1.2 publication with unchanged
    // authored settings. Concurrent/unknown changes are never overwritten.
    try {
      assertPreserved(before, await snapshot(configPath), home);
      inventory(TO_VERSION);
      await verifyReviewedRuntime(installedRoot, TO_VERSION);
      await verifyReviewedRuntime(rollbackRoot, FROM_VERSION);
      checkStopped();
    } catch { throw new SetupError("upgrade_validation_needs_manual_review"); }
    onProgress("Validation failed; restoring the reviewed previous package");
    try {
      replacePackage(rollbackRoot, "upgrade_rollback_unconfirmed");
      assertPreserved(before, await snapshot(configPath), home);
      inventory(FROM_VERSION);
      await verifyReviewedRuntime(installedRoot, FROM_VERSION);
      validateConfig();
      validatePackage(installedRoot);
    } catch { throw new SetupError("upgrade_rollback_needs_manual_review"); }
    throw new SetupError("upgrade_validation_failed_rolled_back");
  }

  const final = await snapshot(configPath);
  const receipt = { format: 1, state: "upgraded_channel_disabled", from: FROM_VERSION, to: TO_VERSION,
    profile: PROFILE, hostVersion, completedAt: now().toISOString(), backupDir,
    configSha256: final.digest, authoredSettingsPreserved: true,
    gatewayStarted: false, modelRequests: 0, pluginEnabled: false, channelEnabled: false };
  await writeFile(join(backupDir, "upgrade-receipt.json"), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return receipt;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") {
    process.stdout.write("Usage: node setup/upgrade-mac.mjs [--apply]\nReview or replace the disabled reviewed AI Desk 0.1.1 package with 0.1.2.\n");
    return;
  }
  if (args.some((value) => value !== "--apply") || args.length > 1) throw new SetupError("unknown_upgrade_option");
  const result = await upgradeInstallation({ apply: args.includes("--apply"),
    onProgress: (phase) => process.stdout.write(`${phase}...\n`) });
  process.stdout.write(result.state === "upgraded_channel_disabled"
    ? "AI_DESK_UPGRADED: 0.1.2 installed; account, agent settings and workspaces preserved; plugin and channel disabled.\nNo model request or Gateway start was performed.\n"
    : "AI_DESK_UPGRADE_REVIEWED: no package or configuration change was made.\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    const code = error instanceof SetupError ? error.code : "local_upgrade_failed";
    process.stderr.write(`AI_DESK_UPGRADE_STOPPED: ${code}\nKeep setup-backups and return this short code for review. Do not repeat an uncertain replacement.\n`);
    process.exitCode = 1;
  });
}
