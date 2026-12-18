import { ASSISTANT_EMAIL } from "./assistantContact.js";
import { buildTelegramInquiryMessage } from "./telegramInquiryMessage.js";
import { sendDedicatedBotNotice } from "./assistantDedicatedIntake.js";

const BOT_TOKEN = /^[0-9]{5,20}:[A-Za-z0-9_-]{20,}$/;
const CHAT_ID = /^-?[1-9][0-9]{0,19}$/;

export function buildAssistantTelegramTestMessage(now = new Date()) {
  const when = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "medium",
  }).format(now);
  return [
    "🧪 [AI Desk 테스트 문의]",
    "※ 실제 고객 문의나 온라인 접수가 아닙니다.",
    "※ 고객 정보가 없으며 접수 DB에 기록하지 않습니다.",
    "",
    "점검 목적: 기존 텔레그램 업무방으로 알림 발송 확인",
    "발송 위치: AI Desk 관리자 미리보기",
    `테스트 시간: ${when}`,
    "",
    "텔레그램 메시지 수신만 확인해 주세요.",
    "이 메시지에 답장해도 고객 AI 상담방에 전달되지 않습니다.",
  ].join("\n");
}

// Uses the actual production-format inquiry notification composer, while
// sending only published shop contacts. No inquiry DB row or customer is used.
export function buildAssistantTelegramEmailTestMessage(now = new Date()) {
  const syntheticInquiry = {
    customer_name: "매장 내부 테스트 · 실제 고객 아님",
    phone: "02-3424-5295",
    preferred_branch: "강변점",
    device: "iPhone",
    model: "미확인",
    symptom: "아이폰 액정 파손: 액정 교체 비용 및 작업 소요 시간 확인 요청 (가상 질문).",
    memo: "AI Desk 관리자 실전 형식 확인용. 실제 고객 상담 또는 접수가 아니므로 연락·예약 처리하지 마세요.",
    contact_time: "테스트",
    reply_to_email: ASSISTANT_EMAIL,
  };
  return [
    "🧪 [AI Desk 액정수리 이메일 수신 테스트]",
    "※ 매장 자체 테스트이며 접수 DB에 저장하지 않습니다.",
    "※ 고객의 이메일이나 개인정보가 아닌 매장 공개 이메일을 사용합니다.",
    buildTelegramInquiryMessage(syntheticInquiry, "테스트-실제접수아님"),
    "이 메시지는 새 AI Desk 전용 봇의 이메일 표시 형식만 확인합니다.",
    "고객에게 이메일이나 문자를 자동 전송하지 않습니다.",
  ].join("\n\n");
}

export async function sendAssistantTelegramTest({
  env = process.env, fetchImpl = fetch, now = new Date(), kind = "basic",
} = {}) {
  // Never allow a synthetic test notification from the Production site.
  if (!["basic", "iphone_email"].includes(kind)) throw new Error("invalid_test_kind");
  if (env.VERCEL_ENV !== "preview" ||
      (kind === "basic" && env.ASSISTANT_CHAT_ENABLED !== "true")) {
    throw new Error("preview_only");
  }
  if (kind === "iphone_email") {
    await sendDedicatedBotNotice("🔔 AI Desk 신규 문의\n" + buildAssistantTelegramEmailTestMessage(now), {env,fetchImpl});
    return true;
  }
  if (!BOT_TOKEN.test(env.TELEGRAM_BOT_TOKEN || "") ||
      !CHAT_ID.test(env.TELEGRAM_CHAT_ID || "")) {
    throw new Error("telegram_not_configured");
  }
  const response = await fetchImpl(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: kind === "iphone_email"
          ? buildAssistantTelegramEmailTestMessage(now)
          : buildAssistantTelegramTestMessage(now),
        protect_content: true,
        link_preview_options: { is_disabled: true },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.ok !== true) throw new Error("telegram_send_failed");
  return true;
}
