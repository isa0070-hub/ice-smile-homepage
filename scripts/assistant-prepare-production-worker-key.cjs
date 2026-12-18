#!/usr/bin/env node
"use strict";

// Safe preparation only. Does not touch the active Preview OpenClaw profile,
// change a Gateway, create a worker process or enable Production web traffic.
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const { randomBytes } = require("node:crypto");
const { join, resolve } = require("node:path");
const { homedir } = require("node:os");
const { spawnSync } = require("node:child_process");

class KeyError extends Error {
  constructor(code) { super(code); this.code = code; }
}
function stop(code) { throw new KeyError(code); }
const HEX = /^[0-9a-f]{64}$/;
async function inspectDir(path, uid) {
  let stat;
  try { stat=await fs.lstat(path); } catch { stop("directory_missing"); }
  if (!stat.isDirectory() || stat.isSymbolicLink() ||
      stat.uid!==uid || (stat.mode & 0o022)!==0) stop("unsafe_directory");
  return stat;
}
async function readExisting(path, uid) {
  let stat;
  try { stat=await fs.lstat(path); }
  catch(e) {
    if(e.code==="ENOENT")return null;
    throw e;
  }
  if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==uid||
      stat.nlink!==1||(stat.mode&0o777)!==0o600||stat.size!==64)
    stop("unsafe_existing_key");
  const f=await fs.open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try {
    const inside=await f.stat();
    if(inside.ino!==stat.ino || inside.dev!==stat.dev ||
        inside.size!==64) stop("key_changed");
    const content=await f.readFile({encoding:"utf8"});
    if(!HEX.test(content)) stop("invalid_existing_key");
    return content;
  } finally { await f.close(); }
}
function toClipboard(secret) {
  const result=spawnSync("/usr/bin/pbcopy",[],{
    input:secret,shell:false,stdio:["pipe","ignore","ignore"],timeout:5000
  });
  return result.status===0 && !result.error;
}
async function prepareProductionKey({
  apply=false,platform=process.platform,home=homedir(),uid=process.getuid?.(),
  random=randomBytes,clipboard=toClipboard
}={}) {
  if(platform!=="darwin") stop("shop_mac_required");
  if(typeof home!=="string" || resolve(home)!==home || !Number.isInteger(uid))
    stop("invalid_home");
  const root=join(home,".ismile-ai-desk");
  await inspectDir(home,uid);
  await inspectDir(root,uid);
  const directory=join(root,"production");
  const target=join(directory,"worker-token");
  let present=null;
  try { present=await fs.lstat(directory); }
  catch(e) { if(e.code!=="ENOENT")throw e; }
  if(present && (!present.isDirectory() || present.isSymbolicLink() ||
      present.uid!==uid || (present.mode&0o077)!==0))
    stop("unsafe_production_directory");
  if(!apply) {
    const existing=present?await readExisting(target,uid):null;
    return {status:existing?"existing":"not_prepared",clipboard:false};
  }
  if(!present) {
    await fs.mkdir(directory,{mode:0o700});
  }
  await inspectDir(directory,uid);
  const finalDir=await fs.lstat(directory);
  if((finalDir.mode&0o077)!==0)stop("unsafe_production_directory");
  let secret=await readExisting(target,uid);
  const reused=Boolean(secret);
  if(!secret) {
    secret=random(32).toString("hex");
    if(!HEX.test(secret)) stop("entropy_unavailable");
    let f;
    try {
      f=await fs.open(target,constants.O_WRONLY|constants.O_CREAT|
        constants.O_EXCL|constants.O_NOFOLLOW,0o600);
      await f.chmod(0o600);
      await f.writeFile(secret,{encoding:"utf8"});
      await f.sync();
    } catch(e) {
      if(e?.code==="EEXIST")stop("key_created_concurrently");
      throw e;
    } finally { await f?.close(); }
    if(await readExisting(target,uid)!==secret)stop("key_write_unconfirmed");
  }
  let copied=false;
  try {copied=await clipboard(secret)===true;}catch{/* No secret on stdout. */}
  return {status:reused?"reused":"created",clipboard:copied};
}
async function main() {
  const args=process.argv.slice(2);
  if(args.length!==1 || !["--apply","--check"].includes(args[0])) {
    process.stderr.write("AI_DESK_PRODUCTION_KEY_STOPPED: use_--apply_or_--check\n");
    process.exitCode=2;return;
  }
  try {
    const result=await prepareProductionKey({apply:args[0]==="--apply"});
    process.stdout.write("AI_DESK_PRODUCTION_KEY_"+(args[0]==="--check"?"CHECK":"READY")
      +": "+result.status+"; clipboard="+(result.clipboard?"copied":"not_copied")
      +"; preview=untouched; production_worker=not_started.\n");
  }catch(e){
    process.stderr.write("AI_DESK_PRODUCTION_KEY_STOPPED: "
      +(e instanceof KeyError?e.code:"file_operation_failed")+".\n");
    process.exitCode=1;
  }
}
if(require.main===module)void main();
module.exports={prepareProductionKey,KeyError};
