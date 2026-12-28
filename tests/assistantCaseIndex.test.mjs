import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildAssistantCaseIndex,
  findAssistantCases,
  getAssistantCaseIssue,
  getAssistantCaseIssues,
  normalizeAssistantCaseModel,
} from "../src/lib/assistantCaseIndex.js";
import { advanceGuide } from "../src/lib/assistantDialogue.js";

const example = {
  slug: "iphone-16-pro-back-glass-damage-replacement-2",
  branch: "강변점",
  device: "아이폰",
  model: "아이폰16프로",
  symptom: "충격 후 후면 유리파손",
};
const context = {
  family: "iphone", model: "iPhone 16 Pro", turns: ["뒷판이 깨졌어요"], branch: "gangbyeon",
};

test("index projects structured public tokens only and filters out invalid data", () => {
  const rows = buildAssistantCaseIndex([
    { ...example, title: "개인 이름", price: 123456, symptom: "후면 유리 010-0000-0000" },
    example, null, { ...example, slug: "mismatch", device: "아이패드" },
    { ...example, slug: "no-model", model: "" },
    { ...example, slug: "unknown", branch: "지점 불명" },
    { ...example, slug: "excluded", model: "갤럭시 북" },
    { ...example, slug: "no-symptom", symptom: "" },
    ...["", ".", "..", "/other", "../login", "x%2fy", "?a", "x#y", "a@b.co", "010-0000-0000"]
      .map(slug => ({ ...example, slug })),
  ]);
  assert.deepEqual(rows, [{
    slug: example.slug, family: "iphone", model: "iphone16pro", issue: "backGlass", branch: "gangbyeon",
  }]);
  assert.deepEqual(findAssistantCases(context, rows), [{
    href: "/repair-cases/" + example.slug, label: "강변점 · iPhone 16 Pro · 후면 파손",
  }]);
});

test("matching requires exact model, family, topic and selected branch", () => {
  const rows = buildAssistantCaseIndex([example]);
  for (const change of [
    { model: "" }, { model: "아이폰 16 프로 맥스" }, { family: "ipad" },
    { turns: ["아이폰 16 프로와 아이폰 15 프로 둘 다 뒷판이 깨졌어요"] },
    { turns: ["전면 액정 파손"] }, { turns: [] }, { conflict: true }, { branch: "seolleung" },
  ]) {
    assert.deepEqual(findAssistantCases({ ...context, ...change }, rows), []);
  }
  for (const invalid of [null, {}, [null], [{ ...rows[0], slug: "//example.org" }]]) {
    assert.deepEqual(findAssistantCases(context, invalid), []);
  }
  assert.deepEqual(findAssistantCases(null, rows), []);
  assert.match(findAssistantCases({ ...context, branch: "" }, rows)[0].label, /^강변점/);
});

test("a two-turn LG screen question neither borrows another SKU nor another brand’s case", () => {
  const first = advanceGuide(null, "엘지그램 노트북 액정이 깨졌는데 교체 가능한가요?");
  const next = advanceGuide(first.context,
    "모델명은 16Z90R-GA56K입니다. 터치 기능이 없는 모델이고, 떨어뜨린 뒤 화면에 세로줄과 검은 얼룩이 생겼어요. 선릉점에서 당일 교체할 수 있을까요?");
  const row = { device: "노트북", model: "LG 그램 16Z90R-GA56K", branch: "선릉점", symptom: "액정 파손", slug: "그램-액정" };
  const others = buildAssistantCaseIndex([
    { ...row, slug: "other-suffix", model: "LG 그램 16Z90R-GA56L" },
    { ...row, slug: "partial", model: "LG 그램 16Z90R" },
    { ...row, slug: "lenovo", model: "레노버 ThinkPad X1 Carbon" },
  ]);
  assert.deepEqual(findAssistantCases(next.context, others), []);
  const found = findAssistantCases(next.context, others.concat(buildAssistantCaseIndex([row])));
  assert.equal(found.length, 1);
  assert.equal(found[0].href, "/repair-cases/" + encodeURIComponent(row.slug));
  assert.match(found[0].label, /16Z90R-GA56K/);
});

test("preserve model variants and split reported issues without turning normal functions into faults", () => {
  assert.equal(normalizeAssistantCaseModel("서피스 프로 7+"), "surfacepro7+");
  assert.equal(normalizeAssistantCaseModel("아이폰 15 프로 맥스"), "iphone15promax");
  assert.notEqual(normalizeAssistantCaseModel("16Z90R-GA56K"), normalizeAssistantCaseModel("16Z90RGA56K"));
  assert.deepEqual(getAssistantCaseIssues("후면 유리 파손"), ["backGlass"]);
  assert.deepEqual(getAssistantCaseIssues("뒷유리 파손"), ["backGlass"]);
  assert.deepEqual(getAssistantCaseIssues("카메라 렌즈 유리 파손과 후면 유리 파손"), ["camera", "backGlass"]);
  assert.deepEqual(getAssistantCaseIssues("침수 이력은 없고 배터리는 정상인데 액정 세로줄"), ["screen"]);
  assert.deepEqual(getAssistantCaseIssues("배터리가 아니라 충전 단자 문제"), ["charging"]);
  assert.deepEqual(getAssistantCaseIssues("키보드와 힌지 수리"), ["hinge", "keyboard"]);
  assert.deepEqual(getAssistantCaseIssues("침수 후 전원이 안 켜짐"), ["liquid", "power"]);
  assert.equal(getAssistantCaseIssue("방문 가능한가요?"), "");
  assert.equal(getAssistantCaseIssue(null), "");
});

test("a single article topic outranks incidental prose and Surface Pro 7 Plus stays distinct", () => {
  const rows = buildAssistantCaseIndex([{
    ...example, slug: "screen", title: "아이폰 16 프로 액정 교체", symptom: "카메라로 쓰다가 액정 파손",
  }, {
    slug: "surface-plus", branch: "강변점", device: "서피스", model: "서피스프로7플러스(1960)", symptom: "배터리 성능 저하",
  }]);
  assert.equal(rows[0].issue, "screen");
  assert.equal(rows[1].model, "surfacepro7+");
  const query = { ...context, family: "surface", turns: ["배터리 교체 가능할까요?"] };
  for (const model of ["Surface Pro 7 Plus", "서피스 프로 7+", "서피스프로7플러스"]) {
    assert.equal(findAssistantCases({ ...query, model }, rows).length, 1);
  }
  assert.deepEqual(findAssistantCases({ ...query, model: "서피스 프로 7" }, rows), []);
  assert.doesNotMatch(JSON.stringify(rows), /카메라로|교체|성능 저하/);
});

test("at most two distinct links have distinguishable labels", () => {
  const rows = buildAssistantCaseIndex(["one", "two", "three"].map(slug => ({ ...example, slug })));
  const matches = findAssistantCases(context, [rows[0], ...rows]);
  assert.deepEqual(matches.map(item => item.href), ["/repair-cases/one", "/repair-cases/two"]);
  assert.notEqual(matches[0].label, matches[1].label);
});

test("case route is a bounded, anonymous public archive projection invalidated on admin edits", () => {
  const src = readFileSync(new URL("../src/app/api/assistant/cases/route.js", import.meta.url), "utf8");
  assert.match(src, /from\("repair_cases"\)/);
  assert.match(src, /select\("slug,branch,device,model,symptom,title"\)/);
  assert.match(src, /PUBLIC_REPAIR_CASES_CACHE_TAG/);
  assert.match(src, /"X-Robots-Tag": "noindex, nofollow"/);
  assert.match(src, /"Cache-Control": "no-store"/);
  assert.match(src, /async function GET\(\)/);
  assert.match(src, /status: 503/);
  assert.doesNotMatch(src, /supabaseAdmin|searchParams|cookies\(|function POST|console\./);
});
