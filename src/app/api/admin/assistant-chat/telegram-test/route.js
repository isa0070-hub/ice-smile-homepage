import {
  adminErrorResponse, adminSuccessResponse, requireAdminRequest,
} from "@/lib/adminApi";
import { sendAssistantTelegramTest } from "@/lib/assistantTelegramTest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Explicit administrator click only. No inquiry row, webhook, polling,
// customer email or chatbot reply is created by this test.
export async function POST(request) {
  const denied = requireAdminRequest(request, { requireSameOrigin: true });
  if (denied) return denied;

  if (process.env.VERCEL_ENV !== "preview" ||
      process.env.ASSISTANT_CHAT_ENABLED !== "true") {
    return adminErrorResponse("테스트 발송은 AI Desk 미리보기에서만 가능합니다.", 404);
  }

  let body;
  try { body = await request.json(); } catch { return adminErrorResponse("테스트 종류를 확인해 주세요.", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "kind") ||
      !["basic", "iphone_email"].includes(body.kind ?? "basic")) {
    return adminErrorResponse("허용되지 않은 테스트 요청입니다.", 400);
  }

  try {
    await sendAssistantTelegramTest({ kind: body.kind ?? "basic" });
    return adminSuccessResponse({ telegramAccepted: true, testKind: body.kind ?? "basic" });
  } catch {
    // Never leak bot token, chat ID, URL, request or Telegram error details.
    return adminErrorResponse(
      "텔레그램 테스트 메시지 발송을 확인하지 못했습니다. 기존 접수 알림 설정을 점검해 주세요.",
      502,
    );
  }
}
