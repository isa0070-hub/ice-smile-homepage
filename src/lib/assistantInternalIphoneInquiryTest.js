// Deterministic, customer-free scenario for an owner-approved E2E intake test.
// Called once from an authenticated Preview page, never in production test jobs.
// Real customer name, email, phone, or conversation data is not used.
import { ASSISTANT_EMAIL } from "./assistantContact.js";

export function makeInternalIphoneInquiryTest(now = new Date()) {
  const timestamp = now.toISOString();
  return {
    customer_name: "아이스마일어게인 내부 테스트",
    phone: "02-3424-5295",
    preferred_branch: "강변점",
    device: "iPhone",
    model: "미확인",
    symptom: `[AI Desk 내부 실접수 테스트 ${timestamp}] 아이폰 액정 파손. 액정 교체 가능 여부, 예상 비용 및 소요 시간 확인 요청. 실제 고객 문의가 아닙니다.`,
    memo: "매장 자체 테스트. 실제 고객 연락/방문예약/작업접수를 진행하지 마세요. 새 AI Desk 전용 봇 대화의 이메일 표시를 확인합니다.",
    contact_time: "내부 시험",
    intake_source: "ai_desk",
    reply_channel: "email",
    reply_to_email: ASSISTANT_EMAIL,
    reply_to_confirmed: true,
    reply_phone_confirmed: false,
    privacy_consent: true,
    telegram_consent: true,
    website: "",
  };
}
