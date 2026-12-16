#!/usr/bin/env node
"use strict";

// Prepare the reviewed Preview connection only. No Gateway, service, agent,
// heartbeat, job claim or model request is started by this helper.
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { parseEnv, isDeepStrictEqual: equal } = require("node:util");
const { join, resolve, relative, isAbsolute, sep } = require("node:path");
const os = require("node:os");

const PROFILE = "ismile-ai-desk";
const AGENT = "customer-desk";
const MODEL = "openai/gpt-6-astra";
const WORKER_KEY = "ASSISTANT_CHAT_WORKER_TOKEN";
const BYPASS_KEY = "ASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS";
const ORIGIN = "https://ice-smile-homepage-git-codex-ai-assista-a5a45a-hwany-s-projects.vercel.app";
const ENDPOINT = ORIGIN + "/api/assistant-chat/worker";
const STATUS_URL = ORIGIN + "/api/assistant-chat/status";
const FILE_LIMIT = 1024 * 1024;
const STATUS_LIMIT = 16384;
const PATCH = Object.freeze({ gateway: { mode: "local" }, plugins: { entries: { [PROFILE]: { enabled: true } } }, channels: { [PROFILE]: { enabled: true } } });
const RUNTIME_HASHES = Object.freeze({
  "package.json": "93ed11d932032fd81f83daba3b19d2636d5716fcf352ab434ccdfd78c1a1aa8b",
  "openclaw.plugin.json": "e51d097b4dcadbb579853d610a472014740e5d12959704f200ebd2e3e7f12926",
  "index.mjs": "34c769fd02d81bee21e4a615c68741f6df9a3c1cf413e5c9c9f9310536c68796",
  "src/transport.mjs": "c4bac7950df8d9c6a52f52630e8ba6462e7ae8fe3f598a17dce1dd98b47f2a03",
  "src/plugin.mjs": "feca2c800140aa7c8154990a70185a383512bc86b5f9c30b32a77cb6711acb89",
  "src/worker.mjs": "af91af5c73c462b0aa207864522f640e99e55c0432ea897b12990788f42b16e6",
  "src/sdk-adapter.mjs": "0eec3636bc6284bc0634eb960eecd97ede225700c6a45f26ede496f51cc6104b",
});
const PUBLIC_HASHES = Object.freeze({
  "AGENTS.md": "4151c48a0effa07eec310707c84b40d8f9152fb3208ae6106cbe9a0ab46f31cb",
  "SOUL.md": "55ec705c2b96631318166188edc5ff06f67775f8b57652aacd7f0f81dd827a0b",
  "IDENTITY.md": "ced8affa7c47278aa53c31aa70a64b36faf2f6668c87a52f2f7365e9ea6ea6ef",
  "USER.md": "7cbfe2a1b2c32d34758495268cf74d89d1460d4429bdfd065bb73b1c0306b970",
});
const OVERRIDES = ["OPENCLAW_CONFIG_PATH", "OPENCLAW_STATE_DIR", "OPENCLAW_HOME", "OPENCLAW_PROFILE",
  "OPENCLAW_GATEWAY_URL", "OPENCLAW_AGENT_DIR", "OPENCLAW_WORKSPACE_DIR", "NODE_OPTIONS", "NODE_PATH",
  "NODE_USE_ENV_PROXY", "NODE_EXTRA_CA_CERTS", "NODE_TLS_REJECT_UNAUTHORIZED"];

class ActivationError extends Error {
  constructor(code) { super(code); this.name = "ActivationError"; this.code = code; }
}
const stop = (code) => { throw new ActivationError(code); };
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const hash = (data) => createHash("sha256").update(data).digest("hex");
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;
const unchanged = (a, b) => sameFile(a.stat, b.stat) && a.stat.size === b.stat.size
  && a.stat.mtimeMs === b.stat.mtimeMs && a.stat.ctimeMs === b.stat.ctimeMs && a.data.equals(b.data);
const hasInclude = (value) => value && typeof value === "object"
  && Object.entries(value).some(([key, entry]) => key === "$include" || hasInclude(entry));

async function directory(path, uid) {
  const stat = await fs.lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid || (stat.mode & 0o022)
    || await fs.realpath(path) !== path) stop("unsafe_profile_directory");
}
async function snapshot(path, uid) {
  let handle;
  try {
    const first = await fs.lstat(path);
    if (!first.isFile() || first.isSymbolicLink() || first.uid !== uid || first.nlink !== 1
      || first.size > FILE_LIMIT) stop("unsafe_profile_file");
    handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const opened = await handle.stat();
    if (!sameFile(first, opened)) stop("profile_changed");
    const data = await handle.readFile();
    const stat = await handle.stat();
    if (data.length > FILE_LIMIT || opened.size !== stat.size || opened.mtimeMs !== stat.mtimeMs
      || opened.ctimeMs !== stat.ctimeMs || !sameFile(stat, await fs.lstat(path))) stop("profile_changed");
    return { data, stat };
  } finally { await handle?.close(); }
}
function jsonFile(file) {
  try { return JSON.parse(file.data.toString("utf8")); } catch { stop("invalid_profile_json"); }
}
function readSecrets(file, env, home) {
  if ((file.stat.mode & 0o777) !== 0o600) stop("private_env_mode_required");
  const text = file.data.toString("utf8");
  if (!Buffer.from(text).equals(file.data) || text.includes("\0")) stop("invalid_env_encoding");
  // Node parseEnv and OpenClaw's dotenv differ for escaped multiline quotes.
  if (/[`]|\\["']/.test(text)) stop("ambiguous_env_quoting");
  let parsed;
  try { parsed = parseEnv(text); } catch { stop("invalid_env_syntax"); }
  for (const source of [env, parsed]) {
    if (OVERRIDES.some((key) => source[key]) || (source.HOME && source.HOME !== home)) stop("environment_override_requires_review");
  }
  const get = (key, pattern) => {
    const candidate = new RegExp("^\\s*(?:export\\s+)?" + key + "\\b");
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => candidate.test(line));
    if (lines.length !== 1) stop("secret_assignment_requires_review");
    const match = new RegExp("^[ \\t]*(?:export[ \\t]+)?" + key
      + "[ \\t]*=[ \\t]*(?:\"([^\"\\r\\n]*)\"|'([^'\\r\\n]*)'|([^\\s#\"'\\r\\n]+))[ \\t]*(?:#[^\\r\\n]*)?$").exec(lines[0]);
    const value = match && (match[1] ?? match[2] ?? match[3]);
    if (typeof value !== "string" || value !== parsed[key] || !pattern.test(value)) stop("secret_assignment_requires_review");
    if (Object.hasOwn(env, key) && env[key] !== value) stop("shell_secret_conflict");
    return value;
  };
  const worker = get(WORKER_KEY, /^[0-9a-f]{64}$/);
  // Exact Add Bypass UI length observed on 2026-12-16; transport is broader.
  const bypass = get(BYPASS_KEY, /^[\x21-\x7e]{32}$/);
  if (/["'`\\]/.test(bypass) || bypass === worker) stop("secret_assignment_requires_review");
  return { worker, bypass };
}
function assertProfile(config, home) {
  if (!object(config) || hasInclude(config)) stop("unsupported_config_shape");
  const roster = config.agents?.entries;
  if (!object(roster) || Object.keys(roster).some((id) => !["main", AGENT].includes(id)) || config.agents?.list) stop("unexpected_agent_roster");
  const agent = roster[AGENT];
  const publicPath = join(home, ".ismile-ai-desk", "customer-desk-public");
  if (!object(agent) || agent.workspace !== publicPath || agent.workspaceFileMode !== "0600"
    || agent.sharedUserDir !== undefined || agent.runtime?.type !== "embedded"
    || agent.model?.primary !== MODEL || !equal(agent.model?.fallbacks, [])
    || agent.models?.[MODEL]?.agentRuntime?.id !== "openclaw" || !equal(agent.modelPolicy?.allow, [MODEL])
    || !equal(agent.tools?.deny, ["*"]) || !equal(agent.skills, [])
    || agent.memory?.search?.enabled !== false || agent.memory?.search?.rememberAcrossConversations !== false
    || !equal(agent.subagents?.allowAgents, []) || !equal(agent.subagents?.delegateToolsTo, [])
    || agent.newSessionPermissionMode !== "read-only" || agent.contextInjection !== "never"
    || agent.reasoningDefault !== "off" || agent.verboseDefault !== "off"
    || config.agents?.defaults?.workspace !== join(home, ".ismile-ai-desk", "operator-workspace")) stop("public_agent_requires_review");
  if (roster.main) {
    const path = roster.main.workspace;
    const inside = (base, target) => { const rest = relative(base, target); return !rest || (rest !== ".." && !rest.startsWith(".." + sep) && !isAbsolute(rest)); };
    if (typeof path !== "string" || !isAbsolute(path) || inside(path, publicPath) || inside(publicPath, path)) stop("workspace_overlap");
  }
  const pluginEnabled = config.plugins?.entries?.[PROFILE]?.enabled;
  const channel = config.channels?.[PROFILE];
  if (typeof pluginEnabled !== "boolean" || channel?.enabled !== pluginEnabled) stop("activation_state_requires_review");
  if (channel.endpoint !== ENDPOINT || channel.workerId !== "shop-imac-01" || channel.agentId !== AGENT) stop("preview_endpoint_requires_review");
  if (config.gateway?.mode !== undefined && config.gateway.mode !== "local") stop("gateway_mode_requires_review");
  if (pluginEnabled && config.gateway?.mode !== "local") stop("activation_state_requires_review");
  return pluginEnabled;
}
async function verifyFiles(root, expected, uid) {
  for (const [name, digest] of Object.entries(expected)) {
    if (hash((await snapshot(join(root, name), uid)).data) !== digest) stop("reviewed_files_changed");
  }
}
async function verifyPublic(root, uid) {
  await directory(root, uid);
  if (!equal((await fs.readdir(root)).sort(), [...Object.keys(PUBLIC_HASHES), ".ismile-public-workspace.json"].sort())) stop("public_workspace_requires_review");
  await verifyFiles(root, PUBLIC_HASHES, uid);
  const marker = jsonFile(await snapshot(join(root, ".ismile-public-workspace.json"), uid));
  if (marker.format !== 1 || !equal(marker.files, PUBLIC_HASHES)) stop("public_workspace_requires_review");
}
function comparable(config) {
  const copy = structuredClone(config);
  if (object(copy.meta)) {
    delete copy.meta.lastTouchedAt;
    delete copy.meta.lastTouchedVersion;
    if (!Object.keys(copy.meta).length) delete copy.meta;
  }
  return copy;
}
function expectedConfig(config) {
  const copy = structuredClone(config);
  copy.gateway = { ...copy.gateway, mode: "local" };
  copy.plugins.entries[PROFILE].enabled = true;
  copy.channels[PROFILE].enabled = true;
  return copy;
}

async function checkPreviewStatus(bypass, fetchImpl = globalThis.fetch) {
  let response, reader;
  try {
    response = await fetchImpl(STATUS_URL, { method: "GET", redirect: "error", credentials: "omit", cache: "no-store",
      headers: { accept: "application/json", "x-vercel-protection-bypass": bypass }, signal: AbortSignal.timeout(8000) });
    if (response.status !== 200 || response.redirected || response.url !== STATUS_URL
      || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") || "")) stop("preview_status_unconfirmed");
    const length = response.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || Number(length) > STATUS_LIMIT)) stop("preview_status_unconfirmed");
    reader = response.body?.getReader();
    if (!reader) stop("preview_status_unconfirmed");
    const chunks = []; let size = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > STATUS_LIMIT) stop("preview_status_unconfirmed");
      chunks.push(Buffer.from(chunk.value));
    }
    const state = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (state.ok !== true || state.available !== false || state.reason !== "worker_offline") stop("preview_not_ready_for_activation");
  } catch (error) {
    if (error instanceof ActivationError) throw error;
    stop("preview_status_unconfirmed");
  } finally { try { await reader?.cancel(); } catch { /* No diagnostics from a remote response. */ } }
}
function defaultRun(binary, args, options) {
  return spawnSync(binary, args, { ...options, shell: false, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 45000, maxBuffer: FILE_LIMIT });
}

async function activatePreview({ apply = false, homeDir = os.userInfo().homedir, platform = process.platform,
  uid = process.getuid?.(), env = process.env, run = defaultRun, fetchImpl = globalThis.fetch,
  beforeApply = async () => {},
} = {}) {
  if (!apply) stop("apply_required");
  if (platform !== "darwin") stop("run_on_the_shop_mac");
  if (!Number.isInteger(uid) || typeof homeDir !== "string" || resolve(homeDir) !== homeDir) stop("invalid_home");
  const home = homeDir, base = join(home, ".ismile-ai-desk"), profile = join(home, ".openclaw-" + PROFILE);
  const runtime = join(base, "runtime"), installed = join(profile, "extensions", PROFILE);
  const publicPath = join(base, "customer-desk-public"), configPath = join(profile, "openclaw.json"), envPath = join(profile, ".env");
  const dirs = [home, base, profile, runtime, join(runtime, "bin"), join(profile, "extensions"), installed, join(installed, "src"), join(base, "operator-workspace")];
  for (const path of dirs) await directory(path, uid);
  const binary = join(runtime, "bin", "openclaw");
  const target = await fs.realpath(binary);
  const tail = relative(runtime, target);
  const targetStat = await fs.lstat(target);
  if (!tail || tail === ".." || tail.startsWith(".." + sep) || isAbsolute(tail)
    || !targetStat.isFile() || targetStat.uid !== uid || !(targetStat.mode & 0o100) || (targetStat.mode & 0o022)) stop("private_runtime_requires_review");
  const original = await snapshot(configPath, uid), originalEnv = await snapshot(envPath, uid);
  const config = jsonFile(original);
  const alreadyEnabled = assertProfile(config, home);
  const secrets = readSecrets(originalEnv, env, home);
  await verifyFiles(installed, RUNTIME_HASHES, uid);
  await verifyPublic(publicPath, uid);
  const childEnv = { ...env, PATH: join(runtime, "tools", "node", "bin") + ":" + join(runtime, "bin") + ":/usr/bin:/bin:/usr/sbin:/sbin" };
  const execute = (args, phase) => {
    let result;
    try { result = run(binary, ["--profile", PROFILE, ...args], { cwd: profile, env: childEnv }); } catch { stop(phase + "_unconfirmed"); }
    if (result?.status !== 0 || result.error || result.signal || typeof result.stdout !== "string" || Buffer.byteLength(result.stdout) > FILE_LIMIT) stop(phase + "_unconfirmed");
    return result.stdout;
  };
  const json = (args, phase) => {
    const output = execute(args, phase);
    try { return JSON.parse(output.trim()); } catch { stop(phase + "_unconfirmed"); }
  };
  const validate = () => {
    const result = json(["config", "validate", "--json"], "config_validation");
    if (result.valid !== true || result.path !== configPath) stop("config_validation_unconfirmed");
  };
  const stopped = () => {
    const state = json(["gateway", "status", "--no-probe", "--json"], "gateway_inspection");
    if (state.service?.loaded !== false || !["stopped", "unknown"].includes(state.service?.runtime?.status)
      || state.port?.status !== "free" || (state.port.listeners?.length ?? 0) !== 0) stop("gateway_must_be_stopped");
  };
  const checkUnchanged = async () => {
    for (const path of dirs) await directory(path, uid);
    if (!unchanged(originalEnv, await snapshot(envPath, uid))) stop("env_changed");
    if (!unchanged(original, await snapshot(configPath, uid))) stop("config_changed");
    await verifyFiles(installed, RUNTIME_HASHES, uid);
    await verifyPublic(publicPath, uid);
  };
  const lockPath = join(profile, ".env.ismile-worker-key.lock");
  let lock, temp;
  try {
    try { lock = await fs.open(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); }
    catch (error) { if (error.code === "EEXIST") stop("setup_locked"); throw error; }
    const lockStat = await lock.stat();
    try {
      await checkUnchanged();
      await checkPreviewStatus(secrets.bypass, fetchImpl);
      if (!/^OpenClaw 2026\.12\.12(?: \(7ee53db\))?$/.test(execute(["--version"], "version_check").trim())) stop("installed_version_requires_review");
      if (json(["config", "file", "--json"], "config_location").path !== configPath) stop("unexpected_profile_path");
      validate(); stopped();
      temp = await fs.mkdtemp(join(profile, ".preview-activation-"));
      await fs.chmod(temp, 0o700);
      const patchPath = join(temp, "patch.json");
      await fs.writeFile(patchPath, JSON.stringify(PATCH) + "\n", { flag: "wx", mode: 0o600 });
      const dry = json(["config", "patch", "--file", patchPath, "--dry-run", "--json"], "config_patch_preview");
      if (dry.ok !== true || dry.configPath !== configPath || dry.checks?.schema !== true
        || dry.checks?.resolvability !== true || dry.checks?.resolvabilityComplete !== true
        || dry.skippedExecRefs !== 0) stop("config_patch_preview_incomplete");
      await beforeApply();
      await checkUnchanged(); stopped();
      if (!alreadyEnabled) execute(["config", "patch", "--file", patchPath], "config_patch");
      const saved = jsonFile(await snapshot(configPath, uid));
      if (!assertProfile(saved, home) || !equal(comparable(saved), comparable(expectedConfig(config)))) stop("saved_config_requires_review");
      if (!unchanged(originalEnv, await snapshot(envPath, uid))) stop("env_changed");
      await verifyPublic(publicPath, uid);
      await verifyFiles(installed, RUNTIME_HASHES, uid);
      validate();
      return { reused: alreadyEnabled, gatewayStarted: false };
    } finally {
      if (temp) await fs.rm(temp, { recursive: true, force: true });
      await lock.close(); lock = null;
      const current = await fs.lstat(lockPath).catch(() => null);
      if (current && sameFile(lockStat, current)) await fs.unlink(lockPath);
    }
  } finally { await lock?.close(); }
}

async function runCli({ args = process.argv.slice(2), write = (text) => process.stdout.write(text), options = {} } = {}) {
  try {
    if (args.length !== 1 || args[0] !== "--apply") stop("apply_required");
    const result = await activatePreview({ ...options, apply: true });
    write("AI_DESK_PREVIEW_ACTIVATION_READY: " + (result.reused ? "reused" : "saved")
      + "; preview_status=worker_offline; gateway.mode=local; plugin=enabled; channel=enabled; gateway_started=false.\n");
    return 0;
  } catch (error) {
    write("AI_DESK_PREVIEW_ACTIVATION_STOPPED: " + (error instanceof ActivationError ? error.code : "local_activation_unconfirmed") + ".\n");
    return 1;
  }
}
module.exports = { activatePreview, checkPreviewStatus, runCli, ActivationError, PATCH, STATUS_URL, ENDPOINT, RUNTIME_HASHES, PUBLIC_HASHES };
if (require.main === module) runCli().then((code) => { process.exitCode = code; });
