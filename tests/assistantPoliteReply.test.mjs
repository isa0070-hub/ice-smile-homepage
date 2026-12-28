import assert from "node:assert/strict";
import test from "node:test";
import { formatAssistantReply } from "../src/lib/assistantPoliteReply.js";

const greeting = "문의해 주셔서 감사합니다.\n\n";

test("the private reply keeps the reservation condition, time range and estimated price", () => {
  const source = "수리시간은 예약 방문시 2-3시간 소요 되며 비용은 17만원은 예상됩니다.";
  const result = formatAssistantReply(source);
  assert.equal(result, greeting + "예약 후 방문하시면 수리에는 약 2~3시간이 소요됩니다. 예상 수리 비용은 17만 원입니다.");
  assert.equal(formatAssistantReply(result), result);
});

test("other quotes preserve the order, quantities, units, and explicit uncertainty", () => {
  const cases = [
    ["예약 후 방문 시 작업시간 40–60분 소요, 비용 8~11만원 예상",
      "예약 후 방문하시면 수리에는 약 40~60분이 소요됩니다. 예상 수리 비용은 8~11만 원입니다."],
    ["비용은 127,000~149,000원 예상되며 수리시간은 1.5시간 소요",
      "예상 수리 비용은 127,000~149,000원입니다. 수리에는 1.5시간이 소요됩니다."],
    ["예상 수리비 9.5만원", "예상 수리 비용은 9.5만 원입니다."],
    ["수리시간 약 90 분", "수리에는 약 90분이 소요됩니다."],
    ["수리 시간 30분 예상\n비용은 약 55,000원", "수리에는 약 30분이 소요됩니다. 수리 비용은 약 55,000원입니다."],
  ];
  for (const [source, line] of cases) assert.equal(formatAssistantReply(source), greeting + line);
});

test("never drop qualifications, dates, refusals, extra work or other unrecognized content", () => {
  for (const source of [
    "수리 불가", "비용은 17만원이 아닙니다.", "재고가 없으면 2~3일 더 걸립니다.",
    "예약 없이 방문 시 2~3시간 소요", "수리시간 30분, 비용 12만원 예상 (점검비 별도)",
    "비용 12만원 예상, 수리 시간 1시간, 단 침수인 경우 제외",
    "수리시간 1시간 소요되며 비용은 14만원 예상됩니다. 재고는 미확인입니다.",
    "비용 15만원, 16만원", "비용 15만원?", "부품비 5만원", "1월 2일 14시", "2026-12-29",
    "수리 비용은 17만 원입니다.", "안녕하세요. 방문 전 예약 부탁드립니다.",
    "17만원", "2시간", "About 2-3 hours, pending inspection.", null, undefined, "", "  ",
  ]) assert.equal(formatAssistantReply(source), source);
});
