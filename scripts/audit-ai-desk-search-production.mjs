// Production AI Desk SEO release acceptance: read-only HTTP with crawler UAs.
// User-agents are simulated. No search ranking or real provider crawling claim.
const base="https://www.ismileagain.co.kr";
const paths=["/","/assistant","/branches/seolleung","/branches/gangbyeon",
 "/repair-services/iphone","/repair-services/ipad","/repair-services/surface"];
const agents={
 desktop:"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36",
 mobile:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1",
 googlebot:"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
 naverYeti:"Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
 oaiSearchBot:"Mozilla/5.0 (compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot)"
};
async function read(path,ua){
 try {
 const r=await fetch(base+path,{headers:{"User-Agent":ua,"Accept":"text/html,application/json,text/xml,text/plain"},
    signal:AbortSignal.timeout(15000),cache:"no-store"});
 const body=(await r.text()).slice(0,250000);
 const m=body.match(/<title>([^<]*)<\/title>/i);
 const canonical=body.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1]||"";
 return {status:r.status,body,title:m?.[1]||"",canonical};
 }catch(e){return {status:0,body:"",error:e.name,title:"",canonical:""};}
}
const failed=[],summary=[];
for(const path of paths){
 const by={};
 for(const [name,ua] of Object.entries(agents))by[name]=await read(path,ua);
 const d=by.desktop;
 for(const [name,r] of Object.entries(by)){
  if(r.status!==200)failed.push(path+":"+name+":status="+r.status);
  if(r.title!==d.title)failed.push(path+":"+name+":title_changed");
  if(r.canonical!==d.canonical)failed.push(path+":"+name+":canonical_changed");
 }
 if(path==="/assistant"){
  if(!d.title.includes("아이폰·아이패드·서피스 수리 상담 AI Desk"))failed.push("desk_title_missing");
  for(const term of ["아이폰·아이패드·서피스 수리 상담 안내","기기별 공개 수리 정보를 확인하고","수리비·부품 재고·일정은 담당자 확인 후","갤럭시 제품군은 취급하지 않습니다","/repair-services/iphone","/repair-services/ipad","/repair-services/surface","/branches/seolleung","/branches/gangbyeon"]){
   if(!d.body.includes(term))failed.push("desk_missing:"+term);
  }
  if(!d.canonical.includes(base+"/assistant"))failed.push("desk_canonical_wrong");
 }
 if(path==="/"){
  if(!d.body.includes("AI Desk · 기기별 수리 기본 안내·담당자 확인"))failed.push("homepage_ai_cta_not_updated");
  if(!d.title.includes("아이폰·아이패드·맥북·서피스 전문 수리센터"))failed.push("homepage_title_changed");
 }
 if(path==="/branches/seolleung"){
  if(!d.body.includes("강남에서 아이폰 액정 수리를 문의하려면 어디로 방문하면 되나요?"))failed.push("seolleung_faq_absent");
  if(!d.body.includes("10:30~19:30"))failed.push("seolleung_hours_changed");
  if(!d.title.includes("강남아이폰수리·강남아이패드수리"))failed.push("seolleung_organic_title_changed");
 }
 if(path.startsWith("/branches/")&&!d.body.includes("/assistant?entry=branch"))failed.push(path+":missing_local_ai_desk_link");
 summary.push({path,desktop:d.status,agentStatuses:Object.fromEntries(Object.entries(by).map(([n,v])=>[n,v.status])),title:d.title,canonical:d.canonical});
}
const sitemap=await read("/sitemap.xml",agents.desktop);
const robots=await read("/robots.txt",agents.desktop);
const guide=await read("/assistant/guide.json",agents.desktop);
if(sitemap.status!==200||!sitemap.body.includes("<loc>"+base+"/assistant</loc>"))failed.push("sitemap_assistant_missing");
if(robots.status!==200||!robots.body.includes("OAI-SearchBot")||!robots.body.includes("Disallow: /api/"))failed.push("robots_access_unknown");
let contract=null;
try{contract=JSON.parse(guide.body)}catch{failed.push("guide_json_invalid");}
if(guide.status!==200||contract?.model_free_mode!==true||contract?.chat?.available!==false||
  contract?.excluded_repair_products?.repair_accepted!==false||
  contract?.external_customer_ai_integration?.provider_agent_app_compatibility_unverified!==true){
   failed.push("production_guidance_safety_mismatch");
}
console.log("PRODUCTION_AI_DESK_SEO_AUDIT "+JSON.stringify({
 environment:"www.ismileagain.co.kr",pages:summary.length,agentProfiles:Object.keys(agents),
 httpChecks:summary.length*Object.keys(agents).length,results:summary,
 sitemapStatus:sitemap.status,robotsStatus:robots.status,publicGuideStatus:guide.status,
 failures:failed,noWrites:true,noCustomerData:true,noRealProviderPlatformTest:true,
 note:"These are simulated User-Agent header tests, not actual Google indexing or ChatGPT recommendations."
}));
if(failed.length)process.exitCode=1;
