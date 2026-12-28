import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {branchSeo, seolleungWeekdayHours} from "../src/lib/branchSeo.js";

const file=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("new AI Desk SEO title uses real approved products, with one canonical and no live pricing promise",()=>{
 const page=file("src/app/assistant/page.js");
 assert.match(page,/아이폰·아이패드·서피스 수리 상담 AI Desk \| 아이스마일어게인/);
 assert.match(page,/const canonical = "https:\/\/www\.ismileagain\.co\.kr\/assistant"/);
 assert.match(page,/alternates: \{ canonical \}/);
 assert.match(page,/기기별 공개 수리 정보를 확인하고, 필요한 질문만 담당자에게 문의하세요/);
 assert.match(page,/정확한 수리비·부품 재고·일정은 담당자 확인 후 안내/);
 assert.match(page,/갤럭시 제품군은 취급하지 않습니다/);
 assert.match(page,/유료 AI 모델을 호출하지 않습니다/);
 assert.match(page,/고객 동의 후 성함·연락처/);
 assert.match(page,/예약을 자동 확정하지 않습니다/);
 assert.match(page,/생성형 AI 채팅/);
 assert.match(page,/비활성화 \(유료 모델 없음\)/);
});
test("AI Desk public quick links expose useful service and real branch pages without query spam",()=>{
 const page=file("src/app/assistant/page.js");
 const expected=["iphone","ipad","surface","macbook"];
 for(const slug of expected)assert.ok(page.includes(`<Link href="/repair-services/${slug}"`),slug);
 for(const slug of ["seolleung","gangbyeon"])assert.ok(page.includes(`<Link href="/branches/${slug}"`),slug);
 assert.match(page,/deskQuickLinks/);
 const css=file("src/app/assistant/page.module.css");
 assert.match(css,/\.deskQuickLinks\{/);
 assert.match(css,/@media\(max-width:540px\)\{\.deskQuickLinks/);
 assert.match(css,/\.deskHeroCaption/);
});
test("home has Korean AI Desk CTA while existing SEO title stays verbatim",()=>{
 const home=file("src/app/page.js");
 assert.match(home,/AI Desk · 기기별 수리 기본 안내·담당자 확인/);
 assert.match(home,/아이폰·아이패드·맥북·서피스·레노버 전문 수리센터 \| 아이스마일어게인/);
 assert.match(home,/href="\/assistant\?entry=homepage"/);
});
test("Seolleung local FAQ answers observed Gangnam iPhone repair intent using established facts only",()=>{
 const page=file("src/app/branches/[slug]/page.js");
 assert.match(page,/seo\.slug === "seolleung"/);
 assert.match(page,/강남에서 아이폰 액정 수리를 문의하려면 어디로 방문하면 되나요/);
 assert.match(page,/\$\{seo\.address1\} \$\{seo\.address2\}/);
 assert.match(page,/\$\{seo\.businessHours\.weekdays\}/);
 assert.match(page,/정확한 모델명과 액정 파손·터치·화면 표시 증상/);
 assert.match(page,/수리비·부품 재고·작업 시간은 담당자 확인 후 안내/);
 assert.match(page,/\/assistant\?entry=branch&branch=\$\{seo\.slug\}#agent-inquiry/);
 assert.equal(seolleungWeekdayHours,"10:30~19:30");
 assert.equal(branchSeo.gangbyeon.businessHours.weekdays,"월요일~금요일 10:30~19:00 / 토요일 10:00~18:00");
 assert.equal(branchSeo.sindorim.businessHours.weekdays,"월요일~토요일 10:30~19:00");
});
test("SEO preserves the existing main branch URL and all prohibited private indexing paths",()=>{
 const sitemap=file("src/app/sitemap.js");
 assert.match(sitemap,/url: `\$\{baseUrl\}\/assistant`/);
 assert.doesNotMatch(sitemap,/url: `\$\{baseUrl\}\/api\/assistant-followups/);
 const robots=file("src/app/robots.js");
 assert.match(robots,/userAgent: "OAI-SearchBot"/);
 assert.match(robots,/disallow: \["\/admin\/", "\/api\/"\]/);
 const page=file("src/app/assistant/page.js");
 assert.doesNotMatch(page,/100% 보장|검색 1위 보장|오늘 예약 확정/);
});
