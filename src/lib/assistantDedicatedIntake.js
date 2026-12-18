import { buildTelegramInquiryMessage } from "./telegramInquiryMessage.js";

// Independent model-free AI Desk intake notifier. Unlike the ordinary online
// inquiry bot, this always targets the separate owner-only Supabase bot.
export const DEDICATED_EDGE_URL =
  "https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot";
const EXPECTED_SUPABASE = "https://lrgthpvydwpfjkczxwur.supabase.co";
const PREFIX = "🔔 AI Desk 신규 문의\n";

export function dedicatedIntakeReady(env = process.env) {
  return Boolean((["preview", "production"].includes(env.VERCEL_ENV) || env.NETLIFY === "true" || (env.SITE_ID && env.URL?.startsWith("https://"))) &&
    env.NEXT_PUBLIC_SUPABASE_URL?.replace(/[/]$/, "") === EXPECTED_SUPABASE &&
    typeof env.SUPABASE_SECRET_KEY === "string" && env.SUPABASE_SECRET_KEY.length >= 32);
}

export function buildDedicatedIntakeMessage(inquiry, inquiryId) {
  // Leave room for the API's 8192-byte request cap, preserving the contact
  // destination at the top and the full inquiry in the protected admin DB.
  if (!inquiry || !/^[1-9][0-9]{0,18}$/.test(String(inquiryId))) throw Error("invalid_inquiry");
  const limited = {
    ...inquiry,
    symptom: Array.from(String(inquiry.symptom || "")).slice(0, 600).join(""),
    memo: Array.from(String(inquiry.memo || "")).slice(0, 350).join(""),
  };
  const notice = PREFIX + buildTelegramInquiryMessage(limited, inquiryId) +
    "\n\n※ 자세한 원문은 관리자 온라인 접수에서 확인해 주세요. 이 알림에 답장해도 고객에게 자동 전송되지 않습니다.";
  if (notice.length > 3900 || new TextEncoder().encode(JSON.stringify({kind:"intake",text:notice})).length > 8100) {
    throw Error("notification_too_large");
  }
  return notice;
}

export async function sendDedicatedBotNotice(text, {env=process.env, fetchImpl=fetch}={}) {
  if (!dedicatedIntakeReady(env)) throw Error("dedicated_bot_not_configured");
  if (typeof text !== "string" || !text.startsWith(PREFIX) ||
      text.length < 30 || text.length > 3900 ||
      new TextEncoder().encode(JSON.stringify({kind:"intake",text})).length > 8100) {
    throw Error("invalid_intake_notice");
  }
  const response = await fetchImpl(DEDICATED_EDGE_URL, {
    method: "POST", cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "x-ismile-owner-bot-internal-key": env.SUPABASE_SECRET_KEY,
    },
    body: JSON.stringify({kind:"intake",text}),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(()=>null);
  if (!response.ok || result?.ok !== true || result?.status !== "sent") {
    throw Error("dedicated_telegram_unconfirmed");
  }
  return true;
}

export async function sendDedicatedIntakeNotice(inquiry, inquiryId, options={}) {
  return sendDedicatedBotNotice(buildDedicatedIntakeMessage(inquiry,inquiryId),options);
}
