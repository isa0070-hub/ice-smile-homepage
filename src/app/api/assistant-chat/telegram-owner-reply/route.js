import { createTelegramOwnerReplyHandler } from "@/lib/assistantTelegramOwnerReply";
import { ownerReviewStore } from "@/lib/assistantOwnerReviewServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handler = createTelegramOwnerReplyHandler({
  lookup: async (inquiryId) => {
    const { data, error } = await supabaseAdmin.rpc("assistant_chat_owner_telegram_lookup", {
      p_inquiry_id: inquiryId,
    });
    if (error) throw new Error("Telegram review lookup unavailable.");
    return data;
  },
  save: (reviewId, answer) => ownerReviewStore("admin_reply", { reviewId, answer }),
});

export async function POST(request) {
  return handler(request);
}
