#!/usr/bin/env node
"use strict";

// Read-only check for preparing a SECOND OpenClaw profile on the shop Mac.
// Never starts a worker, installs a gateway, edits a credential or copies auth.
const fs = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { homedir } = require("node:os");
const { parseEnv } = require("node:util");

const PREVIEW_PROFILE = "ismile-ai-desk";
const PRODUCTION_PROFILE = "ismile-ai-desk-prod";
const PREVIEW_ENDPOINT =
 "https://ice-smile-homepage-git-codex-ai-assista-a5a45a-hwany-s-projects.vercel.app/api/assistant-chat/worker";
const PROD_ENDPOINT = "https://www.ismileagain.co.kr/api/assistant-chat/worker";
const PRODUCTION_PORT = 21889;
const KEY_RE = /^[0-9a-f]{64}$/;

class PreflightError extends Error {
 constructor(code) { super(code); this.code=code; }
}
const reject=(code)=>{throw new PreflightError(code);};
async function safeFile(path,uid,{mode=0o600,limit=1024*1024}={}) {
 let stat;
 try{stat=await fs.lstat(path);}catch(e){if(e.code==="ENOENT")reject("required_file_missing");throw e;}
 if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==uid||
   stat.nlink!==1||stat.size>limit||(stat.mode&0o777)!==mode)reject("unsafe_file");
 const fd=await fs.open(path,"r");
 try{
   const actual=await fd.stat();
   if(stat.ino!==actual.ino||stat.dev!==actual.dev||
      stat.size!==actual.size||stat.mtimeMs!==actual.mtimeMs)
     reject("file_changed");
   return await fd.readFile({encoding:"utf8"});
 }finally{await fd.close();}
}
async function checkProductionProfile({
 home=homedir(),uid=process.getuid?.(),platform=process.platform
}={}) {
 if(platform!=="darwin")reject("shop_mac_required");
 if(typeof home!=="string"||resolve(home)!==home||!Number.isInteger(uid))
   reject("invalid_home");
 const preview=join(home,".openclaw-"+PREVIEW_PROFILE);
 const prod=join(home,".openclaw-"+PRODUCTION_PROFILE);
 const prodKey=join(home,".ismile-ai-desk","production","worker-token");
 const previewCfg=JSON.parse(await safeFile(join(preview,"openclaw.json"),uid));
 const previewEnv=parseEnv(await safeFile(join(preview,".env"),uid));
 const secret=await safeFile(prodKey,uid,{limit:64});
 if(!KEY_RE.test(secret))reject("invalid_production_key");
 const previewKey=previewEnv.ASSISTANT_CHAT_WORKER_TOKEN;
 if(!KEY_RE.test(previewKey||""))reject("preview_worker_key_missing");
 if(secret===previewKey)reject("keys_not_isolated");
 const channel=previewCfg.channels?.["ismile-ai-desk"];
 if(channel?.enabled!==true || channel.endpoint!==PREVIEW_ENDPOINT ||
   channel.workerId!=="shop-imac-01" ||channel.agentId!=="customer-desk")
    reject("preview_settings_require_review");
 if(previewCfg.plugins?.entries?.["ismile-ai-desk"]?.enabled!==true)
    reject("preview_plugin_not_enabled");
 const agent=previewCfg.agents?.entries?.["customer-desk"];
 if(!agent || agent.tools?.deny?.length!==1 || agent.tools.deny[0]!=="*" ||
   agent.skills?.length!==0 || agent.memory?.search?.enabled!==false)
   reject("preview_agent_restrictions_require_review");
 let prodExists=false;
 try{
   const st=await fs.lstat(prod);
   if(!st.isDirectory()||st.isSymbolicLink()||st.uid!==uid)
     reject("unsafe_existing_production_profile");
   prodExists=true;
 }catch(e){if(e?.code!=="ENOENT")throw e;}
 // Absence is the safest starting state. Never rewrite a nonempty profile.
 if(prodExists)reject("production_profile_exists_requires_review");
 const pPort=previewCfg.gateway?.port;
 if(pPort!==undefined &&
   (!Number.isInteger(pPort)||pPort<=0||pPort>65535 ||
    Math.abs(pPort-PRODUCTION_PORT)<120))
   reject("gateway_port_overlap");
 const previewWorkspace=agent.workspace;
 if(typeof previewWorkspace!=="string"||!previewWorkspace.startsWith(home+"/"))
    reject("preview_workspace_requires_review");
 const plannedWorkspace=join(home,".ismile-ai-desk","production","customer-desk-public");
 if(previewWorkspace===plannedWorkspace||
    previewWorkspace.startsWith(plannedWorkspace+"/")||
    plannedWorkspace.startsWith(previewWorkspace+"/"))
    reject("workspace_overlap");
 return Object.freeze({
  productionKey:"valid",
  keysDistinct:true,
  previewChannel:"enabled",
  previewEndpoint:"verified",
  previewWorkspace:"isolated_from_planned_production",
  productionProfile:"not_created",
  plannedProductionProfile:PRODUCTION_PROFILE,
  plannedEndpoint:PROD_ENDPOINT,
  plannedPort:PRODUCTION_PORT,
  portComparison:pPort===undefined?"preview_port_unspecified":"separate",
  changedFiles:false,
  startedWorkers:false,
 });
}
async function main(){
 if(process.argv.length!==3||process.argv[2]!=="--check"){
   process.stderr.write("AI_DESK_PRODUCTION_PROFILE_STOPPED: check_only\n");
   process.exitCode=2;return;
 }
 try{
   const r=await checkProductionProfile();
   process.stdout.write(
     "PRODUCTION_KEY: VALID\n"+
     "PRODUCTION_VS_PREVIEW_KEY: DISTINCT\n"+
     "PREVIEW_CHANNEL: ENABLED\n"+
     "PREVIEW_ENDPOINT: VERIFIED\n"+
     "PRODUCTION_PROFILE: NOT_CREATED\n"+
     "PRODUCTION_PORT_PLAN: "+r.plannedPort+" ("+r.portComparison+")\n"+
     "EXISTING_SETTINGS: UNCHANGED\n"+
     "PRODUCTION_WORKER: NOT_STARTED\n"
   );
 }catch(e){
   process.stderr.write("AI_DESK_PRODUCTION_PROFILE_STOPPED: "+
    (e instanceof PreflightError?e.code:"preflight_failed")+".\n");
   process.exitCode=1;
 }
}
if(require.main===module)void main();
module.exports={checkProductionProfile,PreflightError,PRODUCTION_PORT};
