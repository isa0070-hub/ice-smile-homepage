import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import { validateAsyncTicket } from "../src/lib/assistantAsyncProtocol.js";
import { visitorSource } from "../src/lib/localTranslation.js";
import { buildVisitorTicket, decodeVisitorCode, visitorIssues, visitorReply } from "../src/lib/visitorDesk.js";
import { deskCopy } from "../src/lib/visitorDeskCopy.js";

const form = {
  device:"Lenovo", model:"ThinkPad E14", issue:"screen", note:"Before 3 pm?",
  privacyConsent:true, telegramConsent:true,
};
const keys = {requestId:"15de6e4a-3ac4-454d-8ba6-6b886be94dab",accessToken:"a".repeat(64)};

test("both branches accept the same four visitor languages, with no phone required", () => {
  assert.deepEqual(Object.keys(deskCopy), ["en","ja","zh-Hans","zh-Hant"]);
  for (const branch of ["gangbyeon","seolleung"]) {
    for (const [lang,copy] of Object.entries(deskCopy)) {
      assert.equal(copy.issues.length,visitorIssues.length);
      for (const issue of visitorIssues) {
        const body = buildVisitorTicket({...form,issue},branch,lang,keys);
        assert.equal(validateAsyncTicket(body).value.branch,branch);
        assert.ok(!body.question.includes(keys.accessToken));
        assert.equal(visitorSource(body.question).language,lang);
        assert.equal(visitorSource(body.question).note,form.note);
        assert.equal(body.actor,"self");
        if (issue === "screen") assert.match(body.question,/화면·터치 불량/);
      }
    }
  }
});

test("refuse missing consent, excluded devices, sensitive details and bad options", () => {
  for(const patch of [{privacyConsent:false},{telegramConsent:false},{device:"Galaxy"},
    {model:"Galaxy Tab"},{issue:"other",note:" "},{note:"a@b.kr"},{note:"IMEI 55555555555"},
    {model:"パスワード"},{model:"010-0000-0000"},{note:"密码 1234"},{note:"x".repeat(301)},
    {issue:"not-real"}]) {
    assert.equal(buildVisitorTicket({...form,...patch},"seolleung","en",keys),null);
  }
  assert.equal(buildVisitorTicket(form,"sindorim","en",keys),null);
  assert.equal(buildVisitorTicket(form,"gangbyeon","xx",keys),null);
});

test("only whole, unambiguous staff lines are translated, preserving amounts and exceptions", () => {
  for (const labels of Object.values(deskCopy)) {
    assert.equal(visitorReply("부품 있음\n예상 비용 130,000원\n예상 시간 45분",labels),
      [labels.available,labels.price+" ₩130,000",labels.duration.replace("{n}", "45")].join("\n"));
    for (const original of ["부품 있음 확인 불가", "예상 비용 130,000원 이상", "예상 시간 45분~90분", "점검 필요 없음"]) {
      assert.equal(visitorReply(original,labels),original);
    }
  }
});

test("private reply code uses a bearer token, never storage or query parameters", () => {
  const code = keys.requestId + "." + keys.accessToken;
  assert.deepEqual(decodeVisitorCode(code),{id:keys.requestId,token:keys.accessToken});
  for(const invalid of [code+".tail", keys.requestId, "../"+code, ""]) assert.equal(decodeVisitorCode(invalid),null);
  const source = readFileSync(new URL("../src/components/VisitorDesk.jsx",import.meta.url),"utf8");
  assert.match(source,/Authorization: "Bearer " \+ ref.token/);
  assert.doesNotMatch(source,/localStorage|sessionStorage|\?token|\?accessToken|assistant-chat/);
});
