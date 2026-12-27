import {test} from "node:test";
import assert from "node:assert/strict";
import {titleIssues, promptFor, parseDraft, localDraft, tidyTitle} from "../src/lib/caseWriter.mjs";
const draft = {device:"아이폰", model:"아이폰 16 프로", branch:"강변점", notes:"비밀", image_url:"사진"};
const response = {title:"아이폰16프로 화면 세로줄 액정 교체",symptom:"화면 세로줄",diagnosis:"",repairAction:"액정 교체",verification:""};
test("only selected inputs, reject contact information",()=>{
  assert.doesNotMatch(promptFor(draft,"화면 줄"),/비밀|사진/);
  assert.throws(()=>promptFor(draft,"010-1234-5678"));
  assert.throws(()=>promptFor(draft," "));
});
test("accept fenced answer without injecting extra properties",()=>{
  const raw = JSON.stringify({...response,slug:"unexpected"});
  assert.deepEqual(parseDraft("```json\n"+raw+"\n```",JSON.stringify(draft)),response);
  assert.throws(()=>parseDraft(raw,"다른 모델"));
  assert.throws(()=>parseDraft("{}", ""));
  assert.throws(()=>parseDraft("홍보", ""));
});
test("title review and conservative automatic cleanup",()=>{
  assert.deepEqual(titleIssues(response.title,draft.model,response.symptom),[]);
  assert.ok(titleIssues("애플워치 액정 액정 교체","애플워치").length);
  assert.ok(titleIssues("강변점 레노버 아이디어 탭 프로 12 수리사례","레노버 아이디어 탭 프로 12").length);
  assert.equal(tidyTitle("애플워치 액정 액정 교체"),"애플워치 액정 교체");
  assert.equal(tidyTitle("아이폰 액정 파손 액정 교체"),"아이폰 액정 파손 액정 교체");
});
test("local generation is loopback only with no credentials",async t=>{
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    assert.equal(url,"http://127.0.0.1:11434/api/generate");
    assert.equal(opts.redirect,"error");
    assert.equal(opts.credentials,"omit");
    return Response.json({response:"ok"});
  });
  assert.equal(await localDraft("메모"),"ok");
});
