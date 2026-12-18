import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {prepareProductionKey}=require("../scripts/assistant-prepare-production-worker-key.cjs");
async function workspace(t) {
  const home=await fs.mkdtemp(join(tmpdir(),"ismile-prod-key-"));
  t.after(async()=>{await fs.rm(home,{recursive:true,force:true})});
  await fs.mkdir(join(home,".ismile-ai-desk"),{mode:0o700});
  await fs.mkdir(join(home,".openclaw-ismile-ai-desk"),{mode:0o700});
  await fs.writeFile(join(home,".openclaw-ismile-ai-desk",".env"),"PREVIEW_TOKEN_KEEP_UNCHANGED=example\n",{mode:0o600});
  const run=(args={})=>prepareProductionKey({home,uid:process.getuid(),platform:"darwin",...args});
  return {home,run};
}
test("production token generated once privately and active Preview profile stays byte-for-byte unchanged",async t=>{
  const {home,run}=await workspace(t);
  const preview=join(home,".openclaw-ismile-ai-desk",".env");
  const original=await fs.readFile(preview);
  const check=await run();
  assert.equal(check.status,"not_prepared");
  let copied="";
  const output=await run({apply:true,clipboard:value=>{copied=value;return true}});
  assert.deepEqual(output,{status:"created",clipboard:true});
  const tokenPath=join(home,".ismile-ai-desk","production","worker-token");
  const saved=await fs.readFile(tokenPath,"utf8");
  assert.match(saved,/^[0-9a-f]{64}$/);
  assert.equal(copied,saved);
  const s=await fs.stat(tokenPath);
  assert.equal(s.mode&0o777,0o600);
  assert.equal((await fs.stat(join(home,".ismile-ai-desk","production"))).mode&0o777,0o700);
  assert.deepEqual(await fs.readFile(preview),original);
  const reused=await run({apply:true,random:()=>assert.fail("must not regenerate"),
    clipboard:value=>{assert.equal(value,saved);return true}});
  assert.equal(reused.status,"reused");
  assert.equal((await run()).status,"existing");
  assert.deepEqual(await fs.readFile(preview),original);
});
test("rejects damaged and dangerously accessible production secrets",async t=>{
  const {home,run}=await workspace(t);
  await fs.mkdir(join(home,".ismile-ai-desk","production"),{mode:0o700});
  const p=join(home,".ismile-ai-desk","production","worker-token");
  await fs.writeFile(p,"not-a-valid-secret",{mode:0o600});
  await assert.rejects(()=>run({apply:true}),{code:"unsafe_existing_key"});
  await fs.unlink(p);
  await fs.writeFile(p,"X".repeat(64),{mode:0o600});
  await assert.rejects(()=>run({apply:true}),{code:"invalid_existing_key"});
  await fs.chmod(p,0o644);
  await assert.rejects(()=>run({apply:true}),{code:"unsafe_existing_key"});
});
test("refuses a symlink target and never modifies its content",async t=>{
  const {home,run}=await workspace(t);
  const root=join(home,".ismile-ai-desk");
  await fs.mkdir(join(root,"production"),{mode:0o700});
  const outside=join(home,"outside");
  await fs.writeFile(outside,"UNCHANGED",{mode:0o600});
  await fs.symlink(outside,join(root,"production","worker-token"));
  await assert.rejects(()=>run({apply:true}),{code:"unsafe_existing_key"});
  assert.equal(await fs.readFile(outside,"utf8"),"UNCHANGED");
});
test("non-Mac and insecure directory fail before creating any production key",async t=>{
  const {home,run}=await workspace(t);
  await assert.rejects(()=>run({apply:true,platform:"linux"}),{code:"shop_mac_required"});
  await fs.chmod(join(home,".ismile-ai-desk"),0o777);
  await assert.rejects(()=>run({apply:true}),{code:"unsafe_directory"});
  await assert.rejects(()=>fs.stat(join(home,".ismile-ai-desk","production")),{code:"ENOENT"});
});
