import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {branchSeo,seolleungWeekdayHours,getBranchLocalBusinessJsonLd} from "../src/lib/branchSeo.js";
import {getAssistantAnswer} from "../src/lib/assistantGuide.js";
import {buildAssistantChatKnowledge} from "../src/lib/assistantChatKnowledge.js";

test("Seolleung owner-confirmed Monday–Friday closing time is consistently 19:30",()=>{
  const branch=branchSeo.seolleung;
  assert.equal(seolleungWeekdayHours,"10:30~19:30");
  assert.equal(branch.businessHours.weekdays,"월요일~금요일 10:30~19:30");
  assert.match(branch.description,/평일 10:30~19:30 운영/);
  const local=getBranchLocalBusinessJsonLd(branch);
  assert.equal(local.openingHoursSpecification[0].opens,"10:30");
  assert.equal(local.openingHoursSpecification[0].closes,"19:30");
  assert.equal(local.openingHoursSpecification[0].dayOfWeek.length,5);
});
test("customer AI public guidance and model-supported chat knowledge use Seolleung 19:30",()=>{
  const answer=getAssistantAnswer({topicId:"hours",branchSlug:"seolleung"});
  assert.match(answer.answer,/선릉점: 월요일~금요일 10:30~19:30/);
  assert.doesNotMatch(answer.answer,/선릉점: 월요일~금요일 10:30~19:00/);
  const inferred=getAssistantAnswer({question:"선릉점 영업시간 알려줘"});
  assert.match(inferred.answer,/월요일~금요일 10:30~19:30/);
  const knowledge=buildAssistantChatKnowledge({branch:"seolleung"});
  assert.equal(knowledge.branches.length,1);
  assert.equal(knowledge.branches[0].businessHours.weekdays,"월요일~금요일 10:30~19:30");
  const guide=readFileSync(new URL("../src/app/assistant/guide.json/route.js",import.meta.url),"utf8");
  assert.match(guide,/businessHours, url:/);
});
test("all 3 Seolleung dedicated landing pages display shared hours, not stale time",()=>{
  for(const device of ["iphone","ipad","surface"]){
    const file=readFileSync(new URL(`../src/app/landing/seolleung/${device}/page.js`,import.meta.url),"utf8");
    assert.match(file,/import \{ seolleungWeekdayHours \} from "@\/lib\/branchSeo"/);
    assert.match(file,/월~금 \{seolleungWeekdayHours\}/);
    assert.doesNotMatch(file,/10:30~19:00/);
  }
});
test("the change never extends Gangbyeon or Sindorim posted business hours",()=>{
  assert.match(branchSeo.gangbyeon.businessHours.weekdays,/10:30~19:00/);
  assert.equal(branchSeo.sindorim.businessHours.weekdays,"월요일~토요일 10:30~19:00");
});
