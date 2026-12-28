import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RECHECK_HELP, privateRecheckAdvice } from "../src/lib/assistantRecheckTiming.js";
const check = (branch, time, age=0, day="2026-12-28") => {
  const now=Date.parse(day+"T"+time+":00+09:00");
  return privateRecheckAdvice(branch,new Date(now-age*60000).toISOString(),now);
};

test("private recheck uses regular branch hours and the original receipt in Korea",()=>{
  assert.match(check("seolleung","09:00"), /오늘 영업이 시작/);
  assert.match(check("seolleung","10:30"), /접수 후 약 30분/);
  assert.match(check("seolleung","17:15",12), /접수 후 약 30분/);
  assert.match(check("seolleung","17:32",30), /30분이 지났습니다/);
  assert.match(check("seolleung","19:00"), /마감이 가까워/);
  assert.match(check("seolleung","19:30"), /다음 날.*다음 영업일/);
  assert.match(check("gangbyeon","19:00"), /다음 날/);
  assert.match(check("sindorim","13:00"), /휴게시간/);
  assert.match(check("sindorim","13:30"), /약 30분/);
  assert.equal(check("unknown","12:00"), RECHECK_HELP);
});
test("Saturday hours and twice-monthly closures are not shared between stores",()=>{
  const sat="2026-12-26";
  assert.match(check("seolleung","11:00",0,sat), /다음 날/);
  assert.match(check("gangbyeon","10:00",0,sat), /약 30분/);
  assert.match(check("gangbyeon","18:00",0,sat), /다음 날/);
  for(const day of ["2026-12-08","2026-12-22"]) {
    assert.match(check("gangbyeon","12:00",0,day), /다음 날/);
    assert.match(check("seolleung","12:00",0,day), /30분/);
  }
  assert.match(check("gangbyeon","12:00",0,"2026-12-29"), /약 30분/);
});
test("only confirmed receipts and pending private reads advise rechecking, only the customer sees formatting",()=>{
  const source = path=>readFileSync(new URL("../src/"+path,import.meta.url),"utf8");
  const route = source("app/api/assistant-followups/[id]/route.js");
  assert.match(route,/ticket.status==="answered" \? formatAssistantReply\(ticket.answer\)/);
  assert.match(route,/ticket.status==="pending" \? privateRecheckAdvice/);
  assert.doesNotMatch(source("lib/assistantAsyncServer.js"),/formatAssistantReply/);
  assert.match(source("app/api/assistant-followups/route.js"),/inserted \? privateRecheckAdvice/);
  for(const path of ["components/AssistantRecheckLookup.jsx","components/AssistantFollowupChoice.jsx","components/AgentInquiryForm.jsx","app/privacy/page.js","app/assistant/guide.json/route.js","lib/assistantChatKnowledge.js","lib/assistantCustomerStatus.js"]) {
    assert.doesNotMatch(source(path),/약 1시간|one hour|1 hour/iu);
  }
});
