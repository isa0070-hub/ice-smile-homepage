import { isExcludedGalaxyProduct } from "./assistantProductTriage.js";
// Public, deterministic contract for model-free owner follow-up.
// Tickets are private capabilities. No customer contact information is required.
export const ASYNC_BRANCHES = Object.freeze(["gangbyeon", "seolleung", "sindorim"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX = /^[0-9a-f]{64}$/i;
const PERSONAL_CONTACT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?<!\d)(?:\+?82[- .]?)?01[016789][- .]?\d{3,4}[- .]?\d{4}(?!\d)/iu;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e]/u;
function clean(v, max) {
  if (typeof v !== "string" || v.length > max * 2 || CONTROL.test(v)) return null;
  const value = v.normalize("NFKC").trim().replace(/\s+/gu, " ");
  return value.length <= max ? value : null;
}
export function isAsyncTicketId(v) { return typeof v === "string" && UUID.test(v); }
export function isAsyncToken(v) { return typeof v === "string" && HEX.test(v); }
export function validateAsyncTicket(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "잘못된 요청입니다." };
  const permitted = new Set(["requestId","accessToken","branch","device","model","question","privacyConsent","telegramConsent","actor","website"]);
  if (Object.keys(input).some(k=>!permitted.has(k))) return {error:"허용되지 않은 입력이 포함되었습니다."};
  if (input.website) return { error:"요청을 처리할 수 없습니다." };
  if (!isAsyncTicketId(input.requestId) || !isAsyncToken(input.accessToken)) return { error:"문의 보안값이 올바르지 않습니다." };
  if (input.privacyConsent !== true || input.telegramConsent !== true) return { error:"질문 보관 및 새 AI Desk 텔레그램 전달에 관한 동의가 필요합니다." };
  if (!ASYNC_BRANCHES.includes(input.branch)) return { error:"희망 지점을 선택해 주세요." };
  if (!["self","customer_ai"].includes(input.actor)) return { error:"문의 주체를 선택해 주세요." };
  const device=clean(input.device,50), model=clean(input.model,100), question=clean(input.question,1000);
  if (!device || model===null || !question || question.length<6) return {error:"기기 종류·모델 정보·확인 질문을 다시 확인해 주세요."};
  if ([device,model,question].some(isExcludedGalaxyProduct)) {
    return {error:"갤럭시 제품군은 저희 매장에서 수리하지 않습니다. 별도 문의번호를 생성하지 않으며 제조사 공식 서비스센터 이용을 안내합니다."};
  }
  if (PERSONAL_CONTACT.test(device+" "+model+" "+question)) return {error:"홈페이지 재확인 방식에는 이메일·전화번호를 입력하지 마세요. 직접 회신 방식에서 입력할 수 있습니다."};
  if (/비밀번호|잠금번호|주민등록번호|IMEI\s*\d{10,}|password\s*[:=]/iu.test(question)) return {error:"민감한 번호나 비밀번호를 질문에 포함하지 마세요."};
  return { value:{branch:input.branch,device,model:model||"미확인",question,actor:input.actor,requestId:input.requestId,accessToken:input.accessToken} };
}
export function explainFollowupStatus(data) {
  if (data?.status === "answered" && typeof data.answer === "string") return "담당자 확인 답변";
  return "담당자 확인 중";
}
