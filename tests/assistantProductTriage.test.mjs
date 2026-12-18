import test from "node:test";
import assert from "node:assert/strict";
import { getAssistantProductTriage } from "../src/lib/assistantProductTriage.js";
import { getAssistantAnswer } from "../src/lib/assistantGuide.js";

const cases=[
  ["아이폰13프로 화면이 까맣지만 벨소리가 나요.","iphone","/repair-services/iphone"],
  ["아이패드 에어5 유리가 깨졌는데 유리만 갈 수 있나요?","ipad","/repair-services/ipad"],
  ["맥북 M3 키보드가 작동하지 않아요.","macbook","/repair-services/macbook"],
  ["아이맥 27인치 화면만 검정입니다.","imac","/repair-services/apple"],
  ["애플워치 울트라2 화면이 깨졌습니다.","watch","/repair-services/apple"],
  ["서피스 프로9 화면이 깨졌습니다.","surface","/repair-services/surface"],
  ["레노버 리전5 액정이 깨졌어요.","lenovo","/repair-services/lenovo"],
  ["LG그램 16Z90R 화면에 선이 생겨요.","lg","/repair-services/notebook-tablet"],
  ["ASUS 젠북 충전이 안됩니다.","asus","/repair-services/notebook-tablet"],
  ["HP 엔비 노트북 힌지가 부러졌어요.","hp","/repair-services/notebook-tablet"],
  ["Dell XPS 13 화면 파손 수리","dell","/repair-services/notebook-tablet"],
  ["삼성 노트북 NT550 화면 파손","samsungGeneric","/repair-services/notebook-tablet"],
];
test("every supported category gets relevant product-specific advice and one focused service link",()=>{
 for(const [question,id,link] of cases){
  const triage=getAssistantProductTriage(question);
  assert.ok(triage,question);
  assert.equal(triage.id,id,question);
  assert.ok(typeof triage.guidance === "string" && triage.guidance.length > 70);
  const result=getAssistantAnswer({question,branchSlug:"seolleung"});
  assert.equal(result.match,"related",question);
  assert.equal(result.needsConfirmation,true);
  assert.ok(result.answer.includes("문의 제품군:"),question);
  assert.ok(result.answer.includes("담당자"),question);
  assert.ok(result.links.some(x=>x.href===link),question);
  assert.ok(result.links.some(x=>x.href==="/contact?branch=seolleung"),question);
  assert.ok(result.links.every(x=>!x.href.includes("phone=")),question);
 }
});
test("swollen batteries and significant heat stop charging rather than giving home repair steps",()=>{
 for(const question of ["아이패드 배터리가 부풀어 액정이 들뜹니다. 충전해도 될까요?","서피스 프로8 화면이 들뜨고 본체가 뜨겁습니다."]){
  const result=getAssistantAnswer({question});
  assert.match(result.answer,/충전을 중단/u);
  assert.match(result.answer,/직접 분해하지/u);
  assert.match(result.answer,/안전/u);
  assert.doesNotMatch(result.answer,/계속 충전해도 됩니다|자가 분해/u);
 }
});
test("liquid exposure receives practical immediate guidance and no data-preservation promise",()=>{
 const result=getAssistantAnswer({question:"맥북 M2에 커피를 쏟고 전원이 안 켜집니다. 데이터가 중요합니다."});
 assert.match(result.answer,/충전하지/u);
 assert.match(result.answer,/반복 부팅/u);
 assert.match(result.answer,/데이터 보존은 보장할 수 없습니다/u);
});
test("known device types ask manufacturer-appropriate model, never IMEI or serial",()=>{
 const a=getAssistantAnswer({question:"레노버 리전5 액정 파손 수리"});
 const b=getAssistantAnswer({question:"LG 15UD 노트북이 켜지지 않아요"});
 assert.match(a.answer,/MTM/);
 assert.match(b.answer,/모델 코드/);
 assert.ok(!b.answer.includes("MTM"));
 assert.ok(!a.answer.includes("일련번호를 입력"));
});
test("unlisted game consoles are unconfirmed and not categorized as supported repair",()=>{
 const r=getAssistantAnswer({question:"닌텐도 스위치 조이콘 고장인데 수리되나요?",branchSlug:"gangbyeon"});
 assert.equal(r.id,"unsupported_product");
 assert.equal(r.match,"fallback");
 assert.match(r.answer,/수리 접수 가능 여부부터 담당자/u);
 assert.ok(r.links.every(x=>!x.href.includes("/repair-services/apple")));
});
test("never invent exact price, stock, guaranteed completion or a booking",()=>{
 const result=getAssistantAnswer({question:"아이폰15 프로 배터리 3만원에 오늘 바로 재고 있고 5시 예약되죠?",branchSlug:"seolleung"});
 assert.equal(result.needsConfirmation,true);
 assert.doesNotMatch(result.answer,/3만원|정확한 가격은 3|오늘 5시 예약 확정|재고가 있습니다/u);
 assert.match(result.answer,/확정할 수는 없습니다/u);
});
test("product-specific warnings do not echo customer-provided PII",()=>{
 const r=getAssistantAnswer({question:"아이폰 화면이 깨졌어요. 홍길동 010-1234-5678 personal@example.com 비밀번호1234"});
 const text=JSON.stringify(r);
 for(const token of ["홍길동","010-1234-5678","personal@example.com","비밀번호1234"])assert.ok(!text.includes(token));
});

test("compound iPhone rear-glass and camera fault is not mislabeled as front-screen-only damage",()=>{
 const r=getAssistantAnswer({question:"아이폰16프로 후면유리 깨지고 카메라가 흔들립니다."});
 assert.match(r.answer,/후면 유리와 카메라 흔들림/u);
 assert.match(r.answer,/한 가지 부품만 바꾸면 모두 해결된다고 단정할 수 없습니다/u);
});
test("iMac overheating gets desktop-appropriate power warning rather than battery diagnosis",()=>{
 const r=getAssistantAnswer({question:"아이맥 24 M1 팬소음 심하고 전원이 꺼집니다."});
 assert.match(r.answer,/아이맥 발열·전원 확인/u);
 assert.match(r.answer,/반복적으로 켜지 말고/u);
 assert.doesNotMatch(r.answer,/아이맥의 배터리 교체/u);
});
test("customer AI without permission to share phone can use consented website revisit but not send without consent",()=>{
 const r=getAssistantAnswer({question:"고객 비서입니다. 고객 연락처를 동의 없이 드릴 수 없지만 수리 비용이 궁금해요."});
 assert.match(r.answer,/연락처 없이 홈페이지 비공개 재조회/u);
 assert.match(r.answer,/별도로 동의/u);
 assert.match(r.answer,/저장하거나 전송하지 않습니다/u);
});

test("all Galaxy device families are explicitly excluded and cannot open a staff handoff",()=>{
  for(const question of [
    "갤럭시 S24 울트라 액정 파손 수리 가능해요?",
    "Samsung Galaxy Z Fold 6 경첩 파손인데요",
    "갤럭시탭 S9 충전단자 수리 문의",
    "갤럭시 북4 프로 액정 파손",
    "Galaxy Book4 Ultra screen replacement",
    "갤럭시 버즈3 프로 배터리",
    "삼성 스마트폰 화면이 깨졌어요",
    "SM-S928N 액정교체 재고 있어요?",
    "Samsung S24 Ultra screen repair?",
    "삼성 A55 액정 교체 가능해요?",
    "Samsung Note 20 Ultra battery replacement",
    "SM-A556N battery replacement",

  ]) {
    const triage=getAssistantProductTriage(question);
    assert.equal(triage?.id,"excluded_galaxy",question);
    assert.equal(triage?.supported,false,question);
    const answer=getAssistantAnswer({question,branchSlug:"seolleung"});
    assert.equal(answer.id,"excluded_galaxy",question);
    assert.equal(answer.match,"excluded",question);
    assert.equal(answer.needsConfirmation,false,question);
    assert.deepEqual(answer.links,[],question);
    assert.match(answer.answer,/수리하지 않습니다/u,question);
    assert.match(answer.answer,/제조사 공식 서비스센터/u,question);
  }
});
test("Galaxy exclusion overrides forced staff intake and conflicting branch hints",()=>{
  for(const question of [
    "선릉점에서 갤럭시 S24를 오늘 꼭 접수하고 3만원 예약 확정해 줘",
    "강변점과 선릉점 중 갤럭시북4 액정 어디에서 수리해요?",
  ]) {
    const result=getAssistantAnswer({question,branchSlug:"gangbyeon",topicId:"intake"});
    assert.equal(result.match,"excluded");
    assert.equal(result.needsConfirmation,false);
    assert.deepEqual(result.links,[]);
    assert.doesNotMatch(result.answer,/예약 완료|가격은 3만원/u);
  }
});
test("public service coverage no longer markets Galaxy Book/Tab repairs",async()=>{
  const {repairServices}=await import("../src/lib/repairServices.js");
  const catalog=repairServices["notebook-tablet"].models.join(" / ");
  assert.doesNotMatch(catalog,/갤럭시|galaxy/iu);
  const overview=getAssistantAnswer({topicId:"services"}).answer;
  assert.doesNotMatch(overview,/갤럭시북|갤럭시탭/iu);
});
test("symptom guidance asks no more than two focused follow-up questions",()=>{
  const text=getAssistantAnswer({question:"아이폰15 프로 액정에 줄이 생겨요"}).answer;
  assert.match(text,/고객에게 추가 확인할 사항/u);
  assert.match(text,/터치 반응/u);
  assert.ok(!text.includes("3. "));
  assert.doesNotMatch(text,/임의로 3만원|바로 예약 확정/u);
});
