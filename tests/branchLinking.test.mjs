import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  branchSeo,
  branchSlugs,
  seolleungWeekdayHours,
  getBranchCanonicalUrl,
  getBranchLocalBusinessJsonLd,
} from "../src/lib/branchSeo.js";

test("Gangbyeon adds the district to search results and preserves the local branch identity", () => {
  const branch = branchSeo.gangbyeon;
  assert.equal(branch.title, "광진구 아이폰 수리·아이패드 수리 | 아이스마일어게인 강변점");
  assert.match(branch.description, /광진구 강변역 1번 출구에서 도보 약 3분/);
  assert.ok(branch.description.includes(branch.address2));
  assert.equal(branch.h1, "광진구 아이폰 수리·아이패드 수리");
  assert.equal(branch.name, "아이스마일어게인 강변점");
  assert.equal(branch.phone, "02-3424-5295");
  assert.equal(getBranchCanonicalUrl(branch), "https://www.ismileagain.co.kr/branches/gangbyeon");
  assert.equal(branch.naverMap, "https://map.naver.com/p/entry/place/31476004");
});

test("Nearby area directions point to the real Gangbyeon branch", () => {
  assert.deepEqual(branchSeo.gangbyeon.visitAreas.map(({ name }) => name), ["구의동", "광장동", "잠실", "건대입구", "성수"]);
  for (const area of branchSeo.gangbyeon.visitAreas) {
    assert.match(area.description, /강변역/);
    assert.match(area.description, /20호/);
  }
  assert.deepEqual(branchSlugs, ["gangbyeon", "seolleung", "sindorim"]);
});

test("Gangbyeon keeps visible hours without publishing inaccurate recurring hours", () => {
  assert.equal(
    branchSeo.gangbyeon.businessHours.weekdays,
    "월요일~금요일 10:30~19:00 / 토요일 10:00~18:00",
  );
  assert.match(branchSeo.gangbyeon.businessHours.closed, /둘째·넷째 화요일 휴무/);

  const gangbyeonJsonLd = getBranchLocalBusinessJsonLd(branchSeo.gangbyeon);
  assert.equal("openingHoursSpecification" in gangbyeonJsonLd, false);

  for (const slug of ["seolleung", "sindorim"]) {
    const branchJsonLd = getBranchLocalBusinessJsonLd(branchSeo[slug]);
    assert.ok(Array.isArray(branchJsonLd.openingHoursSpecification));
    assert.ok(branchJsonLd.openingHoursSpecification.length > 0);
  }
});

test("Seolleung description and parking use confirmed operating conditions", () => {
  assert.match(branchSeo.seolleung.description, /10:30~19:30/);
  assert.match(branchSeo.seolleung.description, /매장 등록 시 1시간/);
  assert.match(branchSeo.seolleung.description, /2\.3m/);
  assert.match(branchSeo.seolleung.businessHours.closed, /대체공휴일/);
  assert.equal(
    branchSeo.seolleung.openingHoursSpecification[0].closes,
    "19:30",
  );
});

test("Branch map identities point to each verified shop and preserve building directions", () => {
  const branch = branchSeo.seolleung;
  const local = getBranchLocalBusinessJsonLd(branch);
  const [schedule] = local.openingHoursSpecification;
  assert.equal(seolleungWeekdayHours, "10:30~19:30");
  assert.equal(branch.businessHours.weekdays, `월요일~금요일 ${schedule.opens}~${schedule.closes}`);
  assert.deepEqual(schedule.dayOfWeek, ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
  assert.deepEqual(local.sameAs, [
    "https://map.naver.com/p/entry/place/20557661",
    "https://www.google.com/maps?cid=4236514501865583590",
  ]);
  assert.equal(local.hasMap, branch.naverMap);
  const route = new URL(branch.googleDirections);
  assert.equal(route.searchParams.get("destination"), `${branch.address1} 샹제리제센터`);
  const { gangbyeon, sindorim } = branchSeo;
  assert.deepEqual(getBranchLocalBusinessJsonLd(gangbyeon).sameAs, [
    gangbyeon.naverMap,
    "https://www.google.com/maps?cid=7559912982983236622",
  ]);
  assert.deepEqual(getBranchLocalBusinessJsonLd(sindorim).sameAs, [sindorim.naverMap]);
  assert.equal(gangbyeon.googleDirections, undefined);
  assert.equal(sindorim.googleDirections, undefined);
  assert.equal(branchSeo.sindorim.openingHoursSpecification.at(-1).closes, "19:00");
  for (const device of ["iphone", "ipad", "surface"]) {
    const path = new URL(`../src/app/landing/seolleung/${device}/page.js`, import.meta.url);
    const source = readFileSync(path, "utf8");
    assert.ok(source.includes("월~금 {seolleungWeekdayHours}"));
    assert.doesNotMatch(source, /10:30~19:00/);
  }
});

test("Branch pages connect both owned blogs with descriptive labels", () => {
  const source = readFileSync(new URL("../src/app/branches/[slug]/page.js", import.meta.url), "utf8");
  assert.match(source, /https:\/\/notion38862\.tistory\.com\//);
  assert.match(source, /https:\/\/repaircheck-note\.tistory\.com\//);
  assert.match(source, /사진과 함께 보는 수리 기록/);
  assert.match(source, /고장 증상별 수리 전 점검 가이드/);
});

test("iPhone guides connect each district with its own cases and map", () => {
  const source = (path) => readFileSync(new URL("../src/app/" + path, import.meta.url), "utf8");
  const guide = source("branches/[slug]/page.js");
  const [sl, gb] = guide.split('id="branch-iphone-cases"')[1].split(") : (");
  for (const [shop, section, district, ids] of [
    [branchSeo.gangbyeon, gb, "광진구", [
      "iphone-16-battery-replacement", "iphone-15-pro-max-screen-damage-replacement-2",
      "iphone-15-pro-back-glass-damage-repair", "iphone-14-pro-battery-replacement",
    ]],
    [branchSeo.seolleung, sl, "강남구", [
      "iphone-screen-damage-replacement", "iphone-13-pro-screen-repair",
      "iphone-14-battery-replacement-2", "iphone-battery-repair-replacement",
    ]],
  ]) {
    const entity = getBranchLocalBusinessJsonLd(shop);
    assert.ok(entity.areaServed.some(({ name }) => name === district));
    assert.ok(shop.iphoneVisitLabel.includes(shop.shortName));
    assert.ok(shop.iphoneVisitLabel.includes("아이폰 수리"));
    assert.ok(source("page.js").includes("branchSeo." + shop.slug + ".googleMap"));
    for (const slug of ids) {
      const path = '/repair-cases/' + slug + '"';
      assert.ok(section.includes(path), slug);
      assert.equal(guide.split(path).length - 1, 1);
    }
  }
  assert.equal(getBranchLocalBusinessJsonLd(branchSeo.seolleung).alternateName, "선릉아이폰수리 아이스마일어게인");
  assert.match(source("branches/page.js"), /href=\{location\.googleMap\}/);
  assert.ok(source("branches/page.js").includes("/contact?branch=${branch.slug}"));
  assert.ok(source("repair-services/[slug]/page.js").includes('service.slug === "iphone" && seo.iphoneVisitLabel'));
  assert.ok(source("repair-cases/[slug]/page.js").includes('serviceHub?.href === "/repair-services/iphone"'));
});
