#!/usr/bin/env node
"use strict";

// Prepare only the disabled AI Desk profile's worker key. No OpenClaw command,
// network request, model invocation, Gateway start or configuration write.
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const { randomBytes, randomUUID } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { parseEnv } = require("node:util");
const os = require("node:os");
const { join, resolve } = require("node:path");

const PROFILE = "ismile-ai-desk";
const PLUGIN = "ismile-ai-desk";
const KEY = "ASSISTANT_CHAT_WORKER_TOKEN";
const TOKEN = /^[0-9a-f]{64}$/;
const LIMIT = 1024 * 1024;

class WorkerKeySetupError extends Error {
  constructor(code) { super(code); this.name = "WorkerKeySetupError"; this.code = code; }
}
const stop = (code) => { throw new WorkerKeySetupError(code); };
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;
const sameSnapshot = (a, b) => sameFile(a.stat, b.stat)
  && a.stat.size === b.stat.size && a.stat.mtimeMs === b.stat.mtimeMs
  && a.stat.ctimeMs === b.stat.ctimeMs && a.data.equals(b.data);

async function directory(path, uid) {
  const stat = await fs.lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid || (stat.mode & 0o022)) stop("unsafe_profile_directory");
  return stat;
}

function ownedFile(stat, uid) {
  if (!stat.isFile() || stat.uid !== uid || stat.nlink !== 1) stop("unsafe_profile_file");
  if (stat.size > LIMIT) stop("profile_file_too_large");
}

async function snapshot(path, uid, optional = false) {
  let handle;
  let observed = false;
  try {
    const before = await fs.lstat(path);
    observed = true;
    if (before.isSymbolicLink()) stop("symlink_refused");
    ownedFile(before, uid);
    handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await handle.stat();
    ownedFile(stat, uid);
    if (!sameFile(before, stat)) stop("profile_changed");
    const data = await handle.readFile();
    const after = await handle.stat();
    if (data.length > LIMIT || stat.size !== after.size || stat.mtimeMs !== after.mtimeMs
      || stat.ctimeMs !== after.ctimeMs) stop("profile_changed");
    if (!sameFile(after, await fs.lstat(path))) stop("profile_changed");
    return { stat: after, data };
  } catch (error) {
    if (optional && error.code === "ENOENT" && !observed) return null;
    if (error.code === "ENOENT" && observed) stop("profile_changed");
    throw error;
  } finally { await handle?.close(); }
}

function decode(data) {
  const text = data.toString("utf8");
  if (!Buffer.from(text).equals(data) || text.includes("\0")) stop("invalid_env_encoding");
  return text;
}

function readToken(text) {
  // Node and OpenClaw's dotenv parser can disagree about escaped delimiters
  // and backtick quoting. Refuse these forms rather than copy a key that the
  // actual runtime could treat as part of another variable's multiline value.
  if (/[`]|\\["']/.test(text)) stop("ambiguous_env_quoting");
  let parsed;
  try { parsed = parseEnv(text); } catch { stop("invalid_env_syntax"); }
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/)
    .filter((line) => /^\s*(?:export\s+)?ASSISTANT_CHAT_WORKER_TOKEN\b/.test(line));
  if (lines.length > 1) stop("duplicate_worker_key");
  const loaded = Object.hasOwn(parsed, KEY) ? parsed[KEY] : null;
  if (!lines.length) {
    if (loaded !== null) stop("ambiguous_env_assignment");
    return null;
  }
  const match = /^[ \t]*(?:export[ \t]+)?ASSISTANT_CHAT_WORKER_TOKEN[ \t]*=[ \t]*(?:([0-9a-f]{64})|"([0-9a-f]{64})"|'([0-9a-f]{64})')[ \t]*(?:#[^\r\n]*)?$/.exec(lines[0]);
  if (!match) stop("invalid_worker_key");
  const token = match[1] || match[2] || match[3];
  // A matching physical line inside another variable's multiline quoted value
  // is not an assignment. Validate the actual dotenv result without logging it.
  if (loaded !== token) stop("ambiguous_env_assignment");
  return token;
}

function modeLabel(value, allowed) {
  return value === undefined ? "not_set" : allowed.includes(value) ? value : "requires_review";
}

function copyToClipboard(token, run = spawnSync) {
  const result = run("/usr/bin/pbcopy", [], {
    input: token, shell: false, stdio: ["pipe", "ignore", "ignore"], timeout: 5000,
  });
  return result?.status === 0 && !result.error;
}

async function prepareWorkerKey({
  apply = false, platform = process.platform, homeDir = os.userInfo().homedir,
  uid = process.getuid?.(), env = process.env, random = randomBytes,
  clipboard = copyToClipboard, beforePersist = async () => {},
} = {}) {
  if (!apply) stop("apply_required");
  if (platform !== "darwin") stop("run_on_the_shop_mac");
  if (!Number.isInteger(uid) || typeof homeDir !== "string" || resolve(homeDir) !== homeDir) stop("invalid_home");
  const profile = join(homeDir, ".openclaw-" + PROFILE);
  const extensions = join(profile, "extensions");
  const installed = join(extensions, PLUGIN);
  for (const path of [homeDir, profile, extensions, installed]) await directory(path, uid);
  if (await fs.realpath(homeDir) !== homeDir) stop("symlink_refused");

  const configPath = join(profile, "openclaw.json");
  const packagePath = join(installed, "package.json");
  const configFile = await snapshot(configPath, uid);
  const packageFile = await snapshot(packagePath, uid);
  let config, pkg;
  try {
    config = JSON.parse(configFile.data.toString("utf8"));
    pkg = JSON.parse(packageFile.data.toString("utf8"));
  } catch { stop("invalid_profile_json"); }
  if (!object(config.agents?.entries?.["customer-desk"])) stop("customer_agent_missing");
  if (config.plugins?.entries?.[PLUGIN]?.enabled !== false
    || config.channels?.[PLUGIN]?.enabled !== false) stop("ai_desk_must_be_disabled");
  if (pkg.name !== "@ismileagain/openclaw-ai-desk" || pkg.version !== "0.1.2") stop("installed_package_requires_review");

  const envPath = join(profile, ".env");
  const lockPath = join(profile, ".env.ismile-worker-key.lock");
  let lock;
  try {
    try { lock = await fs.open(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); }
    catch (error) { if (error.code === "EEXIST") stop("setup_locked"); throw error; }
    const lockStat = await lock.stat();
    try {
      const original = await snapshot(envPath, uid, true);
      const text = original ? decode(original.data) : "";
      const existing = readToken(text);
      if (Object.hasOwn(env, KEY) && (!existing || env[KEY] !== existing)) stop("shell_worker_key_conflict");
      const token = existing || random(32).toString("hex");
      if (!TOKEN.test(token)) stop("key_generation_failed");
      const newline = text.includes("\r\n") ? "\r\n" : "\n";
      const addition = existing ? "" : (text && !text.endsWith("\n") ? newline : "") + KEY + "=" + token + newline;
      const expected = Buffer.concat([original?.data || Buffer.alloc(0), Buffer.from(addition)]);
      if (readToken(decode(expected)) !== token) stop("ambiguous_env_assignment");

      await beforePersist();
      for (const path of [homeDir, profile, extensions, installed]) await directory(path, uid);
      if (!sameSnapshot(configFile, await snapshot(configPath, uid))
        || !sameSnapshot(packageFile, await snapshot(packagePath, uid))) stop("profile_changed");
      const current = await snapshot(envPath, uid, true);
      if (original ? !current || !sameSnapshot(original, current) : current !== null) stop("env_changed");

      if (!original) {
        // link() publishes the complete file without replacing a concurrent file.
        const temporary = join(profile, ".env.ismile-worker-key-" + randomUUID() + ".tmp");
        let staged;
        try {
          staged = await fs.open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
          await staged.chmod(0o600);
          await staged.writeFile(expected);
          await staged.sync();
          await staged.close(); staged = null;
          try { await fs.link(temporary, envPath); }
          catch (error) { if (error.code === "EEXIST") stop("env_changed"); throw error; }
        } finally { await staged?.close(); await fs.unlink(temporary).catch(() => {}); }
      } else {
        // A single append never replaces other settings or a concurrent edit.
        const handle = await fs.open(envPath, constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW);
        try {
          const stat = await handle.stat();
          ownedFile(stat, uid);
          if (!sameFile(stat, current.stat) || stat.size !== current.stat.size
            || stat.mtimeMs !== current.stat.mtimeMs || stat.ctimeMs !== current.stat.ctimeMs) stop("env_changed");
          await handle.chmod(0o600);
          if (addition) {
            const data = Buffer.from(addition);
            if ((await handle.write(data)).bytesWritten !== data.length) stop("env_save_unconfirmed");
          }
          await handle.sync();
        } finally { await handle.close(); }
      }
      const saved = await snapshot(envPath, uid);
      if (!saved.data.equals(expected) || (saved.stat.mode & 0o777) !== 0o600
        || readToken(decode(saved.data)) !== token) stop("env_save_unconfirmed");
      let copied = false;
      try { copied = await clipboard(token) === true; } catch { /* Never echo clipboard diagnostics. */ }
      return {
        state: copied ? "ready" : "saved_clipboard_unavailable", copied, reused: Boolean(existing),
        gatewayMode: modeLabel(config.gateway?.mode, ["local", "remote"]),
        gatewayAuthMode: modeLabel(config.gateway?.auth?.mode, ["token", "password", "none", "trusted-proxy"]),
      };
    } finally {
      await lock.close(); lock = null;
      const currentLock = await fs.lstat(lockPath).catch(() => null);
      if (currentLock && sameFile(lockStat, currentLock)) await fs.unlink(lockPath);
    }
  } finally { await lock?.close(); }
}

async function runCli({ args = process.argv.slice(2), write = (text) => process.stdout.write(text), options = {} } = {}) {
  try {
    if (args.length !== 1 || args[0] !== "--apply") stop("apply_required");
    const result = await prepareWorkerKey({ ...options, apply: true });
    if (!result.copied) { write("AI_DESK_WORKER_KEY_SAVED: clipboard_unavailable; rerun to copy the same key.\n"); return 2; }
    write("AI_DESK_WORKER_KEY_READY: copied; key=" + (result.reused ? "reused" : "created")
      + "; gateway.mode=" + result.gatewayMode + "; gateway.auth.mode=" + result.gatewayAuthMode + ".\n");
    return 0;
  } catch (error) {
    write("AI_DESK_WORKER_KEY_STOPPED: " + (error instanceof WorkerKeySetupError ? error.code : "file_operation_failed") + ".\n");
    return 1;
  }
}

module.exports = { prepareWorkerKey, runCli, copyToClipboard, WorkerKeySetupError, PROFILE, KEY };
if (require.main === module) runCli().then((code) => { process.exitCode = code; });
