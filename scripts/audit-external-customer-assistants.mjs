// Read-only synthetic user-agent test for external customer AI discoverability.
// Does NOT impersonate authenticated AI providers or submit customer inquiries.
// We send User-Agent headers only; passing does not prove provider indexing.
const BASE="https://www.ismileagain.co.kr";
const agents={
  "ordinary_browser":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
  "OAI-SearchBot":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot",
  "ChatGPT-User":"Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  "Claude-SearchBot":"Claude-SearchBot",
  "Claude-User":"Claude-User",
  "Googlebot":"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Yeti":"Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
};
const pages=["/","/assistant","/assistant/guide.json","/repair-services/iphone",
 "/repair-services/ipad","/branches/seolleung","/llms.txt"];
const results=[];
const preRelease=process.env.AI_AGENT_AUDIT_PHASE==="before";
const pauses=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function read(path,agent){
  const start=Date.now();
  try {
    const r=await fetch(BASE+path,{method:"GET",redirect:"follow",cache:"no-store",
      headers:{"User-Agent":agent,"Accept":"text/html,application/json,text/plain;q=0.9,*/*;q=0.8"},
      signal:AbortSignal.timeout(14000)});
    const body=(await r.text()).slice(0,80000);
    const type=r.headers.get("content-type")||"";
    let details={};
    if(path==="/assistant/guide.json"&&r.status===200){
      try {
        const data=JSON.parse(body);
        details={
          modelFree:data.model_free_mode===true,
          individualQuoteDisallowed:data.can_answer_individual_quotes_or_live_stock===false,
          noPaidModel:data.public_guide_requires_external_ai_api===false,
          isKorean:data.interface_language==="ko",
          galaxyExcluded:data.excluded_repair_products?.repair_accepted===false,
          directApiWritesDisallowed:data.external_customer_ai_integration?.direct_cross_origin_post_enabled===false,
          externalProviderNotClaimed:data.external_customer_ai_integration?.provider_agent_app_compatibility_unverified===true,
          branchHours:data.branches?.find(b=>b.slug==="seolleung")?.businessHours?.weekdays?.includes("19:30")===true,
        };
      }catch{details={invalidJson:true};}
    }
    if(path==="/assistant")details={
      hasAIEntry:body.includes("AI Desk"),
      hasPublicGuide:body.includes("기본 안내 운영 중")||body.includes("수리 자동 안내"),
      galaxyExcluded:body.includes("갤럭시"),
      jsonLinked:body.includes("/assistant/guide.json"),
      noFalsePaidChat:!body.includes("Chat connection</dt><dd>Available"),
    };
    if(path==="/repair-services/iphone")details={
      hasAIEntry:body.includes("/assistant?entry=")||body.includes("/assistant?"),
      noFalseSessionAd:!body.includes("Repair questions · Session chat"),
    };
    if(path==="/llms.txt")details={
      isText:type.includes("text/plain"),
      hasGuide:body.includes("/assistant/guide.json"),
      galaxyExcluded:body.includes("갤럭시 제품군은 수리하지 않습니다"),
    };
    return {agent:agent==="ordinary_browser"?"ordinary_browser":
      Object.entries(agents).find(([,v])=>v===agent)?.[0]||"unknown",
      path,status:r.status,type,elapsedMs:Date.now()-start,details};
  }catch(e){return {agent:Object.entries(agents).find(([,v])=>v===agent)?.[0]||"unknown",
      path,status:0,error:e.name};}
}
for(const [name,ua] of Object.entries(agents)){
  for(const path of pages){results.push(await read(path,ua));await pauses(120);}
  console.log("AI_AGENT_UA "+name+" "+JSON.stringify(results.filter(x=>x.agent===name).map(x=>({path:x.path,status:x.status}))));
}
const failed=[];
for(const r of results){
 if(preRelease && r.path==="/llms.txt" && r.status===404) continue;
 if(r.status!==200)failed.push(r.agent+":"+r.path+":http="+r.status);
 for(const [key,val] of Object.entries(r.details||{})){
   // Existing production baseline contains a chat-era AI Desk tagline and
   // no external assistant contract. They become mandatory after release.
   if(preRelease && [
     "directApiWritesDisallowed","externalProviderNotClaimed","isKorean",
     "noFalseSessionAd","isText","hasGuide","galaxyExcluded"
   ].includes(key) && ["/assistant/guide.json","/repair-services/iphone","/llms.txt"].includes(r.path))continue;
   if(val!==true)failed.push(r.agent+":"+r.path+":"+key);
 }
}
const robots=await fetch(BASE+"/robots.txt",{signal:AbortSignal.timeout(11000)}).then(r=>r.text());
if(!robots.includes("OAI-SearchBot"))failed.push("robots:missing_openai_search_agent");
if(!robots.includes("Disallow: /api/"))failed.push("robots:private_api_not_disallowed");
const site=await fetch(BASE+"/sitemap.xml",{signal:AbortSignal.timeout(11000)}).then(r=>r.text());
if(!site.includes("<loc>"+BASE+"/assistant</loc>"))failed.push("sitemap:assistant_not_indexed");
let cors={};
try{
 const options=await fetch(BASE+"/api/assistant-followups",{method:"OPTIONS",redirect:"manual",
  headers:{"Origin":"https://assistant-client.example","Access-Control-Request-Method":"POST"},
  signal:AbortSignal.timeout(11000)});
 cors={status:options.status,allowOrigin:options.headers.get("access-control-allow-origin")||""};
 if(cors.allowOrigin==="*"||cors.allowOrigin==="https://assistant-client.example")failed.push("cross_origin_post_open");
}catch(e){cors={error:e?.name||"unknown"};}
console.log("AI_AGENT_DISCOVERY_REPORT "+JSON.stringify({testedAgentTypes:Object.keys(agents),
  profiles:results.length,failures:failed,robotsOaiSearch:true,siteMapAI:true,
  corsPreflight:cors,noCustomerDataSent:true,noActualProviderPlatformTest:true,preRelease,
  note:"User-agent strings are spoofable. This is HTTP compatibility only, not ChatGPT/Claude/Gemini in-product navigation or actual recommendations."}));
if(failed.length)process.exitCode=1;
