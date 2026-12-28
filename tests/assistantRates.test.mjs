import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { advanceGuide } from "../src/lib/assistantDialogue.js";
import { validateRate, findAssistantRate, koreaDay, rateKey, formatRate } from "../src/lib/assistantRates.js";
import { planRateAction, publicRateRows } from "../src/lib/assistantRateActions.js";

const day = "2026-12-28";
const id = "00000000-0000-4000-8000-000000000001";
const sample = {
  family:"lg", model:"16Z90R-GA56K", issue:"screen", branch:"seolleung",
  priceMin:110000, priceMax:150000, minutesMin:60, minutesMax:60, validUntil:day,
};
const demo = {id, revision:1, draft:sample,live:null};
const plan = (body, row = demo) => planRateAction(body, row, day);
const submit = (action, revision = 1) => ({ id, revision, action });

test("draft, approval, subsequent edit, unpublish and stale approval are distinct actions", () => {
  const { patch } = plan({action:"save",draft:sample,live:sample}, null);
  assert.deepEqual(patch,{draft:sample,draft_key:rateKey(sample)});
  assert.deepEqual(publicRateRows([demo], day),[]);
  assert.equal(plan({...submit("publish"), draft:sample}).status,400);
  assert.equal(plan({...submit("publish"),revision:null}).status,400);
  assert.equal(plan(submit("publish",2)).status,409);
  const published = { ...demo,...plan(submit("publish")).patch };
  assert.equal(published.revision,2);
  assert.deepEqual(publicRateRows([published],day),[sample]);
  const edited = {...published, ...plan({...submit("save",2),draft:{...sample,priceMax:160000}},published).patch};
  assert.equal(edited.revision,3);
  assert.equal(edited.live.priceMax,150000);
  assert.equal(edited.draft.priceMax,160000);
  const hidden = {...edited,...plan(submit("hide",3),edited).patch};
  assert.equal(hidden.live_key,null);
  assert.deepEqual(publicRateRows([hidden],day),[]);
  assert.equal(hidden.draft.priceMax,160000);
  assert.equal(plan(submit("publish",3),hidden).status,409);
  assert.equal(planRateAction(submit("publish"),demo,"2026-12-29").status,400);
});

test("public projection excludes internal notes, expired and invalid price or time rows", () => {
  assert.equal(koreaDay(Date.parse("2026-12-28T14:59:59Z")),day);
  assert.equal(koreaDay(Date.parse("2026-12-28T15:00:00Z")),"2026-12-29");
  assert.deepEqual(publicRateRows([{...demo,live:{...sample,notes:"internal"}}],day),[sample]);
  assert.deepEqual(publicRateRows([{...demo,live:sample}],"2026-12-29"),[]);
  for (const change of [
    {family:"constructor"},{branch:"all"},{issue:"unknown"},{model:"16Z90R"},
    {model:"16Z90R-GA56K 문의 010-0000-0000"},{model:"갤럭시북"},{validUntil:"2027-02-29"},
    {minutesMin:-1},{minutesMin:0},{minutesMin:1.1},{minutesMax:true},{priceMin:150001},{priceMin:"1e3"},
    {priceMax:null},{priceMax:""},{priceMin:0},{priceMin:null,priceMax:null,minutesMin:null,minutesMax:null},
  ]) assert.ok(validateRate({...sample,...change},day).error, JSON.stringify(change));
  assert.equal(formatRate(sample),"예상 비용 110,000~150,000원 · 예상 작업시간 60분");
  assert.equal(formatRate({...sample,priceMin:null,priceMax:null}),"예상 작업시간 60분");
  assert.equal(formatRate({...sample,minutesMin:null,minutesMax:null}),"예상 비용 110,000~150,000원");
});

test("LG follow-up pairs only the matching approved branch, full model, single issue and current date", () => {
  const first = advanceGuide(null,"엘지그램 노트북 액정이 깨졌는데 교체 가능한가요? 비용과 수리 시간이 궁금합니다.");
  const {context} = advanceGuide(first.context,"모델명은 16Z90R-GA56K입니다. 터치 기능이 없는 모델이고, 떨어뜨린 뒤 화면에 세로줄과 검은 얼룩이 생겼어요. 선릉점에서 당일 교체할 수 있을까요?");
  assert.deepEqual(findAssistantRate(context,[sample],day),sample);
  for (const obj of [{branch:""},{branch:"gangbyeon"},{model:"16Z90R-GA56A"},{conflict:true},{family:"asus"}])
    assert.equal(findAssistantRate({...context,...obj},[sample],day),null);
  for (const extra of ["배터리도 교체","과열","물에 빠졌어요","커피를 쏟음","아이폰 15도","16Z90R-GA56A","메인보드도 수리"])
    assert.equal(findAssistantRate({...context,turns:[...context.turns,extra]},[sample],day),null,extra);
  assert.equal(findAssistantRate(context,[sample,sample],day),null);
  assert.equal(findAssistantRate(context,[sample],"2026-12-29"),null);
  assert.equal(findAssistantRate({...context,turns:["화면 크기"]},[sample],day),null);
});

test("Korean and English spellings can match, Pro Max never falls through to Pro", () => {
  const row = {...sample,family:"iphone",model:"아이폰 15 프로",issue:"battery"};
  for (const [name,expected] of [["iPhone 15 Pro",row],["아이폰 15 프로 맥스",null],["아이폰 15",null]]) {
    const {context}=advanceGuide(null,name+" 배터리 교체비 얼마예요? 선릉점");
    assert.deepEqual(findAssistantRate(context,[row],day),expected);
  }
});

test("private writes require existing admin + same-origin, anonymous retrieval selects live only", () => {
  const src = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
  assert.match(src("src/app/api/admin/assistant-chat/rates/route.js"),/requireAdminRequest\(request, \{ requireSameOrigin: true \}\)/);
  assert.match(src("src/app/api/assistant/rates/route.js"),/select\("live"\)/);
  const sql = src("supabase/migrations/20261228080000_assistant_reference_rates.sql");
  assert.match(sql,/enable row level security/);
  assert.match(sql,/from public, anon, authenticated, service_role/);
  assert.doesNotMatch(sql,/grant .*to (?:anon|authenticated)/);
  const ui=src("src/components/AssistantReferences.jsx");
  assert.match(ui,/credentials: "omit"/);
  assert.doesNotMatch(ui,/fetch\([^)]*(?:context|model|question|turns)/);
});
