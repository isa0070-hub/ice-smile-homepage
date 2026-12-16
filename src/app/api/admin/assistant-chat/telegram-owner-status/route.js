import { adminErrorResponse, adminSuccessResponse, requireAdminRequest } from "@/lib/adminApi";
import { getTelegramOwnerReplyConfig } from "@/lib/assistantTelegramOwnerReply";
import { ownerReviewEnabled } from "@/lib/assistantOwnerReviewServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const denied = requireAdminRequest(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  if (params.getAll("inspect").length !== 1 || params.get("inspect") !== "1" || [...params.keys()].some(key => key !== "inspect")) {
    return adminErrorResponse("조회 조건이 올바르지 않습니다.", 400);
  }
  const env = process.env;
  let webhookStatus = "not_configured";
  if (typeof env.TELEGRAM_BOT_TOKEN === "string" && env.TELEGRAM_BOT_TOKEN.includes(":")) {
    webhookStatus = "unavailable";
    try {
      // Safe, read-only Bot API call. Never call setWebhook/getUpdates here.
      const result = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getWebhookInfo`, {
        method: "GET", cache: "no-store", signal: AbortSignal.timeout(8000),
        headers: { Accept: "application/json" },
      });
      const body = await result.json().catch(() => null);
      if (result.ok && body?.ok === true && typeof body.result?.url === "string") {
        if (!body.result.url) webhookStatus = "none";
        else {
          const actual = new URL(body.result.url);
          const expected = new URL("/api/assistant-chat/telegram-owner-reply", request.url);
          webhookStatus = actual.origin === expected.origin && actual.pathname === expected.pathname
            ? "this_preview" : "other_consumer";
        }
      }
    } catch {
      // Do not expose Telegram URLs, error strings or secret values.
      webhookStatus = "unavailable";
    }
  }
  return adminSuccessResponse({
    preview: env.VERCEL_ENV === "preview",
    ownerReviewEnabled: ownerReviewEnabled(env),
    telegramReceiverReady: getTelegramOwnerReplyConfig(env) !== null,
    webhookStatus,
  });
}
