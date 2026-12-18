// Live production verification, 2026-12-18. READ-ONLY.
// No customer data, API tokens, Telegram writes, bookings or LLM calls.
const site="https://www.ismileagain.co.kr";
const ids=[
  {path:"/",required:true},
  {path:"/assistant",required:true},
  {path:"/assistant/guide.json",required:true},
  {path:"/branches/gangbyeon",required:true},
  {path:"/branches/seolleung",required:true},
  {path:"/repair-services/iphone",required:true},
  {path:"/repair-services/ipad",required:true},
  {path:"/repair-services/surface",required:true},
  {path:"/repair-cases",required:true},
  {path:"/contact",required:true},
  {path:"/robots.txt",required:true},
  {path:"/sitemap.xml",required:true},
];
let failed=0;
const checks=[];
async function get(path){
 try{
  const r=await fetch(site+path,{method:"GET",cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(11000),
    headers:{"Accept":path.endsWith(".json")?"application/json":"text/html,application/xml,text/plain"}});
  const text=(await r.text()).slice(0,500000);
  return {status:r.status,ok:r.ok,headers:r.headers,body:text};
 }catch(e){return {status:0,ok:false,error:e.name,body:""};}
}
for(const item of ids){
 const r=await get(item.path);
 const problems=[];
 if(r.status!==200)problems.push("http_"+r.status);
 if(item.path==="/assistant"&&r.status===200){
   if(!r.body.includes("AI Desk"))problems.push("assistant_heading_missing");
   if(!r.body.includes("수리 자동 안내"))problems.push("guide_only_not_visible");
   if(!r.body.includes("고객 AI 비서에게 안내"))problems.push("customer_ai_status_missing");
   if(!r.body.includes("갤럭시"))problems.push("galaxy_exclusion_missing");
   if(!r.body.includes("비공개"))problems.push("private_recheck_missing");
 }
 if(item.path==="/assistant/guide.json"&&r.status===200){
   try {
     const data=JSON.parse(r.body);
     if(data.model_free_mode!==true)problems.push("model_free_mode_not_enforced");
     if(data.chat?.available!==false)problems.push("paid_chat_unexpectedly_available");
     if(data.public_guide_requires_external_ai_api!==false)problems.push("paid_model_public_guide");
     if(data.customer_assistant_status?.public_guidance_available!==true)problems.push("customer_agent_contract_missing");
     if(data.customer_assistant_status?.model_chat_available!==false)problems.push("customer_agent_chat_mismatch");
     if(data.customer_assistant_status?.recheck_access_ttl_days!==7)problems.push("private_recheck_lifetime_mismatch");
     if(data.excluded_repair_products?.repair_accepted!==false)problems.push("galaxy_exclusion_inconsistent");
     const branch=(data.branches||[]).find(x=>x.slug==="seolleung");
     if(!branch?.businessHours?.weekdays?.includes("10:30~19:30"))problems.push("seolleung_business_hours_wrong");
     if(data.website_recheck?.read?.authentication?.includes("Bearer")!==true)problems.push("private_bearer_contract_missing");
   }catch(e){problems.push("guide_invalid_json");}
 }
 if(item.path==="/branches/seolleung"&&r.status===200){
   if(!r.body.includes("19:30"))problems.push("seolleung_closing_not_1930");
   if(!r.body.includes('rel="canonical"'))problems.push("canonical_missing");
 }
 if(item.path==="/robots.txt"&&r.status===200&&!r.body.includes("sitemap"))problems.push("robots_sitemap_missing");
 if(item.path==="/sitemap.xml"&&r.status===200&&!/<urlset|<sitemapindex/.test(r.body))problems.push("xml_sitemap_missing");
 if(item.path==="/sitemap.xml"&&r.status===200&&!r.body.includes("<loc>https://www.ismileagain.co.kr/assistant</loc>"))problems.push("public_ai_desk_not_in_sitemap");
 failed+=Number(problems.length>0);
 checks.push({path:item.path,status:r.status,pass:problems.length===0,problems,bytes:r.body.length});
}
console.log("AI_DESK_LIVE_RELEASE_AUDIT "+JSON.stringify({site,date:"2026-12-18",checks,failed,readonly:true,productionSecuritySecretsFetched:false}));
if(failed){console.error("RELEASE_GATE_FAIL "+failed+" production paths");process.exit(1);}
console.log("RELEASE_GATE_PASS model-free AI Desk public HTTP + branch SEO");
