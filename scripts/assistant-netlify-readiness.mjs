// Zero-network filesystem readiness audit. This is not a live Netlify test.
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
const root=new URL("../",import.meta.url);
const paths=["src/lib/assistantBillingMode.js",
  "src/lib/assistantDedicatedIntake.js","src/lib/assistantOwnerBotNotify.js",
  "src/lib/adminSession.js","src/proxy.js","next.config.mjs","package.json",
  "netlify.toml"];
const content=Object.fromEntries(paths.map(p=>[p,readFileSync(new URL(p,root),"utf8")]));
const json=JSON.parse(content["package.json"]);
const issues=[];
if(!/^16\./.test(json.dependencies.next))issues.push("next_version_not_16");
if(!content["src/lib/assistantBillingMode.js"].includes("SITE_ID"))issues.push("missing_netlify_runtime_paid_model_lock");
if(!content["src/lib/adminSession.js"].includes("SITE_NAME"))issues.push("missing_netlify_admin_preview_origin");
if(!content["src/lib/assistantDedicatedIntake.js"].includes("SITE_ID"))issues.push("dedicated_bot_does_not_support_runtime");
if(!content["src/proxy.js"].includes("verifyAdminSessionToken"))issues.push("admin_session_proxy_missing");
if(!content["next.config.mjs"].includes("X-Robots-Tag"))issues.push("private_noindex_header_missing");
if(content["netlify.toml"].includes("sb_secret_"))issues.push("secret_embedded_in_config");
const summary={
  version:"2026-12-18",purpose:"free_commercial_hosting_preflight_not_live_deploy",
  framework:"next-"+json.dependencies.next,platform:"Netlify Free candidate",
  adapter:"Netlify automatic OpenNext; not installed or runtime tested",
  dynamicRouteAndAdminProxyNeedsLiveTest:true,
  requiredRuntimeSecretsNotConfigured:true,
  previewDomainOrCustomDnsNotConnected:true,
  actualNetlifyBillingOrQuotaNotObserved:true,
  realHostingCompatibilityUnverified:true,
  externalPaidModelApproval:false,
  issues,
};
console.log("NETLIFY_HOST_PRECHECK "+JSON.stringify(summary));
if(issues.length)process.exitCode=1;
