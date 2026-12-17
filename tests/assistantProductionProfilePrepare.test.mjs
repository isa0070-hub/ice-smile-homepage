import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {prepareProductionProfile,PUBLIC_HASHES,REVIEWED_PUBLIC_FILES}=
 require("../scripts/assistant-prepare-production-profile.cjs");

const ENDPOINT="https://ice-smile-homepage-git-codex-ai-assista-a5a45a-hwany-s-projects.vercel.app/api/assistant-chat/worker";
const hash=buf=>createHash("sha256").update(buf).digest("hex");

async function fixture(t,{previewKey="a".repeat(64),productionKey="b".repeat(64)}={}) {
 const home=await fs.mkdtemp(join(tmpdir(),"ismile-prod-profile-"));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const base=join(home,".ismile-ai-desk");
 const production=join(base,"production");
 const publicWorkspace=join(base,"customer-desk-public");
 const preview=join(home,".openclaw-ismile-ai-desk");
 for(const path of [base,production,publicWorkspace,preview])await fs.mkdir(path,{mode:0o700});
 const approved={
   "AGENTS.md":"Public support prompts only\n",
   "SOUL.md":"Verified public information\n",
   "IDENTITY.md":"iSmile AI Desk\n",
   "USER.md":"Customer info must not persist\n",
 };
 const publicHashes={};
 for(const [name,content] of Object.entries(approved)){
   await fs.writeFile(join(publicWorkspace,name),content,{mode:0o600});
   publicHashes[name]=hash(content);
 }
 await fs.writeFile(join(publicWorkspace,".ismile-public-workspace.json"),
   JSON.stringify({format:1,files:publicHashes},null,2)+"\n",{mode:0o600});
 const prev={
   gateway:{mode:"local",port:18789,auth:{mode:"token"}},
   plugins:{entries:{"ismile-ai-desk":{enabled:true}}},
   channels:{"ismile-ai-desk":{enabled:true,endpoint:ENDPOINT,
    workerId:"shop-imac-01",agentId:"customer-desk"}},
   agents:{entries:{"customer-desk":{
    workspace:publicWorkspace,
    model:{primary:"openai/gpt-6-astra"},
    tools:{deny:["*"]},skills:[],memory:{search:{enabled:false}}
   }}}
 };
 const prevCfg=join(preview,"openclaw.json");
 const prevEnv=join(preview,".env");
 const prodKey=join(production,"worker-token");
 await fs.writeFile(prevCfg,JSON.stringify(prev),{mode:0o600});
 await fs.writeFile(prevEnv,
  "ASSISTANT_CHAT_WORKER_TOKEN="+previewKey+"\nPRIVATE_PREVIEW_VALUE=must_not_copy\n",{mode:0o600});
 await fs.writeFile(prodKey,productionKey,{mode:0o600});
 return {
  home,preview,production,publicHashes:PUBLIC_HASHES,prevCfg,prevEnv,prodKey,
  run:args=>prepareProductionProfile({platform:"darwin",home,uid:process.getuid(),
    random:()=>Buffer.alloc(32,0x6b),...args}),
 };
}
test("Production profile is disabled and completely separate from the running Preview profile",async t=>{
 const x=await fixture(t);
 // Active Preview may create extra files or symlinks. Their names and data
 // must not leak to Production, but approved four files remain hash-checked.
 const sourceWorkspace=join(x.home,".ismile-ai-desk","customer-desk-public");
 await fs.writeFile(join(sourceWorkspace,"EXTRA_PRIVATE_NOTES.txt"),"SENSITIVE_PREVIEW_ONLY",{mode:0o600});
 await fs.symlink(x.prevEnv,join(sourceWorkspace,"extra-symlink"));
 const originalPreview=await fs.readFile(x.prevCfg);
 const originalPreviewEnv=await fs.readFile(x.prevEnv);
 const originalProdKey=await fs.readFile(x.prodKey);
 const readOnly=await x.run({apply:false});
 assert.equal(readOnly.status,"ready_to_prepare");
 const r=await x.run({apply:true});
 assert.equal(r.status,"prepared_disabled");
 assert.equal(r.startedWorkers,false);
 const prod=join(x.home,".openclaw-ismile-ai-desk-prod");
 const config=JSON.parse(await fs.readFile(join(prod,"openclaw.json"),"utf8"));
 const secret=(await fs.readFile(join(prod,".env"),"utf8"));
 assert.equal(config.gateway.port,21889);
 assert.equal(config.gateway.bind,"loopback");
 assert.equal(config.channels["ismile-ai-desk"].enabled,false);
 assert.equal(config.plugins.entries["ismile-ai-desk"].enabled,false);
 assert.equal(config.channels["ismile-ai-desk"].endpoint,"https://www.ismileagain.co.kr/api/assistant-chat/worker");
 assert.equal(config.agents.entries["customer-desk"].tools.deny[0],"*");
 assert.equal(config.agents.defaults.workspace,join(prod,"operator-workspace"));
 assert.equal(config.agents.entries["customer-desk"].workspace,join(prod,"workspace"));
 assert.equal(config.auth,undefined);
 assert.equal(config.agents.entries["customer-desk"].memory.search.enabled,false);
 assert.equal(secret.includes("ASSISTANT_CHAT_WORKER_TOKEN="+"b".repeat(64)),true);
 assert.equal(secret.includes("OPENCLAW_GATEWAY_TOKEN="+"6b".repeat(32)),true);
 assert.equal(secret.includes("PRIVATE_PREVIEW_VALUE"),false);
 assert.equal((await fs.stat(join(prod,".env"))).mode&0o777,0o600);
 for(const name of Object.keys(x.publicHashes)){
   assert.equal((await fs.readFile(join(prod,"workspace",name),"utf8")),
     REVIEWED_PUBLIC_FILES[name]);
   assert.notEqual((await fs.readFile(join(prod,"workspace",name),"utf8")),
     (await fs.readFile(join(x.home,".ismile-ai-desk","customer-desk-public",name),"utf8")));
 }
 assert.deepEqual((await fs.readdir(join(prod,"workspace"))).sort(),
   [...Object.keys(x.publicHashes),".ismile-public-workspace.json"].sort());
 const marker=JSON.parse(await fs.readFile(join(prod,"workspace",".ismile-public-workspace.json"),"utf8"));
 assert.deepEqual(marker,{format:1,files:PUBLIC_HASHES});
 await assert.rejects(()=>fs.lstat(join(prod,"workspace","EXTRA_PRIVATE_NOTES.txt")),{code:"ENOENT"});
 await assert.rejects(()=>fs.lstat(join(prod,"workspace","extra-symlink")),{code:"ENOENT"});
 assert.deepEqual(await fs.readFile(x.prevCfg),originalPreview);
 assert.deepEqual(await fs.readFile(x.prevEnv),originalPreviewEnv);
 assert.deepEqual(await fs.readFile(x.prodKey),originalProdKey);
 await assert.rejects(()=>x.run({apply:true}),{code:"production_profile_exists_requires_review"});
});
test("tampered running Preview workspace is never copied into disabled Production profile",async t=>{
 const x=await fixture(t);
 await fs.writeFile(join(x.home,".ismile-ai-desk","customer-desk-public","AGENTS.md"),
   "TAMPERED_SECRET\n",{mode:0o600});
 const result=await x.run({apply:true});
 assert.equal(result.status,"prepared_disabled");
 const prod=join(x.home,".openclaw-ismile-ai-desk-prod");
 const safe=await fs.readFile(join(prod,"workspace","AGENTS.md"),"utf8");
 assert.equal(safe,REVIEWED_PUBLIC_FILES["AGENTS.md"]);
 assert.equal(safe.includes("TAMPERED_SECRET"),false);
});
test("a mismatch in bundled approved checksums fails closed before creating any Production file",async t=>{
 const x=await fixture(t);
 await assert.rejects(()=>x.run({apply:true,publicHashes:{...PUBLIC_HASHES,
   "AGENTS.md":"f".repeat(64)}}),{code:"public_baseline_checksum_mismatch"});
 await assert.rejects(()=>fs.stat(join(x.home,".openclaw-ismile-ai-desk-prod")),{code:"ENOENT"});
});
test("refuses same Preview/Production token, unsafe permissions and malformed Preview model",async t=>{
 const x=await fixture(t,{productionKey:"a".repeat(64)});
 await assert.rejects(()=>x.run({apply:true}),{code:"keys_not_isolated"});
 await fs.writeFile(x.prodKey,"b".repeat(64),{mode:0o600});
 await fs.chmod(x.prodKey,0o644);
 await assert.rejects(()=>x.run({apply:true}),{code:"unsafe_file"});
 await fs.chmod(x.prodKey,0o600);
 const prev=JSON.parse(await fs.readFile(x.prevCfg,"utf8"));
 prev.agents.entries["customer-desk"].model={primary:"other"};
 await fs.writeFile(x.prevCfg,JSON.stringify(prev),{mode:0o600});
 await assert.rejects(()=>x.run({apply:true}),{code:"preview_model_changed"});
});
test("refuses non-Mac and never enables Production service",async t=>{
 const x=await fixture(t);
 await assert.rejects(()=>x.run({apply:true,platform:"linux"}),{code:"shop_mac_required"});
 const output=await x.run({apply:true});
 assert.equal(output.startedWorkers,false);
 assert.equal(output.status,"prepared_disabled");
});

test("missing Preview public workspace file is irrelevant; Production uses trusted baseline",async t=>{
 const x=await fixture(t);
 await fs.unlink(join(x.home,".ismile-ai-desk","customer-desk-public","AGENTS.md"));
 const result=await x.run({apply:true});
 assert.equal(result.status,"prepared_disabled");
 const prod=join(x.home,".openclaw-ismile-ai-desk-prod");
 assert.equal(await fs.readFile(join(prod,"workspace","AGENTS.md"),"utf8"),
   REVIEWED_PUBLIC_FILES["AGENTS.md"]);
});
