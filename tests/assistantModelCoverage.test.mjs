import test from "node:test";
import assert from "node:assert/strict";
import { advanceGuide, readModel } from "../src/lib/assistantDialogue.js";
import { validateAsyncTicket } from "../src/lib/assistantAsyncProtocol.js";

const start = text => advanceGuide(null, text);
const follow = (first, text) => advanceGuide(first.context, text, first.context?.branch);
const firstQuestion = "엘지그램 노트북 액정이 깨졌는데 교체 가능한가요? 비용과 수리 시간이 궁금합니다.";
const details = "모델명은 16Z90R-GA56K입니다. 터치 기능이 없는 모델이고, 떨어뜨린 뒤 화면에 세로줄과 검은 얼룩이 생겼어요. 선릉점에서 당일 교체할 수 있을까요?";

test("LG Gram multi-turn screen inquiry pre-fills the reviewed handoff without repeating answered questions", () => {
  const first = start(firstQuestion);
  assert.equal(first.context.model, "");
  assert.match(first.answer.answer, /전체 모델 코드/u);
  assert.equal(first.answer.followupQuestions.length, 2);
  const second = follow(first, details);
  const { device, model, branch, turns, family } = second.context;
  assert.equal(family, "lg");
  assert.equal(device, "Windows laptop");
  assert.equal(model, "16Z90R-GA56K");
  assert.equal(branch, "seolleung");
  assert.deepEqual(turns, [firstQuestion, details]);
  assert.deepEqual(second.answer.followupQuestions, []);
  assert.match(second.answer.answer, /비터치 사양/u);
  assert.match(second.answer.answer, /검은 얼룩.*패널/u);
  assert.match(second.answer.answer, /당일 수리.*확정하지 않습니다/u);
  assert.doesNotMatch(second.answer.answer, /단독 교체|전면 유리|모델 코드|터치 반응|낙하나 충격|레노버|\d+원/u);
  const ticket = validateAsyncTicket({ device, model, branch, question: turns.join(" · "), actor: "customer_ai",
    requestId: "55555555-5555-4555-8555-555555555555", accessToken: "2".repeat(64),
    privacyConsent: true, telegramConsent: true, website: "" });
  assert.equal(ticket.value?.model, model);
  const third = follow(second, "주차할 수 있나요?");
  assert.deepEqual(third.answer.followupQuestions, []);
  assert.equal(third.context.model, model);
  assert.match(third.answer.answer, /주차/u);
});

test("an explicit SKU refines a generic laptop, including a mixed-case correction or a missing suffix", () => {
  const first = start("선릉점 노트북 파손, 액정 교체와 비용 문의");
  const partial = follow(first, "16Z90R입니다");
  assert.equal(partial.context.family, "lg");
  assert.equal(partial.context.turns[0], first.context.turns[0]);
  assert.match(partial.answer.answer, /하이픈 뒤/u);
  const full = follow(partial, "16z90r-ga56k 비터치 낙하 후 파손입니다");
  assert.doesNotMatch(full.answer.answer, /하이픈 뒤|전면 유리/u);
  assert.deepEqual(full.answer.followupQuestions, []);
  const changed = follow(full, "코드 정정 16z90r-ga56a");
  assert.equal(changed.context.model, "16Z90R-GA56A");
  assert.doesNotMatch(changed.context.turns.join(" "), /ga56k/iu);
  assert.equal(changed.context.branch, "seolleung");
  const unknown = follow(changed, "모델명은 모르겠어요");
  assert.equal(unknown.context.model, "");
  assert.doesNotMatch(follow(unknown, "비용은요?").answer.answer, /하이픈|모델 코드를 확인/u);
});

test("laptop panel specifications, actual touch failures and safety issues stay separate", () => {
  for (const description of ["터치가 안 됩니다", "터치 반응이 없어요", "터치가 불량", "터치 지원 모델"]) {
    const next = follow(start(firstQuestion), "낙하. " + description);
    assert.doesNotMatch(next.answer.answer, /비터치 사양/u);
    assert.deepEqual(next.answer.followupQuestions, []);
  }
  for (const description of ["비터치", "논터치", "터치 미지원", "터치 기능 없음", "non-touch"]) {
    const next = follow(start(firstQuestion), "충격 이후 " + description);
    assert.match(next.answer.answer, /비터치 사양/u);
    assert.deepEqual(next.answer.followupQuestions, []);
  }
  assert.match(follow(start(firstQuestion), "이후 배터리가 부풀었어요").answer.answer, /사용과 충전을 중단/u);
  assert.match(follow(start(firstQuestion), "오늘 커피를 쏟았어요").answer.answer, /반복 부팅하거나 충전하지/u);
  assert.doesNotMatch(start("맥북 프로 M3 액정 파손").answer.answer, /터치|전면 유리/u);
  assert.doesNotMatch(start("LG 15UD50P-GX50K 터치패드 불량").answer.answer, /화면 사진|호환 패널/u);
});

test("only recognised models flow to the staff field across supported families", () => {
  for (const [name, family, device, model] of [
    ["LG그램 15UD50P-GX50K", "lg", "Windows laptop", "15UD50P-GX50K"],
    ["ASUS 젠북 UX3402ZA-KM532", "asus", "Windows laptop", "UX3402ZA-KM532"],
    ["HP 엔비 15-ep0123TX", "hp", "Windows laptop", "15-ep0123TX"],
    ["Dell XPS 13 9310", "dell", "Windows laptop", "XPS 13 9310"],
    ["삼성 일반 노트북 NT550XDA-K24A", "samsungGeneric", "Windows laptop", "NT550XDA-K24A"],
    ["레노버 TB322FC", "lenovo", "Tablet", "레노버 TB322FC"],
    ["레노버 씽크패드 X1 Carbon 14세대", "lenovo", "Windows laptop"],
    ["Surface Laptop Studio 2", "surface", "Surface"],
    ["서피스 랩탑 고 2", "surface", "Surface"],
    ["맥북 에어 M2", "macbook", "MacBook"],
    ["아이폰 15 프로 맥스", "iphone", "iPhone"],
    ["아이패드 프로 12.9 4세대", "ipad", "iPad"],
    ["애플워치 SE 2세대", "watch", "Apple Watch"],
    ["아이맥 27인치", "imac", "iMac"],
  ]) {
    const { context } = start(name + " 액정 파손");
    assert.equal(context.family, family, name);
    assert.equal(context.device, device, name);
    assert.equal(context.model, model ?? name, name);
  }
  assert.equal(start("LG그램 16인치 15만원 가능한가요?").context.model, "");
  assert.equal(start("ASUS는 일련번호가 꼭 필요한가요?").context.model, "");
  assert.equal(start("갤럭시북 NT950XED 액정 파손").answer.match, "excluded");
  assert.equal(readModel("16Z90R-GA56K", "constructor"), "");
  assert.equal(readModel("16Z90R-GA56K", "asus"), "");
});

test("a follow-up with a replacement model number retains the product and supports dynamic cases", () => {
  const next = follow(start("아이패드 에어 5 액정 파손"), "모델명은 A2588입니다.");
  assert.equal(next.context.model, "A2588");
  assert.match(next.answer.answer, /문의 제품군: 아이패드/u);
  assert.doesNotMatch(advanceGuide(null, "선릉점 아이폰 15 프로 화면 떨림과 터치 불량", "",
    { useStaticCases: false }).answer.answer, /공개 수리사례/u);
});

test("preserve model variants and do not interpret prices or wait times as phone models", () => {
  for (const model of ["서피스프로7플러스", "Surface Pro 7 Plus", "서피스 프로 7+"]) {
    assert.equal(start(model + "(1960) 액정 파손").context.model, model);
  }
  assert.equal(follow(start("서피스 액정 파손"), "프로 7 플러스입니다.").context.model, "서피스 프로 7 플러스");
  assert.equal(start("아이폰 15 프로 Max 액정 파손").context.model, "아이폰 15 프로 Max");
  assert.equal(start("아이폰 15만원 이하인가요?").context.model, "");
  assert.equal(start("아이폰 15분 정도 걸려요?").context.model, "");
  assert.equal(start("맥북 프로 14인치 M3 화면").context.model, "맥북 프로 14인치 M3");
  assert.equal(start("아이패드 프로 11 A2459 수리").context.model, "아이패드 프로 11 A2459");
});
