import assert from "node:assert/strict";
import test from "node:test";

import {
  getComputerCaseKind,
  getServiceCaseGroups,
  getIphoneModelGroups,
  getServiceEvidenceSlugs,
  matchesServiceCase,
} from "../src/lib/repairServiceCases.js";
import { getRepairService, getRepairServiceSlugs } from "../src/lib/repairServices.js";
import { isPublicRepairCaseSlug } from "../src/lib/publicRepairCases.js";

test("Apple hub matching uses recorded model before unrelated prose", () => {
  const item = { device: "아이패드", model: "아이패드 프로", title: "아이폰 수리도 가능한 센터" };
  assert.equal(matchesServiceCase(item, getRepairService("ipad")), true);
  assert.equal(matchesServiceCase(item, getRepairService("iphone")), false);
  assert.equal(matchesServiceCase({ title: "아이폰과 아이패드 수리" }, getRepairService("iphone")), false);
  assert.equal(matchesServiceCase({ title: "맥북 프로 키보드 수리" }, getRepairService("macbook")), true);
});

test("Y700 and Yoga Pad remain tablets even under a combined device category", () => {
  for (const model of ["Y700 4세대", "레노버 요가패드", "Yoga Tab", "TB373", "샤오신 패드"]) {
    assert.equal(getComputerCaseKind({ device: "노트북 및 태블릿", model }), "tablet", model);
  }
  assert.equal(matchesServiceCase({ device: "태블릿", model: "Y700 4세대" }, getRepairService("lenovo")), true);
});

test("notebook models and the reviewed Korean legacy case stay in notebook group", () => {
  for (const model of ["ThinkPad X1", "IdeaPad", "LG그램 16", "갤럭시북", "ASUS Zenbook", "HP EliteBook"]) {
    assert.equal(getComputerCaseKind({ device: "노트북·태블릿", model }), "notebook", model);
  }
  assert.equal(getComputerCaseKind({ device: "레노버", model: "레노버싱크", title: "레노버노트북 액정파손교체수리" }), "notebook");
});

test("unknown, contradictory, Apple and Surface cases do not become notebook evidence", () => {
  for (const item of [
    { model: "알 수 없는 제품" },
    { device: "노트북 태블릿", title: "액정 수리" },
    { model: "Y700 ThinkPad" },
    { device: "서피스", model: "Surface Laptop 3" },
    { device: "아이패드", model: "iPad Pro" },
    { device: "맥북", title: "노트북 수리" },
  ]) assert.equal(getComputerCaseKind(item), null);
});

test("metadata takes priority when a tablet case mentions a notebook in its title", () => {
  assert.equal(getComputerCaseKind({ device: "태블릿", model: "Y700", title: "노트북 수리 센터" }), "tablet");
  assert.equal(getComputerCaseKind({ device: "노트북", model: "ThinkPad", title: "태블릿도 수리" }), "notebook");
});

test("service groups split kinds, omit unsafe and duplicate URLs, and keep recent order", () => {
  const items = [
    { slug: "tablet-1", device: "레노버", model: "Y700" },
    { slug: "notebook-1", device: "레노버", model: "ThinkPad" },
    { slug: "tablet-1", device: "레노버", model: "Y700" },
    { slug: "../admin", device: "레노버", model: "ThinkPad" },
    { slug: "unknown", device: "레노버", model: "모델 확인 필요" },
    { slug: "tablet-2", device: "레노버", model: "요가패드" },
  ];
  const groups = getServiceCaseGroups(items, getRepairService("lenovo"));
  assert.deepEqual(groups.map(({ key, cases }) => [key, cases.map((item) => item.slug)]), [
    ["notebook", ["notebook-1"]],
    ["tablet", ["tablet-1", "tablet-2"]],
  ]);
});

test("a tablet-heavy recent feed cannot crowd notebooks out of their own group", () => {
  const tablets = Array.from({ length: 8 }, (_, i) => ({ slug: `tablet-${i}`, model: "레노버 Y700" }));
  const notebooks = Array.from({ length: 4 }, (_, i) => ({ slug: `notebook-${i}`, model: "레노버 ThinkPad" }));
  const groups = getServiceCaseGroups([...tablets, ...notebooks], getRepairService("lenovo"));
  assert.deepEqual(groups.map(({ key, cases }) => [key, cases.length]), [["notebook", 3], ["tablet", 3]]);
});

test("case evidence query accepts only valid linked case slugs and handles Korean URLs", () => {
  const slug = "레노버노트북-액정파손교체수리";
  const service = { focusCases: [{ links: [
    { href: `/repair-cases/${slug}` },
    { href: `/repair-cases/${encodeURIComponent(slug)}` },
    { href: "/repair-cases/iphone-example" },
    { href: "/repair-cases/a%2Fb" },
    { href: "/repair-cases/../admin" },
    { href: "/repair-cases/example?private=true" },
    { href: "https://elsewhere.example/repair-cases/example" },
    { href: "/admin" },
  ] }] };
  assert.deepEqual(getServiceEvidenceSlugs(service), [slug, "iphone-example"]);
});

test("curated service links stay public and only changed service hubs carry new dates", () => {
  for (const slug of getRepairServiceSlugs()) {
    const service = getRepairService(slug);
    assert.ok(getServiceEvidenceSlugs(service).every(isPublicRepairCaseSlug));
    if (slug !== "apple") assert.ok(getServiceEvidenceSlugs(service).length > 0, slug);
  }
  for (const slug of ["ipad", "macbook", "apple", "notebook-tablet"]) {
    assert.equal(getRepairService(slug).updatedAt, "2026-12-18", slug);
  }
  assert.equal(getRepairService("iphone").updatedAt, "2026-12-25");
  for (const slug of ["surface", "lenovo"]) {
    assert.equal(getRepairService(slug).updatedAt, "2026-12-03", slug);
  }
  assert.equal(getRepairService("macbook").showRecentCases, false);
});

test("iPad service FAQ only uses verified device evidence and safe guidance", () => {
  const service = getRepairService("ipad");
  const faq = service.focusCases.filter(({ title }) => title.endsWith("?"));
  assert.ok(faq.some(({ title }) => title.includes("유리만 깨졌다면")));
  assert.ok(faq.some(({ title }) => title.includes("배터리가 부푼")));

  const links = faq.flatMap(({ links }) => links.map(({ href }) => href));
  for (const slug of [
    "ipad-9th-screen-damage-replacement",
    "ipad-8th-screen-damage-replacement",
    "ipad-pro-9-7-71th-battery-swelling-screen-lifting-repair",
  ]) {
    assert.ok(links.includes("/repair-cases/" + slug), slug);
    assert.ok(getServiceEvidenceSlugs(service).includes(slug), slug);
  }

  assert.match(service.notice, /모델번호/);
  assert.match(service.notice, /충전·사용을 중단/);
  assert.match(service.notice, /점검 후/);
  assert.match(faq.map(({ description }) => description).join(" "), /담당자 확인/);
  assert.equal(service.title, "아이패드 액정·유리·배터리 수리 | 아이스마일어게인");
});

test("iPhone directory includes older repairs, not Apple Watch or conflicting devices", () => {
  const service = getRepairService("iphone");
  const base = { device: "애플", model: "아이폰13미니", title: "화면 점검" };
  const items = Array.from({ length: 28 }, (_, i) => ({ ...base, slug: "iphone-case-" + i }));
  const rows = [
    ...items, items[0],
    { ...base, slug: "../private" },
    { ...base, slug: "iphone-se-2", model: "애플워치 SE", symptom: "아이폰 연결" },
    { ...base, slug: "iphone-wrong", model: "아이패드" },
    { ...base, slug: "iphone-17", model: "iPhone 17 Pro" },
    { ...base, slug: "아이폰-배터리", model: "14 프로", device: "아이폰" },
    { ...base, slug: "iphone-xs", model: "아이폰 Xs" },
    { ...base, slug: "iphone-se", model: "아이폰se3" },
  ];
  assert.deepEqual(getIphoneModelGroups(rows, getRepairService("ipad")), []);
  const groups = getIphoneModelGroups(rows, service);
  assert.deepEqual(groups.map(g => [g.key, g.cases.length]), [[17,1],[14,1],[13,28],[10,1],[-1,1]]);
  assert.deepEqual(groups[2].cases, items);
  assert.equal(getServiceCaseGroups(rows, service)[0].cases.length, 6);
  assert.ok(service.models.some(m => m.includes("17 프로")));
  assert.ok(getServiceEvidenceSlugs(service).includes("iphone-17-pro-screen-damage-repair"));
  assert.ok(getServiceEvidenceSlugs(service).includes("iphone-15-pro-screen-touch-issue-replacement"));
});
