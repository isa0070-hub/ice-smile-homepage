import { branchSlugs } from "./branchSeo.js";
import { getAssistantCaseIssues, normalizeAssistantCaseModel } from "./assistantCaseIndex.js";
import { models, readModel } from "./assistantModels.js";

export const rateFamilies = Object.freeze({
  iphone: "아이폰", ipad: "아이패드", macbook: "맥북", imac: "아이맥",
  watch: "애플워치", surface: "서피스", lenovo: "레노버",
  lg: "LG", asus: "ASUS", hp: "HP", dell: "Dell",
});

export const rateIssues = Object.freeze({
  screen: "액정 교체", battery: "배터리 교체", backGlass: "후면 유리 교체",
  camera: "카메라 수리", charging: "충전 수리", keyboard: "키보드 수리",
  hinge: "힌지 수리", power: "전원·부팅 점검",
});

export function koreaDay(now = Date.now()) {
  return new Date(Number(now) + 9 * 3600000).toISOString().slice(0, 10);
}

function pair(a, b, max) {
  const values = [a, b].map(v => {
    if (v == null || v === "") return null;
    if (typeof v === "string" && /^[1-9]\d{0,7}$/u.test(v)) return Number(v);
    return typeof v === "number" ? v : NaN;
  });
  if (values.every(v => v === null)) return values;
  if (!values.every(n => Number.isSafeInteger(n) && n >= 1 && n <= max)) return null;
  return values[0] <= values[1] ? values : null;
}

// Explicit projection: extra fields (including internal fields) must never reach customers.
export function validateRate(input, day = koreaDay()) {
  const { family, branch, issue, validUntil } = input || {};
  if (!branchSlugs.includes(branch) || typeof family !== "string" ||
      !Object.hasOwn(rateFamilies, family) || typeof issue !== "string" || !Object.hasOwn(rateIssues, issue)) {
    return { error: "지점과 제품군, 작업 항목을 선택해 주세요." };
  }
  const raw = typeof input.model === "string" ? input.model.normalize("NFKC").trim().replace(/\s+/gu," ") : "";
  const model = raw.length <= 64 ? readModel(raw, family) : "";
  if (!model || model.toLowerCase() !== raw.toLowerCase() || /\d{10,}/u.test(model) ||
      (family === "lg" && !model.includes("-"))) {
    return { error: family === "lg" ? "LG는 하이픈 뒤까지 포함한 전체 모델 코드만 입력해 주세요."
      : "해당 제품군에서 인식되는 모델명 또는 모델 코드만 입력해 주세요. 증상, 일련번호, 연락처는 제외해 주세요." };
  }
  const price = pair(input.priceMin, input.priceMax, 99999999);
  const time = pair(input.minutesMin, input.minutesMax, 43200);
  if (!price) return { error: "최소·최대 금액을 1원 이상 99,999,999원 이하의 정수로 순서대로 입력해 주세요." };
  if (!time) return { error: "최소·최대 시간을 1분 이상 43,200분 이하의 정수로 순서대로 입력해 주세요." };
  if (!price[0] && !time[0]) return { error: "예상 비용 또는 작업시간 중 한 가지 이상 입력해 주세요." };
  if (typeof validUntil !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(validUntil) ||
      !Number.isFinite(Date.parse(validUntil)) || new Date(validUntil).toISOString().slice(0,10) !== validUntil ||
      validUntil < day) return { error: "안내 종료일은 오늘 또는 이후 날짜로 선택해 주세요." };
  return { value: { branch, family, model, issue, priceMin: price[0], priceMax: price[1],
    minutesMin: time[0], minutesMax: time[1], validUntil } };
}

export function rateKey(rate) {
  return [rate.branch, rate.family, normalizeAssistantCaseModel(rate.model), rate.issue].join("|");
}

export function formatRate(rate) {
  const fmt = new Intl.NumberFormat("ko-KR");
  const range = (a, b) => a === b ? fmt.format(a) : fmt.format(a) + "~" + fmt.format(b);
  return [
    rate.priceMin && "예상 비용 " + range(rate.priceMin, rate.priceMax) + "원",
    rate.minutesMin && "예상 작업시간 " + range(rate.minutesMin, rate.minutesMax) + "분",
  ].filter(Boolean).join(" · ");
}

// Decline uncertain matches. In particular an older price for one fault is
// never the price for a second fault, a different branch, or a related model.
export function findAssistantRate(context, rows, day = koreaDay()) {
  if (!context?.model || context.conflict || !branchSlugs.includes(context.branch) ||
      !Object.hasOwn(rateFamilies, context.family) || !Array.isArray(rows) || !Array.isArray(context.turns)) return null;
  const text = context.turns.join(" ");
  const issues = getAssistantCaseIssues(text);
  if (!/(?:수리비|교체비|공임|금액|비용|견적|가격|얼마|몇\s*(?:시간|분|일)|시간|당일|걸리|걸려|price|cost|how long)/iu.test(text) ||
      /영업\s*시간|운영\s*시간|영수증|주문\s*번호|접수\s*번호|진행\s*상태|택배비|예약\s*(?:취소|변경)|화면\s*크기만/iu.test(text)) return null;
  if (issues.length !== 1 || /침수|커피|음료|쏟|뜨겁|들뜨|물에\s*빠|액체|liquid|과열|타는\s*냄새|연기|스웰링|팽창|부풀|화재|데이터\s*복구|메인\s*보드/iu.test(text)) return null;
  // Do not conflate device variants in a comparison or an ambiguous question.
  if (Object.keys(rateFamilies).some(family => family !== context.family && models[family] &&
      [...text.matchAll(models[family])].some(m => m[0].toLowerCase() !== context.model.toLowerCase()))) return null;
  const model = normalizeAssistantCaseModel(context.model);
  if ([...text.matchAll(models[context.family])].some(m => normalizeAssistantCaseModel(m[0]) !== model)) return null;
  if (/(?:[가-힣a-z0-9]\s*\/\s*[가-힣a-z0-9]|또는|아니면|둘\s*다|두\s*대|모델\s*미확인)/iu.test(text)) return null;
  const key = rateKey({ ...context, issue: issues[0] });
  const matches = rows.filter(row => row?.family === context.family && row.issue === issues[0] &&
    row.branch === context.branch && rateKey(row) === key)
    .map(row => validateRate(row, day).value).filter(Boolean);
  return matches.length === 1 ? matches[0] : null;
}
