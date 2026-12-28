import assert from "node:assert/strict";
import test from "node:test";
import { advanceGuide, changeGuideBranch } from "../src/lib/assistantDialogue.js";
import { buildCustomerAssistantStatus } from "../src/lib/assistantCustomerStatus.js";
import { validateAsyncTicket } from "../src/lib/assistantAsyncProtocol.js";

const follow = (first, text) => advanceGuide(first.context, text, first.context?.branch);
const start = q => advanceGuide(null, q);
const screen = "선릉점에서 아이폰 15 프로 액정이 깨진 경우 오늘 부품 재고와 수리비를 확인할 수 있나요?";
const correction = "떨어뜨린 뒤부터 터치는 정상입니다. 정정할게요. 모델은 15 프로 맥스예요.";

test("the actual correction removes the old model, keeps unresolved scope and answers both questions", () => {
  const first = start(screen);
  assert.equal(first.answer.followupQuestions.length, 2);
  const second = follow(first, correction);
  const { branch, model, device, turns } = second.context;
  assert.equal(model, "아이폰 15 프로 맥스");
  assert.equal(branch, "seolleung");
  assert.equal(device, "iPhone");
  assert.equal(first.context.model, "아이폰 15 프로");
  assert.deepEqual(second.answer.followupQuestions, []);
  assert.doesNotMatch(second.answer.answer, /정확한 기종과|공개 수리사례|어땠나요|답하기 어렵/);
  const question = turns.join(" · ");
  assert.match(question, /액정.*재고.*수리비.*떨어.*터치는 정상/);
  assert.doesNotMatch(question, /15 프로(?! 맥스)/);
  const ticket = validateAsyncTicket({ branch, model, device, question, actor: "customer_ai",
    privacyConsent:true, telegramConsent:true, requestId:"11111111-1111-4111-8111-111111111111",
    accessToken:"1".repeat(64), website:"" });
  assert.equal(ticket.value?.question, question);
  const third = follow(second, "그럼 얼마나 걸릴까요?");
  assert.equal(third.context.model, model);
  assert.ok(third.answer.matchedTopicIds.includes("estimate"));
  assert.doesNotMatch(third.answer.answer, /예약이 완료|재고가 있습니다|당일 가능합니다/);
});

test("changing branches, branch ambiguity and dropdown selection never infer consent", () => {
  const first = start(screen);
  const changed = follow(first, "선릉점 말고 강변점으로 바꿀게요.");
  assert.equal(changed.context.branch, "gangbyeon");
  assert.doesNotMatch(changed.context.turns.join(" "), /선릉/);
  assert.equal(changed.context.model, first.context.model);
  const selected = changeGuideBranch(changed.context, "sindorim");
  assert.ok(selected.turns[0].includes("신도림점"));
  assert.ok(!selected.turns.join(" ").includes("강변점"));
  const ambiguous = follow(first, "강변점도 가능한가요?");
  assert.equal(ambiguous.context.branch, "");
  assert.ok(ambiguous.context.conflict);
  assert.equal(changeGuideBranch(ambiguous.context, "gangbyeon").conflict, false);
  assert.equal(start("선릉점과 강변점 비교").context.branch, "");
});

test("a different product does not inherit an old fault or unsafe advice", () => {
  const first = start("맥북 프로 M2 커피 침수");
  const second = follow(first, "어제 오후였고 전원이 안 켜져요");
  assert.match(second.answer.answer, /충전하지 말고/);
  assert.deepEqual(second.answer.followupQuestions, []);
  const third = follow(second, "강변점 서피스 프로 9 액정 파손");
  assert.equal(third.context.device, "Surface");
  assert.equal(third.context.model, "서피스 프로 9");
  assert.ok(third.changedDevice);
  assert.doesNotMatch(third.context.turns.join(" "), /침수|맥북|전원/);
  assert.equal(follow(third, "정정합니다. 프로 8이에요").context.model, "서피스 프로 8");
  assert.match(follow(third, "배터리가 부풀었어요").answer.answer, /사용과 충전을 중단/);
  const galaxy = follow(third, "갤럭시북도 가능한가요?");
  assert.equal(galaxy.context, null);
  assert.equal(galaxy.answer.match, "excluded");
  assert.equal(galaxy.answer.needsConfirmation, false);
});

test("only approved cases matching the model and fault appear", () => {
  const first = start("선릉점 아이폰 15 프로 화면 떨림과 터치 불량");
  assert.match(first.answer.answer, /공개 수리사례.*15 프로 화면 떨림/);
  assert.doesNotMatch(follow(first, "모델은 15 프로 맥스입니다").answer.answer, /공개 수리사례/);
  assert.doesNotMatch(start("아이폰 15 프로 배터리").answer.answer, /공개 수리사례/);
  assert.doesNotMatch(start("강변점 아이폰 15 프로 화면 떨림").answer.answer, /공개 수리사례/);
});

test("unknowns stay editable, varied products and incomplete models are handled conservatively", () => {
  assert.equal(start("액정 파손 수리 문의").context.device, "");
  assert.equal(start("레노버 Y700 태블릿 문의").context.device, "Tablet");
  assert.equal(start("아이패드 에어 5 액정").context.model, "아이패드 에어 5");
  assert.equal(start("아이패드 프로 12.9 4세대").context.model, "아이패드 프로 12.9 4세대");
  assert.equal(follow(start(screen), "모델명은 미확인이에요").context.model, "");
  const status = follow(start(screen), "이미 맡겼는데 수리 진행 상태는?");
  assert.match(status.answer.answer, /조회할 수 없/);
});

test("unsuitable input is rejected locally and long drafts never silently drop earlier questions", () => {
  for (const text of ["010-1234-5678", "홍길동 test@example.net", "IMEI: 123456789012345", "잠금번호 1234", "x".repeat(501)]) {
    const { error, context } = follow(start(screen), text);
    assert.ok(error);
    assert.equal(context, undefined);
    assert.ok(!error.includes(text));
  }
  let result = start(screen);
  for (let i=0;i<19;i++) result = follow(result,"추가 문의 "+i);
  assert.equal(result.context.turns[0],screen);
  assert.ok(follow(result,"마지막 문의").error);
  const metadata = buildCustomerAssistantStatus();
  assert.equal(metadata.model_chat_available,false);
  assert.equal(metadata.browser_followup.automatic_push_to_customer_ai,false);
  assert.equal(metadata.browser_followup.live_inventory_or_booking,false);
});

test("a negated model, conflicting branch or reference case cannot pick the wrong destination", () => {
  const first = start(screen);
  for (const correction of ["아이폰 15 프로가 아니고 15 프로 맥스예요", "프로 맥스로 정정해요"]) {
    const changed = follow(first, correction);
    assert.equal(changed.context.model, "아이폰 15 프로 맥스");
    assert.doesNotMatch(changed.context.turns.join(" "), /15 프로(?! 맥스)/);
  }
  assert.equal(follow(first, "아이폰 15 프로가 아니라 서피스 프로 9입니다").context.device, "Surface");
  const conflict = follow(first, "강변점에서 받고 싶습니다");
  assert.doesNotMatch(changeGuideBranch(conflict.context,"seolleung").turns.join(" "), /강변/);
  assert.equal(start("강변점 사례 보고 왔어요. 아이폰 15 프로 액정 얼마죠?").context.branch, "");
  assert.equal(start("선릉점 후기 보고 왔어요. 강변점에서 수리할 수 있나요?").context.branch, "gangbyeon");
});
