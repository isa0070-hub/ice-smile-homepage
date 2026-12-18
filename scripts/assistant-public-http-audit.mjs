// Read-only production SEO + crawler baseline for protected Preview release.
// Never writes to Vercel, GitHub production, Supabase, or the public website.
// GitHub Actions egress is used because the private Preview needs authentication.
import assert from "node:assert/strict";

const production="https://www.ismileagain.co.kr";
const preview="https://ice-smile-homepage-git-codex-ai-assista-a5a45a-hwany-s-projects.vercel.app";
const important=[
  {path:"/",seo:true},
  {path:"/branches/gangbyeon",seo:true},
  {path:"/branches/seolleung",seo:true},
  {path:"/repair-services/iphone",seo:true},
  {path:"/repair-services/ipad",seo:true},
  {path:"/repair-services/surface",seo:true},
  {path:"/repair-cases",seo:true},
  {path:"/contact",seo:false},
];
const agents={
  visitor:"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/127.0.0.0 Safari/537.36",
  googlebot:"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  naver_yeti:"Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
  mobile:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
};
function metaTag(html,name){
  return [...html.matchAll(/<meta\b[^>]*>/gi)]
    .map(x=>x[0]).find(t=>new RegExp('\\bname=["\\\']'+name+'["\\\']','i').test(t))?.match(/\bcontent=["']([^"']*)["']/i)?.[1]||"";
}
function getLink(html,rel){
  return [...html.matchAll(/<link\b[^>]*>/gi)]
    .map(x=>x[0]).find(t=>new RegExp('\\brel=["\\\']'+rel+'["\\\']','i').test(t))?.match(/\bhref=["']([^"']*)["']/i)?.[1]||"";
}
function firstTag(html,tag){
  const match=html.match(new RegExp("<"+tag+"\\b[^>]*>([\\s\\S]*?)<\\/"+tag+">","i"));
  return (match?.[1]||"").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/\s+/g," ").trim();
}
async function probe(url,userAgent,redirect="follow"){
  try{
    const res=await fetch(url,{method:"GET",redirect,headers:{"User-Agent":userAgent,"Accept":"text/html,application/xml,text/plain;q=0.9,*/*;q=0.7"},signal:AbortSignal.timeout(11000)});
    const body=(await res.text()).slice(0,700_000);
    return {ok:res.ok,status:res.status,finalUrl:res.url,location:res.headers.get("location")||"",type:res.headers.get("content-type")||"",
      title:firstTag(body,"title"),h1:firstTag(body,"h1"),canonical:getLink(body,"canonical"),
      description:metaTag(body,"description"),robots:metaTag(body,"robots"),body};
  }catch(e){return {ok:false,status:0,error:e?.name||"network_error",body:""};}
}
function publicView(r){const {body,...rest}=r;return rest;}
let failures=0;
console.log("RELEASE_HTTP_AUDIT_START "+JSON.stringify({source:"production_public_http_read_only",pages:important.length,agents:Object.keys(agents)}));
for(const page of important){
  const by={};
  for(const [name,agent] of Object.entries(agents)){
    by[name]=await probe(production+page.path,agent);
  }
  const baseline=by.visitor;
  let issues=[];
  if(baseline.status!==200)issues.push("production_public_http_not_200");
  if(page.seo&&baseline.status===200){
    if(!baseline.title)issues.push("missing_title");
    if(!baseline.h1)issues.push("missing_h1");
    if(!baseline.canonical)issues.push("missing_canonical");
    if(!baseline.description)issues.push("missing_description");
    if(/noindex/i.test(baseline.robots))issues.push("unexpected_noindex");
  }
  for(const name of ["googlebot","naver_yeti","mobile"]){
    const r=by[name];
    if(r.status!==baseline.status)issues.push(name+"_status_diff");
    if(page.seo&&r.status===200&&baseline.status===200){
      for(const key of ["title","canonical","h1","description"]){
        if(r[key]!==baseline[key])issues.push(name+"_"+key+"_mismatch");
      }
    }
  }
  failures+=issues.length>0?1:0;
  console.log("RELEASE_HTTP_PAGE "+JSON.stringify({path:page.path,issues,views:Object.fromEntries(Object.entries(by).map(([k,v])=>[k,publicView(v)]))}));
}
const robots=await probe(production+"/robots.txt",agents.visitor);
const sitemap=await probe(production+"/sitemap.xml",agents.visitor);
const previewResult=await probe(preview+"/assistant?trial_mode=public_guide",agents.visitor,"manual");
const productionAssistant=await probe(production+"/assistant",agents.visitor,"manual");
console.log("RELEASE_HTTP_OTHER "+JSON.stringify({
  robots:{status:robots.status,contentType:robots.type,hasSitemap:/sitemap:/i.test(robots.body)},
  sitemap:{status:sitemap.status,contentType:sitemap.type,isXml:/<urlset|<sitemapindex/i.test(sitemap.body)},
  preview:{status:previewResult.status,authRedirect:previewResult.location.includes("vercel"),url:previewResult.finalUrl},
  productionAssistant:{status:productionAssistant.status,location:productionAssistant.location},
}));
if(robots.status!==200||sitemap.status!==200)failures++;
if(important.some(p=>p.seo)&&failures)throw Error("Production SEO release gate BLOCKED; failures="+failures);
console.log("RELEASE_HTTP_AUDIT_PASS production visitor/Googlebot/Yeti/mobile metadata match. Note: this is NOT Lighthouse LCP/CLS.");
