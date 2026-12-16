#!/usr/bin/env node
"use strict";

// Standalone preparation only: no network, OpenClaw process or configuration
// write. Clipboard access occurs after acknowledgement on the controlling TTY.
const fs = require("node:fs/promises");
const nativeFs = require("node:fs");
const { constants } = nativeFs;
const { spawnSync } = require("node:child_process");
const { parseEnv } = require("node:util");
const { ReadStream } = require("node:tty");
const os = require("node:os");
const { join, resolve } = require("node:path");

const PROFILE = "ismile-ai-desk";
const WORKER_KEY = "ASSISTANT_CHAT_WORKER_TOKEN";
const BYPASS_KEY = "ASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS";
const PREVIEW_ENDPOINT = "https://ice-smile-homepage-git-codex-ai-assista-a5a45a-hwany-s-projects.vercel.app/api/assistant-chat/worker";
const LIMIT = 1024 * 1024;
class PreviewAccessSetupError extends Error {
  constructor(code) { super(code); this.name = "PreviewAccessSetupError"; this.code = code; }
}
const stop = (code) => { throw new PreviewAccessSetupError(code); };
const object = (v) => v && typeof v === "object" && !Array.isArray(v);
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;
const unchanged = (a, b) => sameFile(a.stat, b.stat) && a.stat.size === b.stat.size
  && a.stat.mtimeMs === b.stat.mtimeMs && a.stat.ctimeMs === b.stat.ctimeMs && a.data.equals(b.data);
const label = (value, allowed) => value === undefined ? "not_set" : allowed.includes(value) ? value : "requires_review";

async function directory(path, uid) {
  const stat = await fs.lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid || (stat.mode & 0o022)) stop("unsafe_profile_directory");
}
function ownedFile(stat, uid) {
  if (!stat.isFile() || stat.uid !== uid || stat.nlink !== 1) stop("unsafe_profile_file");
  if (stat.size > LIMIT) stop("profile_file_too_large");
}
async function snapshot(path, uid) {
  let handle;
  try {
    const before = await fs.lstat(path);
    if (before.isSymbolicLink()) stop("symlink_refused");
    ownedFile(before, uid);
    handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const first = await handle.stat();
    ownedFile(first, uid);
    if (!sameFile(before, first)) stop("profile_changed");
    const data = await handle.readFile();
    const stat = await handle.stat();
    if (data.length > LIMIT || first.size !== stat.size || first.mtimeMs !== stat.mtimeMs
      || first.ctimeMs !== stat.ctimeMs || !sameFile(stat, await fs.lstat(path))) stop("profile_changed");
    return { data, stat };
  } finally { await handle?.close(); }
}
function textOf(data) {
  const text = data.toString("utf8");
  if (!Buffer.from(text).equals(data) || text.includes("\0")) stop("invalid_env_encoding");
  return text;
}
function assignment(text, key) {
  if (/[`]|\\["']/.test(text)) stop("ambiguous_env_quoting");
  let parsed;
  try { parsed = parseEnv(text); } catch { stop("invalid_env_syntax"); }
  const candidate = new RegExp("^\\s*(?:export\\s+)?" + key + "\\b");
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => candidate.test(line));
  if (lines.length > 1) stop("duplicate_env_assignment");
  const actual = Object.hasOwn(parsed, key) ? parsed[key] : null;
  if (!lines.length) {
    if (actual !== null) stop("ambiguous_env_assignment");
    return null;
  }
  const pattern = new RegExp("^[ \\t]*(?:export[ \\t]+)?" + key
    + "[ \\t]*=[ \\t]*(?:\"([^\"\\r\\n]*)\"|'([^'\\r\\n]*)'|([^\\s#\"'\\r\\n]+))[ \\t]*(?:#[^\\r\\n]*)?$");
  const match = pattern.exec(lines[0]);
  if (!match) stop("invalid_env_assignment");
  const value = match[1] ?? match[2] ?? match[3];
  if (value !== actual) stop("ambiguous_env_assignment");
  return value;
}
function validateBypass(value, worker) {
  if (value === worker) stop("worker_key_is_not_preview_access");
  // This approved Vercel Add Bypass UI requires exactly 32 characters (observed 2026-12-16).
  if (typeof value !== "string" || !/^[\x21-\x7e]{32}$/.test(value)) stop("invalid_preview_access");
  if (/["'`\\]/.test(value)) stop("ambiguous_preview_access_quoting");
  if (/^(?:https?:\/\/|#!|\$[({]|\/(?:Users|usr|bin|tmp)\/|--apply$)/i.test(value)
    || /^(?:curl|wget|node|npm|npx|bash|zsh|sh|python3?|export|echo|pbpaste|pbcopy|ls|pwd)(?:$|[;|&<>()])/i.test(value)
    || /^(?:ASSISTANT_CHAT_WORKER_TOKEN|ASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS)=/.test(value)) stop("clipboard_contains_command");
  return value;
}

function openControllingTty() {
  const fd = nativeFs.openSync("/dev/tty", "r+");
  try {
    const input = new ReadStream(fd);
    return { input, write: (text) => nativeFs.writeSync(fd, text) };
  } catch (error) { nativeFs.closeSync(fd); throw error; }
}

function confirmClipboardReady({ openTty = openControllingTty, signals = process } = {}) {
  return new Promise((resolvePromise, reject) => {
    let terminal, input, previousRaw = false, settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      input?.removeListener("data", onData);
      input?.removeListener("error", onError);
      input?.removeListener("end", onCancel);
      input?.removeListener("close", onCancel);
      signals.removeListener("SIGINT", onCancel);
      signals.removeListener("SIGTERM", onCancel);
      try { if (input) input.setRawMode(previousRaw); } catch { code = "terminal_restore_failed"; }
      try { terminal?.write("\r\n"); } catch { /* No native diagnostics. */ }
      input?.pause();
      input?.destroy();
      if (code) reject(new PreviewAccessSetupError(code)); else resolvePromise();
    };
    const onCancel = () => finish("confirmation_cancelled");
    const onError = () => finish("terminal_unavailable");
    const onData = (data) => {
      const bytes = Buffer.from(data);
      const enter = (bytes.length === 1 && (bytes[0] === 13 || bytes[0] === 10))
        || (bytes.length === 2 && bytes[0] === 13 && bytes[1] === 10);
      finish(enter ? null : "confirmation_cancelled");
    };
    try {
      terminal = openTty(); input = terminal.input;
      if (input.isTTY !== true || typeof input.setRawMode !== "function") stop("terminal_unavailable");
      previousRaw = Boolean(input.isRaw);
      input.setRawMode(true);
      input.on("data", onData);
      input.once("error", onError);
      input.once("end", onCancel);
      input.once("close", onCancel);
      signals.once("SIGINT", onCancel);
      signals.once("SIGTERM", onCancel);
      terminal.write("\r\nVercel에서 방금 만든 Automation Bypass Secret을 복사한 뒤, 이 창에서 Enter만 누르세요.\r\n키를 이 창에 붙여넣지 마세요. 다른 키를 누르면 취소됩니다.\r\n");
      input.resume();
    } catch { finish("terminal_unavailable"); }
  });
}

function readClipboard(run = spawnSync) {
  const result = run("/usr/bin/pbpaste", [], {
    shell: false, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000, maxBuffer: 8192,
  });
  if (result?.status !== 0 || result.error || typeof result.stdout !== "string") stop("clipboard_unavailable");
  return result.stdout;
}

async function preparePreviewAccess({
  apply = false, platform = process.platform, homeDir = os.userInfo().homedir,
  uid = process.getuid?.(), env = process.env,
  confirm = confirmClipboardReady, clipboard = readClipboard, beforePersist = async () => {},
} = {}) {
  if (!apply) stop("apply_required");
  if (platform !== "darwin") stop("run_on_the_shop_mac");
  if (!Number.isInteger(uid) || typeof homeDir !== "string" || resolve(homeDir) !== homeDir) stop("invalid_home");
  const profile = join(homeDir, ".openclaw-" + PROFILE);
  const extensions = join(profile, "extensions");
  const installed = join(extensions, PROFILE);
  const directories = [homeDir, profile, extensions, installed];
  for (const path of directories) await directory(path, uid);
  if (await fs.realpath(homeDir) !== homeDir) stop("symlink_refused");
  const configPath = join(profile, "openclaw.json");
  const packagePath = join(installed, "package.json");
  const envPath = join(profile, ".env");
  const configFile = await snapshot(configPath, uid);
  const packageFile = await snapshot(packagePath, uid);
  const original = await snapshot(envPath, uid);
  let config, pkg;
  try { config = JSON.parse(configFile.data.toString("utf8")); pkg = JSON.parse(packageFile.data.toString("utf8")); }
  catch { stop("invalid_profile_json"); }
  if (!object(config.agents?.entries?.["customer-desk"])) stop("customer_agent_missing");
  const channel = config.channels?.[PROFILE];
  if (config.plugins?.entries?.[PROFILE]?.enabled !== false || channel?.enabled !== false) stop("ai_desk_must_be_disabled");
  if (channel.endpoint !== PREVIEW_ENDPOINT || channel.agentId !== "customer-desk"
    || channel.workerId !== "shop-imac-01") stop("preview_endpoint_requires_review");
  if (pkg.name !== "@ismileagain/openclaw-ai-desk" || pkg.version !== "0.1.2") stop("installed_package_requires_review");
  const text = textOf(original.data);
  const worker = assignment(text, WORKER_KEY);
  if (typeof worker !== "string" || !/^[0-9a-f]{64}$/.test(worker)) stop("worker_key_required");
  if (Object.hasOwn(env, WORKER_KEY) && env[WORKER_KEY] !== worker) stop("shell_worker_key_conflict");
  const existing = assignment(text, BYPASS_KEY);
  if (existing !== null) validateBypass(existing, worker);

  await confirm();
  let copied;
  try { copied = await clipboard(); } catch { stop("clipboard_unavailable"); }
  const value = validateBypass(copied, worker);
  if (Object.hasOwn(env, BYPASS_KEY) && env[BYPASS_KEY] !== value) stop("shell_preview_access_conflict");
  if (existing !== null && existing !== value) stop("existing_preview_access_requires_review");
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const addition = existing === null ? (text && !text.endsWith("\n") ? newline : "") + BYPASS_KEY + '="' + value + '"' + newline : "";
  const expected = Buffer.concat([original.data, Buffer.from(addition)]);
  if (assignment(textOf(expected), WORKER_KEY) !== worker || assignment(textOf(expected), BYPASS_KEY) !== value) stop("ambiguous_env_assignment");

  // Share the exact worker-key helper lock; neither helper replaces .env.
  const lockPath = join(profile, ".env.ismile-worker-key.lock");
  let lock;
  try {
    try { lock = await fs.open(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); }
    catch (error) { if (error.code === "EEXIST") stop("setup_locked"); throw error; }
    const lockStat = await lock.stat();
    try {
      await beforePersist();
      for (const path of directories) await directory(path, uid);
      if (!unchanged(configFile, await snapshot(configPath, uid)) || !unchanged(packageFile, await snapshot(packagePath, uid))) stop("profile_changed");
      const current = await snapshot(envPath, uid);
      if (!unchanged(original, current)) stop("env_changed");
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
      const saved = await snapshot(envPath, uid);
      if (!saved.data.equals(expected) || (saved.stat.mode & 0o777) !== 0o600
        || assignment(textOf(saved.data), WORKER_KEY) !== worker
        || assignment(textOf(saved.data), BYPASS_KEY) !== value) stop("env_save_unconfirmed");
      return { reused: existing !== null,
        gatewayMode: label(config.gateway?.mode, ["local", "remote"]),
        gatewayAuthMode: label(config.gateway?.auth?.mode, ["token", "password", "none", "trusted-proxy"]) };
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
    const result = await preparePreviewAccess({ ...options, apply: true });
    write("AI_DESK_PREVIEW_ACCESS_READY: " + (result.reused ? "reused" : "saved")
      + "; worker_key=present; plugin=disabled; channel=disabled; gateway.mode=" + result.gatewayMode
      + "; gateway.auth.mode=" + result.gatewayAuthMode + ".\n");
    return 0;
  } catch (error) {
    write("AI_DESK_PREVIEW_ACCESS_STOPPED: " + (error instanceof PreviewAccessSetupError ? error.code : "file_operation_failed") + ".\n");
    return 1;
  }
}
module.exports = { preparePreviewAccess, confirmClipboardReady, readClipboard, runCli, PreviewAccessSetupError, WORKER_KEY, BYPASS_KEY, PREVIEW_ENDPOINT };
if (require.main === module) runCli().then((code) => { process.exitCode = code; });
