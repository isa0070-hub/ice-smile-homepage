import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createRequire} from "node:module";

const require=createRequire(import.meta.url);
const {checkProductionProfile,PreflightError,PRODUCTION_PORT} =
 require("../scripts/assistant-production-profile-preflight.cjs");
const SOURCE="https://ice-smile-homepage-git-codex-ai-assista-a5a45a-hwany-s-projects.vercel.app/api/assistant-chat/worker";

async function fixture(t,{key="b".repeat(64),previewKey="a".repeat(64),previewPort=19000}={}) {
 const home=await fs.mkdtemp(join(tmpdir(),"ismile-production-profile-check-"));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const profile=join(home,".openclaw-ismile-ai-desk");
 const production=join(home,".ismile-ai-desk","production");
 await fs.mkdir(profile,{mode:0o700});
 await fs.mkdir(production,{mode:0o700,recursive:true});
 const cfg={
  gateway:{mode:"local",port:previewPort},
  plugins:{entries:{"ismile-ai-desk":{enabled:true}}},
  channels:{"ismile-ai-desk":{
    enabled:true,endpoint:SOURCE,workerId:"shop-imac-01",agentId:"customer-desk"}},
  agents:{entries:{"customer-desk":{
   workspace:join(home,".ismile-ai-desk","customer-desk-public"),
   tools:{deny:["*"]},skills:[],memory:{search:{enabled:false}}
  }}}
 };
 const configFile=join(profile,"openclaw.json");
 const envFile=join(profile,".env");
 const keyFile=join(production,"worker-token");
 await fs.writeFile(configFile,JSON.stringify(cfg),{mode:0o600});
 await fs.writeFile(envFile,"ASSISTANT_CHAT_WORKER_TOKEN="+previewKey+"\n",{mode:0o600});
 await fs.writeFile(keyFile,key,{mode:0o600});
 const check=()=>checkProductionProfile({platform:"darwin",home,uid:process.getuid()});
 return {check,home,profile,production,cfg,configFile,envFile,keyFile};
}
test("read-only isolated Production readiness preserves original profile and production token",async(t)=>{
 const x=await fixture(t);
 const oldConfig=await fs.readFile(x.configFile);
 const oldEnv=await fs.readFile(x.envFile);
 const oldKey=await fs.readFile(x.keyFile);
 const out=await x.check();
 assert.equal(out.productionKey,"valid");
 assert.equal(out.keysDistinct,true);
 assert.equal(out.previewChannel,"enabled");
 assert.equal(out.productionProfile,"not_created");
 assert.equal(out.plannedPort,PRODUCTION_PORT);
 assert.equal(out.portComparison,"separate");
 assert.equal(out.changedFiles,false);
 assert.equal(out.startedWorkers,false);
 assert.deepEqual(await fs.readFile(x.configFile),oldConfig);
 assert.deepEqual(await fs.readFile(x.envFile),oldEnv);
 assert.deepEqual(await fs.readFile(x.keyFile),oldKey);
 await assert.rejects(()=>fs.stat(join(x.home,".openclaw-ismile-ai-desk-prod")),{code:"ENOENT"});
});
test("never reuse the live Preview worker key for Production",async t=>{
 const x=await fixture(t,{key:"a".repeat(64),previewKey:"a".repeat(64)});
 await assert.rejects(x.check,{code:"keys_not_isolated"});
});
test("must reject an already present Production profile rather than overwrite",async t=>{
 const x=await fixture(t);
 await fs.mkdir(join(x.home,".openclaw-ismile-ai-desk-prod"),{mode:0o700});
 await assert.rejects(x.check,{code:"production_profile_exists_requires_review"});
});
test("checks port overlap and restricts unsafe Preview configuration",async t=>{
 const x=await fixture(t,{previewPort:21889});
 await assert.rejects(x.check,{code:"gateway_port_overlap"});
 await fs.writeFile(x.configFile,JSON.stringify({...x.cfg,gateway:{port:19000},
  agents:{entries:{"customer-desk":{
   workspace:join(x.home,".ismile-ai-desk","customer-desk-public"),
   tools:{deny:[]},skills:[],memory:{search:{enabled:false}}
  }}}}),{mode:0o600});
 await assert.rejects(x.check,{code:"preview_agent_restrictions_require_review"});
});
test("rejects exposed key, symlinks and non-Mac use",async t=>{
 const x=await fixture(t);
 await fs.chmod(x.keyFile,0o644);
 await assert.rejects(x.check,{code:"unsafe_file"});
 await fs.chmod(x.keyFile,0o600);
 const real=join(x.production,"copy");
 await fs.rename(x.keyFile,real);
 await fs.symlink(real,x.keyFile);
 await assert.rejects(x.check,{code:"unsafe_file"});
 await assert.rejects(()=>checkProductionProfile({platform:"linux",home:x.home,uid:process.getuid()}),
  {code:"shop_mac_required"});
});
