import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {repairProductionSchema}=require("../scripts/assistant-repair-production-schema.cjs");
async function fixture(t,{sharedUserDir=null}={}){
 const home=await fs.mkdtemp(join(tmpdir(),"ismile-prod-schema-fix-"));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const prod=join(home,".openclaw-ismile-ai-desk-prod");
 const preview=join(home,".openclaw-ismile-ai-desk");
 await fs.mkdir(prod,{mode:0o700});
 await fs.mkdir(preview,{mode:0o700});
 const previewFile=join(preview,"openclaw.json");
 await fs.writeFile(previewFile,"PRIVATE_PREVIEW_INTACT",{mode:0o600});
 const config={
  gateway:{mode:"local",bind:"loopback",port:21889,auth:{mode:"token"}},
  agents:{
   defaults:{workspace:join(prod,"operator-workspace")},
   entries:{"customer-desk":{
     workspace:join(prod,"workspace"),
     tools:{deny:["*"]},skills:[],memory:{search:{enabled:false,rememberAcrossConversations:false}},
     ...(sharedUserDir===undefined?{}:{sharedUserDir}),
     model:{primary:"openai/gpt-6-astra",fallbacks:[]}
   }}
  },
  plugins:{entries:{"ismile-ai-desk":{enabled:false}}},
  channels:{"ismile-ai-desk":{
   enabled:false,endpoint:"https://www.ismileagain.co.kr/api/assistant-chat/worker",
   workerId:"shop-imac-prod-01",agentId:"customer-desk"}},
 };
 const file=join(prod,"openclaw.json");
 await fs.writeFile(file,JSON.stringify(config),{mode:0o600});
 const original=await fs.readFile(file);
 const opts={home,platform:"darwin",uid:process.getuid(),rand:()=>Buffer.alloc(8,0x42)};
 const call=(more={})=>repairProductionSchema({...opts,run:()=>({status:0,stdout:'{"valid":true}'}),...more});
 return {home,prod,previewFile,config,file,original,call};
}
test("changes only schema-invalid null, writes separate backup, and validates native profile",async t=>{
 const f=await fixture(t);
 const previous=await fs.readFile(f.previewFile);
 assert.equal((await f.call({apply:false})).status,"ready_one_field_fix");
 assert.deepEqual(await fs.readFile(f.file),f.original);
 let called=false;
 const out=await f.call({apply:true,run:(cli,args)=>{
   called=true;
   assert.ok(cli.endsWith("/.ismile-ai-desk/runtime/bin/openclaw"));
   assert.deepEqual(args,["--profile","ismile-ai-desk-prod","config","validate","--json"]);
   return {status:0,stdout:'{"valid":true}'};
 }});
 assert.equal(out.status,"fixed_and_valid");
 assert.equal(called,true);
 const current=JSON.parse(await fs.readFile(f.file,"utf8"));
 assert.equal(Object.hasOwn(current.agents.entries["customer-desk"],"sharedUserDir"),false);
 const before=structuredClone(f.config);
 delete before.agents.entries["customer-desk"].sharedUserDir;
 assert.deepEqual(current,before);
 const backup=join(f.prod,"openclaw.json.before-sharedUserDir-fix");
 assert.deepEqual(await fs.readFile(backup),f.original);
 assert.equal((await fs.stat(backup)).mode&0o777,0o600);
 assert.equal((await fs.stat(f.file)).mode&0o777,0o600);
 assert.deepEqual(await fs.readFile(f.previewFile),previous);
 assert.equal((await f.call({apply:true})).status,"already_valid");
});
test("a failed OpenClaw validation restores exact original configuration without touching Preview",async t=>{
 const f=await fixture(t);
 const oldPreview=await fs.readFile(f.previewFile);
 await assert.rejects(()=>f.call({apply:true,run:()=>({status:1,stdout:'{"valid":false}'})}),
   {code:"validation_failed_rolled_back"});
 assert.deepEqual(await fs.readFile(f.file),f.original);
 assert.deepEqual(await fs.readFile(f.previewFile),oldPreview);
 assert.deepEqual(await fs.readFile(join(f.prod,"openclaw.json.before-sharedUserDir-fix")),f.original);
});
test("rejects non-null field values and unexpected enabled Production channel",async t=>{
 const f=await fixture(t,{sharedUserDir:"/private/custom"});
 await assert.rejects(()=>f.call({apply:true}),{code:"unexpected_shared_user_dir_value"});
 const c=structuredClone(f.config);c.agents.entries["customer-desk"].sharedUserDir=null;
 c.channels["ismile-ai-desk"].enabled=true;
 await fs.writeFile(f.file,JSON.stringify(c),{mode:0o600});
 await assert.rejects(()=>f.call({apply:true}),{code:"unexpected_production_profile_state"});
});
test("idempotent when already valid; checks real CLI before reporting success",async t=>{
 const f=await fixture(t,{sharedUserDir:undefined});
 await assert.rejects(()=>f.call({apply:true,run:()=>({status:1,stdout:'{"valid":false}'})}),
   {code:"already_correct_but_config_invalid"});
 const x=await f.call({apply:true});assert.equal(x.status,"already_valid");assert.equal(x.changed,false);
 await assert.rejects(()=>fs.stat(join(f.prod,"openclaw.json.before-sharedUserDir-fix")),{code:"ENOENT"});
});
test("rejects symlink/incorrect permissions and non-Mac use",async t=>{
 const f=await fixture(t);
 await assert.rejects(()=>f.call({apply:true,platform:"linux"}),{code:"shop_mac_required"});
 await fs.chmod(f.file,0o644);
 await assert.rejects(()=>f.call({apply:true}),{code:"unsafe_profile_config"});
 await fs.chmod(f.file,0o600);
 const outside=join(f.home,"outside.json");
 await fs.rename(f.file,outside);
 await fs.symlink(outside,f.file);
 await assert.rejects(()=>f.call({apply:true}),{code:"unsafe_profile_config"});
});
