import assert from "node:assert/strict";
import test from "node:test";
import { advanceGuide } from "../src/lib/assistantDialogue.js";
import { getAssistantAnswer } from "../src/lib/assistantGuide.js";

const start = q => advanceGuide(null, q);
const follow = (state, q) => advanceGuide(state.context, q, state.context?.branch);

test("an alias is not a correction, and an actual generation change replaces all previous spellings", () => {
  const first = start("선릉점 서피스랩탑 2 배터리 교체 비용이 궁금해요.");
  const second = follow(first, "서피스 랩탑 2세대입니다. 정확한 금액이 얼마예요?");
  const third = follow(second, "Surface Laptop 2 시간은요?");
  for (const item of [second, third]) {
    assert.equal(item.context.model, first.context.model);
    assert.equal(item.context.branch, "seolleung");
    assert.doesNotMatch(item.answer.answer, /기종 변경|모델명|세대를 확인|정확한 모델|배터리 사용 시간이/u);
    assert.match(item.answer.answer, /선릉점 담당자/u);
  }
  assert.deepEqual(third.context.turns, [...first.context.turns, "서피스 랩탑 2세대입니다. 정확한 금액이 얼마예요?", "Surface Laptop 2 시간은요?"]);
  const corrected = follow(third, "서피스 랩탑 3으로 정정합니다.");
  assert.match(corrected.answer.answer, /기종 변경/u);
  assert.equal(corrected.context.model, "서피스 랩탑 3");
  assert.doesNotMatch(corrected.context.turns.join(" "), /(?:랩탑|laptop)\s*2/iu);
});

test("same-model spelling changes preserve variants, a genuinely different model is identified", () => {
  for (const [a, b, c] of [
    ["아이폰15프로", "iPhone 15 Pro", "아이폰 15 프로 맥스"],
    ["서피스 프로7플러스", "Surface Pro 7+", "서피스 프로 7"],
    ["아이패드 에어5", "iPad Air 5", "아이패드 에어 4"],
    ["맥북프로 M3", "MacBook Pro M3", "맥북 에어 M3"],
  ]) {
    const first = start(a + " 액정 파손");
    const same = follow(first, b + " 교체 비용만 알려주세요");
    assert.equal(same.context.model, first.context.model);
    assert.doesNotMatch(same.answer.answer, /기종 변경/u);
    const corrected = follow(same, c + "으로 정정해요");
    assert.match(corrected.answer.answer, /기종 변경/u);
    assert.equal(corrected.context.model, c);
    assert.ok(!corrected.context.turns.join(" ").includes(b));
  }
});

test("estimate advice explains what determines a price and when to confirm with the branch", () => {
  const initial = start("강변점에서 서피스 랩탑 2 배터리 교체합니다.");
  const result = follow(initial, "정확한 비용과 소요 시간이 궁금합니다.");
  assert.match(result.answer.answer, /기기 상태.*부품/u);
  assert.match(result.answer.answer, /재고.*작업 대기/u);
  assert.match(result.answer.answer, /점검 전.*정확한 금액/u);
  assert.match(result.answer.answer, /참고용.*강변점 담당자/u);
  assert.doesNotMatch(result.answer.answer, /모델명|기종 변경|임의 견적|\d+\s*(?:원|분|시간)|당일 가능합니다/u);
  assert.equal(result.answer.needsConfirmation, true);
  const timeOnly = follow(result, "시간은요?");
  assert.match(timeOnly.answer.answer, /소요 시간.*재고.*대기/u);
  assert.doesNotMatch(timeOnly.answer.answer, /정확한 금액|기기 상태와/u);
  assert.equal(follow(result, "영업시간은요?").answer.matchedTopicIds.includes("estimate"), false);
});

test("estimate follow-ups keep safety precautions, supported-model and consent boundaries", () => {
  const wet = follow(start("선릉점 맥북 프로 M2에 커피를 쏟았어요"), "가격이 얼마예요?");
  assert.match(wet.answer.answer, /충전하지 말고/u);
  const swollen = follow(start("서피스 프로 8 배터리가 부풀었어요"), "교체 시간은요?");
  assert.match(swollen.answer.answer, /사용과 충전을 중단/u);
  const intake = getAssistantAnswer({ question: "아이폰15 배터리 예약, 개인정보 동의가 필요할까요?" });
  assert.match(intake.answer, /별도로 동의/u);
  assert.equal(follow(swollen, "갤럭시북 교체 비용은요?").answer.match, "excluded");
});

test("durations and prices never become a Surface generation in shorthand replies", () => {
  for (const query of ["서피스 랩탑 2시간 걸리나요?", "서피스 프로 2 시간 소요?", "서피스 랩탑 2만원이요?"]) {
    assert.equal(start(query).context.model, "");
    assert.equal(follow(start("서피스 배터리"), query.replace("서피스 ", "")).context.model, "");
  }
  assert.equal(start("Surface Laptop 2 시간은요?").context.model, "Surface Laptop 2");
});
