// Presentation only. Parse entire short replies so extra conditions, exceptions
// and unsupported wording never disappear from the owner's original answer.
const visit = /^예약(?:\s*후)?\s*방문\s*시\s*/u;
const timeLabel = /^(?:수리|작업|소요)\s*시간(?:은|이)?\s*/u;
const duration = /^(약|대략|예상)?\s*(\d{1,3}(?:\.\d+)?(?:\s*[-~–]\s*\d{1,3}(?:\.\d+)?)?\s*(?:시간|분))\s*(?:이\s*)?(소요|예상|소요\s*예상|소요\s*됩니다|예상\s*됩니다)?$/u;
const amount = /(?:\d{1,3}(?:,\d{3})+|\d{1,8}(?:\.\d{1,2})?)/u;
const cost = new RegExp(
  "^(예상)?\\s*(?:(?:수리\\s*비용|수리비|비용|금액|가격)(?:은|는|이)?\\s*)?(약|대략)?\\s*" +
  "(" + amount.source + "(?:\\s*[-~–]\\s*" + amount.source + ")?)\\s*(만|천)?\\s*원" +
  "\\s*((?:은|이)?\\s*예상(?:\\s*됩니다)?|입니다)?$", "u",
);

function clause(value) {
  const fee = value.match(cost);
  if (fee) {
    const [, estimate, approximate, number, unit, ending] = fee;
    const money = number.replace(/\s*[-~–]\s*/u, "~") + (unit ? unit + " 원" : "원");
    const label = estimate || ending?.includes("예상") ? "예상 수리 비용" : "수리 비용";
    return { type: "fee", line: label + "은 " + (approximate ? "약 " : "") + money + "입니다." };
  }

  // Accept either "수리 시간은 예약 방문 시 …" or "예약 방문 시 수리 시간은 …".
  const withoutLabel = value.replace(timeLabel, "");
  const booked = visit.test(withoutLabel);
  const timing = withoutLabel.replace(visit, "").replace(timeLabel, "").match(duration);
  if (!timing) return null;
  const [, qualifier, raw, ending] = timing;
  const span = raw.replace(/\s*[-~–]\s*/u, "~").replace(/\s+(시간|분)$/u, "$1");
  const approx = qualifier || ending?.includes("예상") || span.includes("~");
  const prefix = booked ? "예약 후 방문하시면 " : "";
  return { type: "time", line: prefix + "수리에는 " + (approx ? "약 " : "") + span + "이 소요됩니다." };
}

export function formatAssistantReply(text) {
  if (typeof text !== "string" || !text.trim() || text.length > 240) return text;
  const parts = text.trim().replace(/\.$/u, "")
    .replace(/(소요|예상)\s*되며\s*,?/u, "$1,")
    .split(/(?<!\d),|\.\s+|[\n/·]/u);
  if (parts.length > 2) return text;
  // A single bare number with a unit could also describe a part or a wait.
  if (parts.length === 1 && (!/수리|비용|금액|가격|작업|소요|예약/u.test(text) ||
      /(?:입니다|됩니다)\.?$/u.test(text.trim()))) return text;
  const clauses = parts.map(part => clause(part.trim()));
  if (clauses.some(item => !item) || clauses[0].type === clauses[1]?.type) return text;
  return "문의해 주셔서 감사합니다.\n\n" + clauses.map(item => item.line).join(" ");
}
