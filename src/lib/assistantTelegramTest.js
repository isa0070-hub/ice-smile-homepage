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

export async function sendAssistantTelegramTest({
  env = process.env, fetchImpl = fetch, now = new Date(),
} = {}) {
  // Never allow a synthetic test notification from the Production site.
  if (env.VERCEL_ENV !== "preview" || env.ASSISTANT_CHAT_ENABLED !== "true") {
    throw new Error("preview_only");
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
        text: buildAssistantTelegramTestMessage(now),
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
