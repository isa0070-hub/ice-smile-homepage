#!/usr/bin/env node
"use strict";

// Controlled plugin install for the separate, stopped Production-only profile.
// Installs exact reviewed 0.1.2 local source WITHOUT enabling the channel,
// starting a Gateway, copying model credentials or changing Preview.
const fs=require("node:fs/promises");
const {constants}=require("node:fs");
const {join,resolve}=require("node:path");
const {homedir}=require("node:os");
const {createHash}=require("node:crypto");
const {spawnSync}=require("node:child_process");

const PROFILE="ismile-ai-desk-prod";
const PLUGIN="ismile-ai-desk";
const COMMIT="ce9bcda697985a615b8723a9a3e8daa54511f83e";
const ORIGIN="https://raw.githubusercontent.com/isa0070-hub/ice-smile-homepage/"+COMMIT+"/integrations/openclaw-ai-desk/";
const EXPECTED=Object.freeze({
 "package.json":"93ed11d932032fd81f83daba3b19d2636d5716fcf352ab434ccdfd78c1a1aa8b",
 "openclaw.plugin.json":"e51d097b4dcadbb579853d610a472014740e5d12959704f200ebd2e3e7f12926",
 "index.mjs":"34c769fd02d81bee21e4a615c68741f6df9a3c1cf413e5c9c9f9310536c68796",
 "src/transport.mjs":"c4bac7950df8d9c6a52f52630e8ba6462e7ae8fe3f598a17dce1dd98b47f2a03",
 "src/plugin.mjs":"feca2c800140aa7c8154990a70185a383512bc86b5f9c30b32a77cb6711acb89",
 "src/worker.mjs":"af91af5c73c462b0aa207864522f640e99e55c0432ea897b12990788f42b16e6",
 "src/sdk-adapter.mjs":"0eec3636bc6284bc0634eb960eecd97ede225700c6a45f26ede496f51cc6104b",
});
const hash=b=>createHash("sha256").update(b).digest("hex");
class InstallError extends Error{constructor(code){super(code);this.code=code;}}
const stop=code=>{throw new InstallError(code)};
const defaultRun=(bin,args)=>spawnSync(bin,args,{
 encoding:"utf8",shell:false,timeout:60000,maxBuffer:1024*1024,
 stdio:["ignore","pipe","pipe"],
});
async function secureFile(path,uid,max=1024*1024){
 const stat=await fs.lstat(path);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==uid||
    stat.nlink!==1||(stat.mode&0o077)!==0||stat.size>max)stop("unsafe_profile_file");
 const fd=await fs.open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try {
   const now=await fd.stat();
   if(stat.ino!==now.ino||stat.dev!==now.dev||
      stat.size!==now.size||stat.mtimeMs!==now.mtimeMs)stop("file_changed");
   return await fd.readFile();
 }finally{await fd.close()}
}
async function directory(path,uid,{optional=false}={}){
 let st;
 try{st=await fs.lstat(path)}catch(e){if(optional&&e.code==="ENOENT")return false;throw e}
 if(!st.isDirectory()||st.isSymbolicLink()||st.uid!==uid||
    (st.mode&0o077)!==0)stop("unsafe_directory");
 return true;
}
function assertDisabled(cfg,home){
 const root=join(home,".openclaw-"+PROFILE);
 const agent=cfg.agents?.entries?.["customer-desk"];
 if(cfg.gateway?.mode!=="local"||cfg.gateway?.port!==21889||
    cfg.gateway?.bind!=="loopback"||
    cfg.gateway?.auth?.mode!=="token"||
    cfg.plugins?.entries?.[PLUGIN]?.enabled!==false||
    cfg.channels?.[PLUGIN]?.enabled!==false||
    cfg.channels?.[PLUGIN]?.endpoint!=="https://www.ismileagain.co.kr/api/assistant-chat/worker"||
    cfg.channels?.[PLUGIN]?.workerId!=="shop-imac-prod-01"||
    cfg.channels?.[PLUGIN]?.agentId!=="customer-desk"||
    !agent||agent.workspace!==join(root,"workspace")||
    cfg.agents?.defaults?.workspace!==join(root,"operator-workspace")||
    agent.sharedUserDir!==undefined||
    JSON.stringify(agent.tools?.deny)!=='["*"]'||
    JSON.stringify(agent.skills)!=="[]"||
    agent.memory?.search?.enabled!==false||
    agent.memory?.search?.rememberAcrossConversations!==false||
    cfg.auth!==undefined)stop("production_profile_not_disabled_or_not_reviewed");
}
function cli(run,bin,args,phase){
 const r=run(bin,["--profile",PROFILE,...args]);
 if(r?.status!==0||r.error||r.signal)stop(phase+"_failed");
 return r.stdout.trim();
}
function jsonCli(run,bin,args,phase){
 const raw=cli(run,bin,args,phase);
 try{return JSON.parse(raw)}catch{stop(phase+"_invalid_json")}
}
function gatewayStopped(run,bin){
 const g=jsonCli(run,bin,["gateway","status","--no-probe","--json"],"gateway_status");
 if(g.service?.loaded!==false||
    !["stopped","unknown"].includes(g.service?.runtime?.status)||
    g.port?.status!=="free"||(g.port.listeners?.length??0)!==0)
    stop("production_gateway_must_be_stopped");
}
async function verifyFiles(root,uid){
 await directory(root,uid);
 await directory(join(root,"src"),uid);
 const top=(await fs.readdir(root)).sort();
 if(JSON.stringify(top)!==JSON.stringify(["src","package.json","openclaw.plugin.json","index.mjs"].sort()))
   stop("unexpected_local_package_files");
 const src=(await fs.readdir(join(root,"src"))).sort();
 if(JSON.stringify(src)!==JSON.stringify(["transport.mjs","plugin.mjs","worker.mjs","sdk-adapter.mjs"].sort()))
   stop("unexpected_local_package_files");
 for(const [name,digest] of Object.entries(EXPECTED)){
   const bytes=await secureFile(join(root,name),uid,256*1024);
   if(hash(bytes)!==digest)stop("package_integrity_failure");
 }
 const pkg=JSON.parse((await secureFile(join(root,"package.json"),uid)).toString());
 const man=JSON.parse((await secureFile(join(root,"openclaw.plugin.json"),uid)).toString());
 if(pkg.name!=="@ismileagain/openclaw-ai-desk"||pkg.version!=="0.1.2"||
    pkg.type!=="module"||pkg.private!==true||!Array.isArray(pkg.openclaw?.extensions)||
    JSON.stringify(pkg.openclaw.extensions)!=='["./index.mjs"]'||
    man.id!==PLUGIN||JSON.stringify(man.channels)!=='["ismile-ai-desk"]'||
    man.configSchema?.additionalProperties!==false||
    Object.keys(man.configSchema?.properties??{}).length!==0||
    Object.keys(man.channelConfigs??{}).length!==1||
    JSON.stringify([...man.channelConfigs[PLUGIN].schema.required].sort())!==
       JSON.stringify(["agentId","endpoint","workerId"].sort()))
   stop("package_manifest_unreviewed");
}
async function stagePackage(root,uid,fetchImpl){
 const parent=resolve(root,"..");
 await directory(parent,uid);
 const present=await directory(root,uid,{optional:true});
 if(present){await verifyFiles(root,uid);return "reused";}
 await fs.mkdir(root,{mode:0o700});
 await fs.mkdir(join(root,"src"),{mode:0o700});
 for(const [name,digest] of Object.entries(EXPECTED)){
   const url=ORIGIN+name;
   let response;
   try{response=await fetchImpl(url,{
     method:"GET",redirect:"error",cache:"no-store",credentials:"omit",
     signal:AbortSignal.timeout(20000)
   })}catch{stop("source_download_failed")}
   if(!response?.ok||Number(response.headers.get("content-length")||0)>256*1024)
     stop("source_download_invalid");
   const payload=Buffer.from(await response.arrayBuffer());
   if(payload.length>256*1024||hash(payload)!==digest)stop("source_hash_mismatch");
   const dest=join(root,name);
   const h=await fs.open(dest,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);
   try{await h.chmod(0o600);await h.writeFile(payload);await h.sync()}
   finally{await h.close()}
 }
 await verifyFiles(root,uid);
 return "created";
}
async function installProductionPlugin({
 home=homedir(),uid=process.getuid?.(),platform=process.platform,
 run=defaultRun,fetchImpl=globalThis.fetch,apply=false
}={}){
 if(platform!=="darwin")stop("shop_mac_required");
 if(typeof home!=="string"||resolve(home)!==home||!Number.isInteger(uid))
   stop("invalid_home");
 for(const k of ["OPENCLAW_CONFIG_PATH","OPENCLAW_STATE_DIR","OPENCLAW_HOME",
   "OPENCLAW_PROFILE","OPENCLAW_GATEWAY_URL","OPENCLAW_AGENT_DIR",
   "OPENCLAW_WORKSPACE_DIR"]){if(process.env[k])stop("openclaw_environment_override")}
 const prod=join(home,".openclaw-"+PROFILE);
 await directory(prod,uid);
 const configPath=join(prod,"openclaw.json");
 const initial=await secureFile(configPath,uid);
 let cfg;try{cfg=JSON.parse(initial.toString())}catch{stop("invalid_prod_config_json")}
 assertDisabled(cfg,home);
 const bin=join(home,".ismile-ai-desk","runtime","bin","openclaw");
 const version=cli(run,bin,["--version"],"version");
 if(!/^OpenClaw 2026\.12\.12(?: \(7ee53db\))?$/.test(version))
   stop("unreviewed_openclaw_version");
 const resolvedPath=jsonCli(run,bin,["config","file","--json"],"config_file");
 if(resolvedPath.path!==configPath)stop("wrong_profile_path");
 if(jsonCli(run,bin,["config","validate","--json"],"config_validate").valid!==true)
   stop("invalid_prod_config");
 gatewayStopped(run,bin);
 const inventory=jsonCli(run,bin,["plugins","list","--json"],"plugin_inventory");
 if(!Array.isArray(inventory.plugins))stop("plugin_inventory_incomplete");
 if(inventory.plugins.some(x=>x.id===PLUGIN))stop("plugin_already_present_review");
 const root=join(home,".ismile-ai-desk","production","reviewed-openclaw-plugin-0.1.2");
 if(!apply)return {state:"checked_not_installed",changed:false};
 await directory(join(home,".ismile-ai-desk","production"),uid);
 const stage=await stagePackage(root,uid,fetchImpl);
 await verifyFiles(root,uid);
 cli(run,bin,["plugins","validate","--root",root,"--json"],"reviewed_package_validate");
 gatewayStopped(run,bin);
 const current=await secureFile(configPath,uid);
 if(!initial.equals(current))stop("config_changed_before_install");
 const backup=join(prod,"openclaw.json.before-production-plugin-install");
 try{await fs.lstat(backup);stop("existing_backup_needs_review")}
 catch(e){if(e.code!=="ENOENT")throw e}
 const backupHandle=await fs.open(backup,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);
 try{await backupHandle.chmod(0o600);await backupHandle.writeFile(initial);await backupHandle.sync()}
 finally{await backupHandle.close()}
 // No automatic retry after an uncertain native installation outcome.
 cli(run,bin,["plugins","install",root,"--no-enable","--force","--accept-capabilities"],"native_install_unconfirmed");
 const final=await secureFile(configPath,uid);
 let finalCfg;try{finalCfg=JSON.parse(final.toString())}catch{stop("post_install_config_invalid")}
 assertDisabled(finalCfg,home);
 gatewayStopped(run,bin);
 if(jsonCli(run,bin,["config","validate","--json"],"post_install_config_validate").valid!==true)
   stop("post_install_config_invalid");
 const updated=jsonCli(run,bin,["plugins","list","--json"],"post_install_inventory");
 if(!Array.isArray(updated.plugins))stop("post_install_inventory_incomplete");
 const matches=updated.plugins.filter(x=>x.id===PLUGIN);
 if(matches.length!==1||matches[0].version!=="0.1.2"||
    matches[0].enabled!==false||matches[0].status!=="disabled")
   stop("installed_plugin_status_requires_review");
 // Native plugin install copies local sources to the profile extension store.
 // Only report safe statuses; never print CLI output, tokens, or raw configuration.
 return {state:"installed_disabled",changed:true,staged:stage};
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length!==1||!["--check","--apply"].includes(args[0])){
   process.stderr.write("AI_DESK_PROD_PLUGIN_STOPPED: usage_check_or_apply\n");process.exitCode=2;return;
 }
 try{
   const o=await installProductionPlugin({apply:args[0]==="--apply"});
   process.stdout.write("AI_DESK_PROD_PLUGIN: "+o.state+
     "; preview=untouched; production_channel=disabled; gateway=not_started.\n");
 }catch(e){
   process.stderr.write("AI_DESK_PROD_PLUGIN_STOPPED: "+
     (e instanceof InstallError?e.code:"install_precheck_or_file_failed")+".\n");
   process.exitCode=1;
 }
}
if(require.main===module)void main();
module.exports={installProductionPlugin,InstallError,EXPECTED};
