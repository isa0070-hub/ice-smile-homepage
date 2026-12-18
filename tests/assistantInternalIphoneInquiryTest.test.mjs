import assert from "node:assert/strict";
import test from "node:test";
import { makeInternalIphoneInquiryTest } from "../src/lib/assistantInternalIphoneInquiryTest.js";
import { prepareInquiryReply } from "../src/lib/inquiryReply.js";
import { buildTelegramInquiryMessage } from "../src/lib/telegramInquiryMessage.js";

test("internal iPhone screen test contains only shop-owned contacts and explicit consent flags", () => {
  const body=makeInternalIphoneInquiryTest(new Date("2026-12-18T01:00:00.000Z"));
  assert.equal(body.customer_name,"아이스마일어게인 내부 테스트");
  assert.equal(body.phone,"02-3424-5295");
  assert.equal(body.reply_to_email,"ninja600cc@naver.com");
  assert.equal(body.reply_channel,"email");
  assert.equal(body.telegram_consent,true);
  assert.equal(body.privacy_consent,true);
  assert.equal(body.reply_to_confirmed,true);
  assert.equal(body.website,"");
  assert.match(body.symptom,/아이폰 액정 파손/u);
  assert.match(body.symptom,/실제 고객 문의가 아닙니다/u);
  assert.doesNotMatch(body.symptom,/010-\d{4}-\d{4}/u);
  const reply=prepareInquiryReply({email:body.reply_to_email,confirmed:body.reply_to_confirmed,memo:body.memo,required:true});
  assert.equal(reply.error,undefined);
  const telegram=buildTelegramInquiryMessage({...body,memo:reply.memo},"테스트ID");
  assert.match(telegram,/요청 회신 이메일: ninja600cc@naver.com/u);
  assert.match(telegram,/액정 파손/u);
  assert.match(telegram,/내부 실접수 테스트/u);
  assert.ok(Array.from(telegram).length<=3900);
});
