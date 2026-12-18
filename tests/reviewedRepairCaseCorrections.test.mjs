import assert from "node:assert/strict";
import test from "node:test";
import {
  applyReviewedRepairCaseCorrections,
  applyReviewedRepairCaseImageCorrections,
  REVIEWED_CASE_CORRECTION_SLUGS,
} from "../src/lib/reviewedRepairCaseCorrections.js";
import { getRepairCasePublicFacts } from "../src/lib/repairCasePublicFacts.js";
import { parseRepairCaseContentSections } from "../src/lib/repairCaseAuthoring.js";

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(deepFreeze);
  return value;
}

// Public-display reproduction from the 2026-12-11 audit, not real DB records.
// The body strings reproduce the observed four stages; storage shapes below
// deliberately exercise possible reader formats without claiming DB provenance.
function iphoneFixture(explicit = false) {
  const summaries = [
    "충격을 받은 뒤 화면 내용을 볼 수 없고 지지직거리는 표시만 나타나는 아이폰 17 프로",
    "디스플레이의 표시 불량과 하우징 네 모서리의 찌그러짐을 확인했습니다. 화면 손상으로 수리 전 기능 점검을 진행할 수 없는 상태였습니다",
    "전면 패널을 열기 위해 기기를 분리 장비에 고정한 모습입니다. 화면에 흡착 장치를 부착하고 패널 개방을 진행했습니다",
    "액정 교체와 조립을 마친 뒤 화면이 정상적으로 표시되는 것을 확인했습니다",
  ];
  const titles = ["접수 증상과 기기 상태", "점검 결과", "진행한 수리 작업", "수리 후 기능 확인"];
  const details = [
    "화면 손상으로 사용 불가 상태",
    "화면 상태로 인해 기기 점검 불가. 수리 이후 체크하기로함",
    "수리를 위해 기기 분해 진행. 이미 손상된 패널이라 분해는 신속하게 이뤄짐",
    "현장 특이사항: 비활성화 상태 유무, 수리 이후 전반적인 점검이 필요했고 하우징 보정이 필요한 상태의 제품\n\n이어서 수리 전 화면 손상으로 진행하지 못했던 기능 점검을 실시했습니다. 점검한 기능이 모두 정상적으로 작동하는 것을 확인한 뒤 기기를 출고했습니다.",
  ];
  return {
    slug: "iphone-17-pro-repair",
    title: "강변점 아이폰17프로 충격을 받은 뒤 화면 전면 패널을 열기 위해 수리사례",
    branch: "강변점", device: "아이폰", model: "아이폰17프로",
    symptom: summaries[0], seo_keyword: summaries[2],
    repair_content: "공개 소개 문장은 보존합니다.",
    image_url: "https://example.test/iphone-17-pro.jpg",
    alt_text: "아이폰17프로 입고 당시 후면 사진",
    content_sections: titles.map((title, index) => ({
      title,
      content: `${summaries[index]}\n\n${details[index]}`,
      ...(explicit ? { fact_summary: summaries[index] } : {}),
      image_start: index + 1, image_end: index + 1,
      custom_flag: `preserve-${index}`,
    })),
  };
}

function t490sFixture() {
  return {
    slug: "lenovo-ideapad-49-battery-replacement",
    title: "레노버 아이디어패드 T490s 배터리 교체 사례",
    device: "레노버", model: "아이디어패드 t490s", branch: "선릉점",
    symptom: "레노버 아이디어패드 T490s 충전기 분리 시 꺼짐",
    repair_content: "Lenovo IdeaPad T490s 배터리 교체. 다른 IdeaPad 3 제품과는 구분합니다.\n[이전 주소](/repair-cases/lenovo-ideapad-49-battery-replacement)\nhttps://example.test/IdeaPad/T490s.jpg",
    alt_text: "레노버 아이디어패드 t490s 수리 사진",
    image_url: "https://example.test/IdeaPad/T490s.jpg",
    content_sections: [{
      title: "아이디어패드 T490s 점검",
      content: "Lenovo IdeaPad T490s를 확인했습니다. IdeaPad 3는 다른 기기입니다.",
      fact_summary: "아이디어패드 T490s 점검 기록",
      image_start: 1, image_end: 2,
      image_url: "https://example.test/IdeaPad/T490s-2.jpg", custom_flag: "keep",
    }],
  };
}

test("the exported allowlist contains only the two bounded review targets", () => {
  assert.deepEqual(REVIEWED_CASE_CORRECTION_SLUGS, [
    "iphone-17-pro-repair", "lenovo-ideapad-49-battery-replacement",
  ]);
  assert.ok(Object.isFrozen(REVIEWED_CASE_CORRECTION_SLUGS));
});

test("T490s family correction preserves source rows, URL identity and other IdeaPad models", () => {
  const source = deepFreeze(t490sFixture());
  const after = applyReviewedRepairCaseCorrections(source);
  assert.match(after.title, /레노버 씽크패드 T490s/u);
  assert.equal(after.model, "씽크패드 t490s");
  assert.match(after.repair_content, /Lenovo ThinkPad T490s/u);
  assert.match(after.repair_content, /다른 IdeaPad 3 제품/u);
  assert.match(after.repair_content, /\/repair-cases\/lenovo-ideapad-49-battery-replacement/u);
  assert.match(after.repair_content, /https:\/\/example.test\/IdeaPad\/T490s.jpg/u);
  assert.equal(after.slug, source.slug);
  assert.equal(after.image_url, source.image_url);
  assert.match(after.alt_text, /씽크패드 t490s/u);
  assert.match(after.content_sections[0].fact_summary, /씽크패드 T490s/u);
  assert.match(after.content_sections[0].content, /IdeaPad 3는 다른/u);
  assert.equal(after.content_sections[0].image_url, source.content_sections[0].image_url);
  assert.equal(after.content_sections[0].custom_flag, "keep");
  assert.equal(source.model, "아이디어패드 t490s");
  assert.equal(applyReviewedRepairCaseCorrections(after), after);
});

test("T490s review requires its exact slug, recorded model and Lenovo identity", () => {
  for (const patch of [
    { slug: "another-t490s-case" },
    { model: "아이디어패드 T490" },
    { model: "아이디어패드 T490s Gen 2" },
    { model: "ThinkPad T14", title: t490sFixture().title },
    { model: "T490s", device: "HP" },
    { model: "", device: "레노버" },
  ]) {
    const item = deepFreeze({ ...t490sFixture(), ...patch });
    assert.equal(applyReviewedRepairCaseCorrections(item), item, JSON.stringify(patch));
  }
});

test("T490s text correction preserves wrapped and encoded section shapes", () => {
  const entries = t490sFixture().content_sections;
  for (const container of [
    { sections: entries, revision: 7 },
    { content_sections: entries },
    { first: entries[0] },
    JSON.stringify(entries),
    JSON.stringify(JSON.stringify({ sections: entries, revision: 7 })),
  ]) {
    const source = deepFreeze({ ...t490sFixture(), content_sections: container });
    const after = applyReviewedRepairCaseCorrections(source);
    assert.equal(typeof after.content_sections, typeof container);
    assert.equal(parseRepairCaseContentSections(after.content_sections)[0].fact_summary, "씽크패드 T490s 점검 기록");
    assert.equal(applyReviewedRepairCaseCorrections(after), after);
  }
});

test("reviewed T490s image text changes without altering image identities or order", () => {
  const item = deepFreeze(t490sFixture());
  const images = deepFreeze([
    { id: "a", image_url: "https://example.test/IdeaPad/T490s.jpg", alt_text: "아이디어패드 T490s 배터리", description: "Lenovo IdeaPad T490s 내부" },
    { id: "b", image_url: "https://example.test/second.jpg", alt_text: "IdeaPad 3 비교", description: "원래 설명" },
  ]);
  const corrected = applyReviewedRepairCaseImageCorrections(item, images);
  assert.equal(corrected[0].alt_text, "씽크패드 T490s 배터리");
  assert.equal(corrected[0].description, "Lenovo ThinkPad T490s 내부");
  assert.deepEqual(corrected.map(({id, image_url}) => ({id, image_url})), images.map(({id, image_url}) => ({id, image_url})));
  assert.equal(corrected[1], images[1]);
  assert.equal(applyReviewedRepairCaseImageCorrections(item, corrected), corrected);
  assert.equal(applyReviewedRepairCaseImageCorrections({ ...item, model: "T14" }, images), images);
});

test("matching iPhone public stages gain a supported action without losing legacy facts or photo prose", () => {
  const source = deepFreeze(iphoneFixture());
  const beforeFacts = getRepairCasePublicFacts(source);
  const after = applyReviewedRepairCaseCorrections(source);
  assert.equal(after.title, "강변점 아이폰 17 프로 충격 후 화면 표시 불량·액정 교체 사례");
  assert.equal(after.seo_keyword, "액정 교체");
  assert.equal(after.content_sections[2].fact_summary, "액정 교체");
  assert.ok(after.content_sections.every((section) => Object.hasOwn(section, "fact_summary")));
  assert.deepEqual(after.content_sections.map(({ content }) => content), source.content_sections.map(({ content }) => content));
  assert.deepEqual(after.content_sections.map(({image_start, image_end, custom_flag}) => ({image_start, image_end, custom_flag})), source.content_sections.map(({image_start, image_end, custom_flag}) => ({image_start, image_end, custom_flag})));
  const facts = getRepairCasePublicFacts(after);
  assert.equal(facts.repairAction, "액정 교체");
  for (const role of ["symptom", "diagnosis", "verification"]) assert.equal(facts[role], beforeFacts[role], role);
  for (const field of ["slug", "image_url", "alt_text", "repair_content"]) assert.equal(after[field], source[field], field);
  assert.equal(Object.hasOwn(source.content_sections[2], "fact_summary"), false);
  assert.equal(applyReviewedRepairCaseCorrections(after), after);
});

test("iPhone with all four explicit facts changes only its observed action summary", () => {
  const source = deepFreeze(iphoneFixture(true));
  const after = applyReviewedRepairCaseCorrections(source);
  assert.equal(after.content_sections[2].fact_summary, "액정 교체");
  for (const index of [0, 1, 3]) assert.equal(after.content_sections[index], source.content_sections[index]);
  assert.equal(getRepairCasePublicFacts(after).verification, source.content_sections[3].fact_summary);
});

test("explicitly cleared, partial or edited facts never revive the reviewed iPhone action", () => {
  const candidates = [];
  for (const index of [0, 1, 2, 3]) {
    for (const value of ["", null, undefined, "편집자가 새로 확인한 내용"]) {
      const item = iphoneFixture(true);
      item.content_sections[index].fact_summary = value;
      candidates.push(item);
    }
    const partial = iphoneFixture(true);
    delete partial.content_sections[index].fact_summary;
    candidates.push(partial);
  }
  for (const item of candidates) {
    deepFreeze(item);
    assert.equal(applyReviewedRepairCaseCorrections(item), item);
  }
});

test("iPhone corrections stop when identity, original title or any published stage changes", () => {
  const candidates = [
    { ...iphoneFixture(), slug: "iphone-17-pro-new-case" },
    { ...iphoneFixture(), branch: "선릉점" },
    { ...iphoneFixture(), model: "아이폰17프로맥스" },
    { ...iphoneFixture(), title: "편집자가 수정한 아이폰17프로 수리 제목" },
  ];
  for (const index of [0, 1, 2, 3]) {
    const edited = iphoneFixture();
    edited.content_sections[index].content += "\n새 점검에서는 다른 상태가 확인됐습니다.";
    candidates.push(edited);
  }
  const missing = iphoneFixture();
  missing.content_sections.pop();
  candidates.push(missing);
  for (const item of candidates) {
    deepFreeze(item);
    assert.equal(applyReviewedRepairCaseCorrections(item), item);
  }
});

test("iPhone corrections preserve section encoding and never rewrite image captions", () => {
  for (const wrap of [
    (sections) => sections,
    (sections) => ({ sections, version: 1 }),
    (sections) => ({ content_sections: sections }),
    (sections) => JSON.stringify(sections),
    (sections) => JSON.stringify(JSON.stringify(sections)),
  ]) {
    const item = iphoneFixture();
    item.content_sections = wrap(item.content_sections);
    deepFreeze(item);
    const after = applyReviewedRepairCaseCorrections(item);
    assert.equal(typeof after.content_sections, typeof item.content_sections);
    assert.equal(parseRepairCaseContentSections(after.content_sections)[2].fact_summary, "액정 교체");
    assert.equal(getRepairCasePublicFacts(after).verification, "액정 교체와 조립을 마친 뒤 화면이 정상적으로 표시되는 것을 확인했습니다");
    assert.equal(applyReviewedRepairCaseCorrections(after), after);
  }
  const images = deepFreeze([{ alt_text: "분리 장비에 고정한 모습", description: "사진 설명 그대로", image_url: "/images/phone.jpg" }]);
  assert.equal(applyReviewedRepairCaseImageCorrections(iphoneFixture(), images), images);
});

test("unrelated and incomplete records are unchanged", () => {
  for (const item of [null, undefined, {}, { slug: "iphone-17-pro-repair" }, { slug: "other", title: "IdeaPad T490s" }]) {
    assert.equal(applyReviewedRepairCaseCorrections(item), item);
  }
});
