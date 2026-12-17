import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {installProductionPlugin,EXPECTED}=
  require("../scripts/assistant-install-production-plugin.cjs");
const sourceRoot=resolve("integrations/openclaw-ai-desk");

async function mockMac(t){
 const home=await fs.mkdtemp(join(tmpdir(),"ismile-prod-plugin-"));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const prod=join(home,".openclaw-ismile-ai-desk-prod");
 const preview=join(home,".openclaw-ismile-ai-desk");
 const data=join(home,".ismile-ai-desk","production");
 for(const dir of [prod,preview,data])await fs.mkdir(dir,{mode:0o700,recursive:true});
 await fs.writeFile(join(preview,".env"),"PREVIEW_SECRET_KEEP",{mode:0o600});
 const config={
   gateway:{mode:"local",bind:"loopback",port:21889,auth:{mode:"token"}},
   agents:{
     defaults:{workspace:join(prod,"operator-workspace")},
     entries:{"customer-desk":{
       workspace:join(prod,"workspace"),tools:{deny:["*"]},skills:[],
       memory:{search:{enabled:false,rememberAcrossConversations:false}},
       model:{primary:"openai/gpt-6-astra",fallbacks:[]}
     }}
   },
   plugins:{entries:{"ismile-ai-desk":{enabled:false}}},
   channels:{"ismile-ai-desk":{
     enabled:false,endpoint:"https://www.ismileagain.co.kr/api/assistant-chat/worker",
     workerId:"shop-imac-prod-01",agentId:"customer-desk"}}
 };
 const configPath=join(prod,"openclaw.json");
 await fs.writeFile(configPath,JSON.stringify(config),{mode:0o600});
 await fs.writeFile(join(prod,".env"),"ISOLATED_PROD_SECRET_ONLY",{mode:0o600});
 let installed=false,installCount=0,gatewayBusy=false,mutateFiles=false;
 const fetchCalls=[];
 const fetchImpl=async(url)=>{
   fetchCalls.push(url);
   const path=url.split("/integrations/openclaw-ai-desk/")[1];
   let payload=await fs.readFile(join(sourceRoot,path));
   if(mutateFiles)payload=Buffer.from("TAMPERED");
   return {ok:true,headers:new Headers({"content-length":String(payload.length)}),
     arrayBuffer:async()=>payload};
 };
 const run=(bin,args)=>{
   assert.ok(bin.endsWith("/.ismile-ai-desk/runtime/bin/openclaw"));
   assert.equal(args[0],"--profile");
   assert.equal(args[1],"ismile-ai-desk-prod");
   const command=args.slice(2).join(" ");
   const json=(v)=>({status:0,stdout:JSON.stringify(v)});
   if(command==="--version")return {status:0,stdout:"OpenClaw 2026.12.12 (7ee53db)"};
   if(command==="config file --json")return json({path:configPath});
   if(command==="config validate --json")return json({valid:true});
   if(command==="gateway status --no-probe --json")
     return json({service:{loaded:gatewayBusy,runtime:{status:gatewayBusy?"running":"stopped"}},
       port:{status:gatewayBusy?"busy":"free",listeners:gatewayBusy?[{}]:[]}});
   if(command==="plugins list --json")
     return json({plugins:installed?[{id:"ismile-ai-desk",version:"0.1.2",enabled:false,status:"disabled"}]:[]});
   if(command.startsWith("plugins validate --root "))
     return json({valid:true});
   if(command.startsWith("plugins install ")){
     assert.ok(command.includes("--no-enable --force --accept-capabilities"));
     installed=true;installCount++;return {status:0,stdout:"Plugin installed without activation"};
   }
   throw Error("unexpected CLI command: "+command);
 };
 const call=(args={})=>installProductionPlugin({
   home,platform:"darwin",uid:process.getuid(),run,fetchImpl,...args
 });
 return {home,prod,preview,data,configPath,call,fetchCalls,
   get installed(){return installed},
   get installCount(){return installCount},
   setBusy:x=>{gatewayBusy=x},
   setCorrupt:x=>{mutateFiles=x}
 };
}

test("installs only pinned 0.1.2 reviewed files, keeps two OpenClaw profiles isolated and disabled",async t=>{
 const m=await mockMac(t);
 const beforePreview=await fs.readFile(join(m.preview,".env"));
 const beforeProd=await fs.readFile(join(m.prod,".env"));
 const configBefore=await fs.readFile(m.configPath);
 const check=await m.call({apply:false});
 assert.equal(check.state,"checked_not_installed");
 assert.equal(m.installed,false);
 assert.equal(m.fetchCalls.length,0);
 const output=await m.call({apply:true});
 assert.equal(output.state,"installed_disabled");
 assert.equal(output.changed,true);
 assert.equal(m.installed,true);
 assert.equal(m.installCount,1);
 assert.equal(m.fetchCalls.length,7);
 const staged=join(m.data,"reviewed-openclaw-plugin-0.1.2");
 for(const name of Object.keys(EXPECTED)){
   const bytes=await fs.readFile(join(staged,name));
   assert.deepEqual(bytes,await fs.readFile(join(sourceRoot,name)));
   assert.equal((await fs.stat(join(staged,name))).mode&0o777,0o600);
 }
 assert.deepEqual(await fs.readFile(join(m.preview,".env")),beforePreview);
 assert.deepEqual(await fs.readFile(join(m.prod,".env")),beforeProd);
 assert.deepEqual(await fs.readFile(m.configPath),configBefore);
 assert.deepEqual(await fs.readFile(join(m.prod,"openclaw.json.before-production-plugin-install")),configBefore);
 assert.equal(JSON.parse(await fs.readFile(m.configPath,"utf8")).channels["ismile-ai-desk"].enabled,false);
 await assert.rejects(()=>m.call({apply:true}),{code:"plugin_already_present_review"});
});

test("refuses occupied Production Gateway before downloads or writes",async t=>{
 const m=await mockMac(t);
 m.setBusy(true);
 await assert.rejects(()=>m.call({apply:true}),{code:"production_gateway_must_be_stopped"});
 assert.equal(m.fetchCalls.length,0);
 await assert.rejects(()=>fs.stat(join(m.data,"reviewed-openclaw-plugin-0.1.2")),{code:"ENOENT"});
});
test("refuses changed remote code before installing plugin",async t=>{
 const m=await mockMac(t);
 m.setCorrupt(true);
 await assert.rejects(()=>m.call({apply:true}),{code:"source_hash_mismatch"});
 assert.equal(m.installCount,0);
 await assert.rejects(()=>fs.stat(join(m.prod,"openclaw.json.before-production-plugin-install")),{code:"ENOENT"});
});
test("refuses wrong host platform and modified Prod isolation flags",async t=>{
 const m=await mockMac(t);
 await assert.rejects(()=>m.call({apply:true,platform:"linux"}),{code:"shop_mac_required"});
 const cfg=JSON.parse(await fs.readFile(m.configPath,"utf8"));
 cfg.channels["ismile-ai-desk"].enabled=true;
 await fs.writeFile(m.configPath,JSON.stringify(cfg),{mode:0o600});
 await assert.rejects(()=>m.call({apply:true}),{code:"production_profile_not_disabled_or_not_reviewed"});
 assert.equal(m.installCount,0);
});
