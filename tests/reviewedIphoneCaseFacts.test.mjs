import assert from "node:assert/strict";
import test from "node:test";
import { getLegacyRepairCaseTitle } from "../src/lib/legacyRepairCasePresentation.js";
import {
  applyRepairCasePublicPresentation,
  getRepairCasePublicFacts,
  REVIEWED_REPAIR_CASE_SLUGS,
} from "../src/lib/repairCasePublicFacts.js";
import { REVIEWED_IPHONE_SLUGS } from "../src/lib/reviewedIphoneCaseFacts.js";
import { makeRepairCaseRssDescription } from "../src/lib/rssFeed.js";

// Public example. Image ranges are deliberately omitted from this textual review.
const example = {
  "slug": "iphone-16-pro-back-glass-damage-replacement-2",
  "branch": "강변점",
  "title": "강변점 아이폰16프로 후면 유리 파손 후면 유리 교체 수리사례",
  "device": "아이폰",
  "model": "아이폰16프로",
  "seo_keyword": "후면 유리 교체",
  "symptom": "충격 후 후면 유리파손",
  "repair_content": "강변점 아이폰16프로 후면 유리 파손 수리사례입니다. 후면 유리 교체 작업을 진행했습니다.",
  "content_sections": [
    {
      "title": "접수 증상과 기기 상태",
      "content": "충격 후 후면 유리파손"
    },
    {
      "title": "점검 결과",
      "content": "기기 기능은 이상 없음. 후면만 파손된 상태"
    },
    {
      "title": "진행한 수리 작업",
      "content": "후면 유리 교체 작업"
    },
    {
      "title": "수리 후 기능 확인",
      "content": "모든 기능 정상 작동 확인 함"
    }
  ],
  "created_at": "2026-11-05T06:05:08Z"
};

test("the reviewed summary matches only unchanged public case text", () => {
  const row = structuredClone(example);
  const facts = getRepairCasePublicFacts(applyRepairCasePublicPresentation(row));
  assert.ok(facts.reviewed);
  assert.equal(facts.reviewedAt, "2026-12-25");
  assert.equal(facts.reviewedAtIso, "2026-12-25T05:05:00Z");
  assert.equal(facts.repairAction, "후면 유리 교체");
  assert.notEqual(facts.symptom, facts.repairAction);
  assert.match(facts.description, /아이폰 16 프로/);
  assert.equal(facts.replaceIntro, true);
  assert.ok(makeRepairCaseRssDescription(row).includes(facts.description));
  assert.ok(!makeRepairCaseRssDescription(row).includes(row.repair_content));
  assert.deepEqual(example, row);
  assert.deepEqual(getRepairCasePublicFacts({
    ...row, content_sections: JSON.stringify(row.content_sections),
  }), facts);
});

test("no revised action or completion claim survives a later editorial edit", () => {
  const edited = structuredClone(example.content_sections);
  edited[3].content = "추가 점검이 필요합니다.";
  for (const change of [
    { content_sections: edited },
    { content_sections: [] },
    // Adding the later Seolleung batch must not extend an older review window.
    { updated_at: "2026-12-25T05:05:01Z" },
    { updated_at: "2026-12-26T00:00:00Z" },
    { title: "새 제목" },
    { branch: "선릉점" },
    { seo_keyword: "현장 점검" },
    { symptom: "변경된 증상" },
    { repair_content: "" },
  ]) {
    const row = { ...example, ...change };
    assert.equal(getRepairCasePublicFacts(row), null);
    assert.equal(applyRepairCasePublicPresentation(row), row);
  }
});

test("review candidates are in the sitemap check but slugs alone supply no facts", () => {
  assert.equal(REVIEWED_IPHONE_SLUGS.length, 32);
  for (const slug of [
    "iphone-12-mini-battery-replacement",
    "iphone-13-pro-camera-lens",
    "iphone-15-pro-back-glass-damage-replacement-2",
  ]) {
    assert.ok(REVIEWED_IPHONE_SLUGS.includes(slug));
    assert.equal(getRepairCasePublicFacts({ ...example, slug, branch: "선릉점" }), null);
  }
  for (const slug of REVIEWED_IPHONE_SLUGS) {
    assert.ok(REVIEWED_REPAIR_CASE_SLUGS.includes(slug));
    assert.equal(getRepairCasePublicFacts({ slug }), null);
  }
});

test("title corrections preserve later manual wording", () => {
  for (const [slug, oldTitle] of [
    ["iphone-15-pro-screen-replacement", "강변점 아이폰15프로 15 프로의 화면이 나오지 않는 액정 교체 수리사례"],
    ["iphone-17-pro-repair", "강변점 아이폰17프로 충격을 받은 뒤 화면 전면 패널을 열기 위해 수리사례"],
  ]) {
    assert.match(getLegacyRepairCaseTitle(slug, oldTitle), /액정/);
    assert.doesNotMatch(getLegacyRepairCaseTitle(slug, oldTitle), /프로 15 프로|열기 위해/);
    assert.equal(getLegacyRepairCaseTitle(slug, "직접 작성한 새 제목"), "");
  }
});
