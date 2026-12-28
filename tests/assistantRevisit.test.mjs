import assert from "node:assert/strict";
import { RECHECK_HELP, REPLY_AVERAGE } from "../src/lib/assistantRecheckTiming.js";
import { readFileSync } from "node:fs";
import test from "node:test";

const ui = readFileSync(new URL("../src/components/AssistantRecheckLookup.jsx", import.meta.url), "utf8");

test("private recheck reads existing credentials only on demand and never submits a new inquiry", () => {
  const restore = ui.slice(ui.indexOf("function restore()"), ui.indexOf("async function load("));
  assert.match(restore, /getItem\(KEY\)/);
  assert.match(restore, /isAsyncTicketId\(saved\?\.id\)/);
  assert.match(restore, /isAsyncToken\(saved\.token\)/);
  assert.match(restore, /Number\.isFinite\(until\)/);
  assert.match(restore, /until <= Date\.now\(\)/);
  assert.doesNotMatch(restore, /fetch\(|\bload\(/);
  assert.doesNotMatch(ui, /setItem\(|removeItem\(|console\.|method:\s*"POST"|searchParams/);
  assert.equal(ui.match(/fetch\(/g)?.length, 1);
  assert.match(ui, /fetch\("\/api\/assistant-followups\/" \+ id, /);
  assert.match(ui, /Authorization: "Bearer " \+ token/);
  assert.match(ui, /cache: "no-store", redirect: "error", referrerPolicy: "no-referrer"/);
  assert.match(ui, /onSubmit=\{load\}/);
});

test("old or malformed responses cannot become a new visitor's answer", () => {
  assert.match(ui, /function edit\(field, value\) \{\s*resetLookup\(\)/);
  assert.match(ui, /active\.current\?\.abort\(\)/);
  assert.match(ui, /if \(active\.current !== request\) return/);
  assert.match(ui, /ticket\.id\.toLowerCase\(\) === id/);
  assert.match(ui, /ticket\.status === "pending"/);
  assert.match(ui, /ticket\.status === "answered" && typeof ticket\.answer === "string"/);
  assert.match(ui, /expiry\(data\.ticket\.expiresAt\) <= Date\.now\(\)/);
  assert.doesNotMatch(ui, /data\??\.error|dangerouslySetInnerHTML/);
});

test("the return instructions distinguish store notifications from a staff reply", () => {
  assert.match(ui, /id="website-recheck"/);
  assert.match(ui, /result\.recheckAdvice \|\| RECHECK_HELP/);
  assert.match(REPLY_AVERAGE, /평균 30분 이내/);
  assert.match(RECHECK_HELP, /약 30분 뒤.*다음 날.*다음 영업일/);
  assert.doesNotMatch(ui, /약 1시간 뒤/);
  assert.match(ui, /접수 후 7일/);
  assert.match(ui, /자동 알림은 발송되지 않습니다/);
  assert.match(ui, /result\.notification === "sent"/);
  assert.match(ui, /담당자가 읽었는지는 확인할 수 없습니다/);
  assert.match(ui, /다시 접수하실 필요 없이/);
});
