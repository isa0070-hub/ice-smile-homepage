#!/usr/bin/env node
"use strict";

// Targeted one-field repair for an already staged, DISABLED Production profile.
// No other profile, credentials, gateway, plugin or live website is changed.
const fs = require("node:fs/promises");
const {constants} = require("node:fs");
const {randomBytes,createHash} = require("node:crypto");
const {join,resolve} = require("node:path");
const {homedir} = require("node:os");
const {spawnSync} = require("node:child_process");

const PROFILE="ismile-ai-desk-prod";
const CHANNEL="ismile-ai-desk";
const ENDPOINT="https://www.ismileagain.co.kr/api/assistant-chat/worker";
const PORT=21889;
const sha=x=>createHash("sha256").update(x).digest("hex");
const bad=(message)=>{throw new RepairError(message);};
class RepairError extends Error{
  constructor(code){super(code);this.code=code;}
}
async function readSafe(path,uid) {
 const st=await fs.lstat(path);
 if(!st.isFile()||st.isSymbolicLink()||st.uid!==uid||st.nlink!==1||
    (st.mode&0o777)!==0o600||st.size<3||st.size>1024*1024)bad("unsafe_profile_config");
 const f=await fs.open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
   const now=await f.stat();
   if(st.ino!==now.ino||st.dev!==now.dev||st.size!==now.size||
      st.mtimeMs!==now.mtimeMs)bad("config_changed_during_read");
   return await f.readFile();
 }finally{await f.close();}
}
async function writeNew(path,bytes) {
 const fd=await fs.open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 try{
   await fd.chmod(0o600);
   await fd.writeFile(bytes);
   await fd.sync();
 }finally{await fd.close();}
}
function assertDisabledProfile(cfg,home){
 const path=join(home,".openclaw-"+PROFILE);
 const agent=cfg.agents?.entries?.["customer-desk"];
 if(cfg.gateway?.mode!=="local"||cfg.gateway?.port!==PORT||
    cfg.gateway?.bind!=="loopback"||cfg.gateway?.auth?.mode!=="token"||
    cfg.plugins?.entries?.[CHANNEL]?.enabled!==false||
    cfg.channels?.[CHANNEL]?.enabled!==false||
    cfg.channels?.[CHANNEL]?.endpoint!==ENDPOINT||
    cfg.channels?.[CHANNEL]?.agentId!=="customer-desk"||
    cfg.channels?.[CHANNEL]?.workerId!=="shop-imac-prod-01"||
    !agent||agent.workspace!==join(path,"workspace")||
    cfg.agents?.defaults?.workspace!==join(path,"operator-workspace")||
    JSON.stringify(agent.tools?.deny)!=='["*"]'||
    JSON.stringify(agent.skills)!=="[]"||
    agent.memory?.search?.enabled!==false||
    agent.memory?.search?.rememberAcrossConversations!==false||
    cfg.auth!==undefined)bad("unexpected_production_profile_state");
}
function cliValidation(home,run) {
 const cli=join(home,".ismile-ai-desk","runtime","bin","openclaw");
 const args=["--profile",PROFILE,"config","validate","--json"];
 const overrides=["OPENCLAW_CONFIG_PATH","OPENCLAW_STATE_DIR","OPENCLAW_HOME",
   "OPENCLAW_PROFILE","OPENCLAW_GATEWAY_URL","OPENCLAW_AGENT_DIR",
   "OPENCLAW_WORKSPACE_DIR"];
 if(overrides.some(name=>process.env[name]))bad("openclaw_environment_override");
 const result=run(cli,args);
 let json;
 try{json=JSON.parse(result.stdout||"");}catch{return false;}
 return result.status===0 && json?.valid===true;
}
const defaultRun=(cli,args)=>spawnSync(cli,args,{
  encoding:"utf8",timeout:30000,maxBuffer:1024*1024,shell:false,
  stdio:["ignore","pipe","pipe"],
});
async function repairProductionSchema({
 home=homedir(),uid=process.getuid?.(),platform=process.platform,run=defaultRun,
 apply=false,rand=randomBytes
}={}) {
 if(platform!=="darwin")bad("shop_mac_required");
 if(typeof home!=="string"||resolve(home)!==home||!Number.isInteger(uid))
   bad("invalid_home");
 const dir=join(home,".openclaw-"+PROFILE);
 const st=await fs.lstat(dir);
 if(!st.isDirectory()||st.isSymbolicLink()||st.uid!==uid||
   (st.mode&0o777)!==0o700)bad("unsafe_production_profile_directory");
 const file=join(dir,"openclaw.json");
 const original=await readSafe(file,uid);
 let cfg;
 try{cfg=JSON.parse(original.toString("utf8"))}catch{bad("production_config_not_json");}
 assertDisabledProfile(cfg,home);
 const agent=cfg.agents.entries["customer-desk"];
 if(!Object.hasOwn(agent,"sharedUserDir")){
   if(!cliValidation(home,run))bad("already_correct_but_config_invalid");
   return {status:"already_valid",changed:false};
 }
 if(agent.sharedUserDir!==null)bad("unexpected_shared_user_dir_value");
 if(!apply) return {status:"ready_one_field_fix",changed:false};
 const backup=join(dir,"openclaw.json.before-sharedUserDir-fix");
 // Never overwrite a prior backup; if this was attempted before, review first.
 try{await fs.lstat(backup);bad("backup_already_exists_requires_review");}
 catch(e){if(e?.code!=="ENOENT")throw e;}
 const changed=structuredClone(cfg);
 delete changed.agents.entries["customer-desk"].sharedUserDir;
 assertDisabledProfile(changed,home);
 const newBytes=Buffer.from(JSON.stringify(changed,null,2)+"\n","utf8");
 const temporary=join(dir,".openclaw-one-field-fix-"+rand(8).toString("hex")+".tmp");
 if((await readSafe(file,uid)).compare(original)!==0)bad("config_changed_before_patch");
 await writeNew(backup,original);
 let written=false;
 try{
   await writeNew(temporary,newBytes);
   if((await readSafe(file,uid)).compare(original)!==0)bad("config_changed_before_publish");
   await fs.rename(temporary,file);
   written=true;
   if(!cliValidation(home,run)){
     // Roll back only our exact byte-for-byte output, never other edits.
     const current=await readSafe(file,uid);
     if(!current.equals(newBytes))bad("validation_failed_concurrent_edit");
     await writeNew(temporary,original);
     await fs.rename(temporary,file);
     written=false;
     bad("validation_failed_rolled_back");
   }
 }finally{
   // No cleanup of the original, backup, credentials, or other profiles.
   if(!written){
     try{await fs.unlink(temporary)}catch(e){if(e.code!=="ENOENT")throw e;}
   }
 }
 return {status:"fixed_and_valid",changed:true};
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length!==1||!["--apply","--check"].includes(args[0])){
   process.stderr.write("AI_DESK_PROD_SCHEMA_STOPPED: usage_check_or_apply\n");
   process.exitCode=2;return;
 }
 try{
   const x=await repairProductionSchema({apply:args[0]==="--apply"});
   process.stdout.write("AI_DESK_PROD_SCHEMA: "+x.status+
     "; preview=untouched; production_channel=disabled; gateway=not_started.\n");
 }catch(e){
   process.stderr.write("AI_DESK_PROD_SCHEMA_STOPPED: "+
     (e instanceof RepairError?e.code:"file_or_validation_failure")+".\n");
   process.exitCode=1;
 }
}
if(require.main===module)void main();
module.exports={repairProductionSchema,RepairError};
