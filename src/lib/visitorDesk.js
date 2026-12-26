import { isAsyncTicketId, isAsyncToken, validateAsyncTicket } from "./assistantAsyncProtocol.js";

// Labels use the same keys as the Korean staff summary. Free text is never
// sent to a translation service. Match ONLY complete staff reply lines.
const koreanIssues = {
  glass: "유리 깨짐", screen: "화면·터치 불량", battery: "배터리 문제",
  charge: "충전 불량", power: "전원 불량", liquid: "침수", camera: "카메라 문제", other: "기타",
};
const languageNames = { en: "영어", ja: "일본어", "zh-Hans": "중국어 간체", "zh-Hant": "중국어 번체" };
export const visitorDevices = ["iPhone", "iPad", "Apple Watch", "MacBook", "Surface", "Lenovo", "ASUS", "HP", "LG"];
export const visitorIssues = Object.keys(koreanIssues);

export function buildVisitorTicket(form, branch, lang, keys) {
  if (!["gangbyeon", "seolleung"].includes(branch) || !Object.hasOwn(languageNames, lang)
    || !visitorDevices.includes(form.device) || !visitorIssues.includes(form.issue)) return null;
  const clean = s => String(s || "").normalize("NFKC").replace(/\s+/gu, " ").trim();
  const model = clean(form.model), note = clean(form.note);
  if ((form.issue === "other" && !note) || note.length > 300 || model.length > 75) return null;
  const input = model + " " + note;
  if (/@|(?:\d[ .()-]*){8,}|imei|password|passcode|serial number|パスワード|シリアル番号|密码|密碼|序列[号號]|비밀번호|일련번호|ギャラクシー|三星盖乐世/iu.test(input)) return null;
  const question = [
    "[" + languageNames[lang] + " 회신 요청] " + koreanIssues[form.issue] + ".",
    "부품 재고와 예상 비용, 소요 시간, 당일 수령 가능 여부를 안내해 주세요.",
    note && "고객 원문 «" + note + "»",
    "자동 번역용 답변 형식(한 줄씩) · 점검 필요 / 재고 확인 중 / 부품 있음 / 부품 없음 / 예상 비용 숫자원 / 예상 시간 숫자분",
  ].filter(Boolean).join(" ");
  const body = {
    requestId: keys.requestId, accessToken: keys.accessToken, actor: "self", website: "",
    privacyConsent: form.privacyConsent, telegramConsent: form.telegramConsent,
    branch, device: form.device, model, question,
  };
  return validateAsyncTicket(body).error ? null : body;
}

export function decodeVisitorCode(value) {
  const [id, token, ...extra] = value.trim().toLowerCase().split(".");
  return !extra.length && isAsyncTicketId(id) && isAsyncToken(token) ? {id, token} : null;
}

const phrases = new Map([
  ["점검 필요", "inspect"], ["점검이 필요합니다", "inspect"],
  ["재고 확인 중", "checking"], ["부품 있음", "available"], ["부품 없음", "missing"],
]);
export function visitorReply(answer, labels) {
  return answer.split(/\r?\n/).map(raw => {
    const line = raw.trim().replace(/\.$/u, "");
    if (phrases.has(line)) return labels[phrases.get(line)];
    const amount = line.match(/^예상 비용\s*(\d{1,8}|\d{1,3}(?:,\d{3}){1,2})\s*원$/u);
    if (amount) return labels.price + " ₩" + amount[1];
    const minutes = line.match(/^예상 시간\s*(\d{1,4})\s*분$/u);
    if (minutes) return labels.duration.replace("{n}", minutes[1]);
    return raw;
  }).join("\n");
}
