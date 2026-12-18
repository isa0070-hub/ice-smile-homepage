import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {productionPublicGuideOnly,paidModelUseApproved,isFreeHostingEvaluation} from "../src/lib/assistantBillingMode.js";
import {assistantLaunchAllowed} from "../src/lib/assistantOwnerBotNotify.js";
import {dedicatedIntakeReady} from "../src/lib/assistantDedicatedIntake.js";

const base={NEXT_PUBLIC_SUPABASE_URL:"https://lrgthpvydwpfjkczxwur.supabase.co",
  SUPABASE_SECRET_KEY:"sb_secret_"+"x".repeat(40),
  ASSISTANT_CHAT_ENABLED:"true",ASSISTANT_AI_DESK_PRODUCTION_ENABLED:"true",
  ASSISTANT_CHAT_WORKER_TOKEN:"ab".repeat(32)};

test("the Netlify build flag prevents paid model usage without explicit owner approval",()=>{
 const env={...base,NETLIFY:"true",VERCEL_ENV:"preview"};
 assert.equal(isFreeHostingEvaluation(env),true);
 assert.equal(productionPublicGuideOnly(env),true);
 assert.equal(paidModelUseApproved(env),false);
 assert.equal(assistantLaunchAllowed(env),false);
});
test("Netlify server Functions have URL and SITE_ID, not the NETLIFY build variable",()=>{
 const env={...base,URL:"https://ismile-staging.netlify.app",
   SITE_ID:"0a7f2a31-1f9c-4100-867c-4a43899bf024",
   SITE_NAME:"ismile-staging",VERCEL_ENV:undefined};
 assert.equal(isFreeHostingEvaluation(env),true);
 assert.equal(productionPublicGuideOnly(env),true);
 assert.equal(paidModelUseApproved(env),false);
 assert.equal(assistantLaunchAllowed(env),false);
 assert.equal(dedicatedIntakeReady(env),true);
 assert.equal(dedicatedIntakeReady({...env,SUPABASE_SECRET_KEY:""}),false);
});
test("Vercel Preview paid-chat test behavior remains untouched",()=>{
 const env={...base,VERCEL_ENV:"preview"};
 assert.equal(isFreeHostingEvaluation(env),false);
 assert.equal(productionPublicGuideOnly(env),false);
 assert.equal(paidModelUseApproved(env),true);
 assert.equal(assistantLaunchAllowed(env),true);
});
test("Vercel Production refuses paid model without approval",()=>{
 const env={...base,VERCEL_ENV:"production"};
 assert.equal(productionPublicGuideOnly(env),true);
 assert.equal(paidModelUseApproved(env),false);
 assert.equal(assistantLaunchAllowed(env),false);
});
test("Netlify configuration is a non-deploying, secret-free build declaration",()=>{
 const config=readFileSync(new URL("../netlify.toml",import.meta.url),"utf8");
 assert.match(config,/command = "npm run build"/);
 assert.match(config,/publish = "\.next"/);
 assert.doesNotMatch(config,/sb_secret_|ADMIN_SESSION_SECRET\s*=|TELEGRAM_BOT_TOKEN\s*=|ASSISTANT_PAID_MODEL_USAGE_APPROVED\s*=\s*"true"/);
 assert.doesNotMatch(config,/\[\[plugins\]\]|@netlify\/plugin-nextjs/);
 const adminSource=readFileSync(new URL("../src/lib/adminSession.js",import.meta.url),"utf8");
 assert.match(adminSource,/process\.env\.SITE_ID/);
 assert.match(adminSource,/process\.env\.SITE_NAME/);
 assert.match(adminSource,/addNetlifyOrigin/);
 assert.match(adminSource,/originUrl\.origin === requestUrl\.origin/);
});
