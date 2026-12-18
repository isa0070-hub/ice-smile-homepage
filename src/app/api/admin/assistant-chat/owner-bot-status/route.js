import { adminSuccessResponse,requireAdminRequest } from "@/lib/adminApi";
import { ownerReviewEnabled } from "@/lib/assistantOwnerReviewServer";
import { ownerBotNotificationReady,chatDigestReady } from "@/lib/assistantOwnerBotNotify";

export const runtime="nodejs";
export const dynamic="force-dynamic";

// Read-only, authenticated status. Returns booleans only; never fetches,
// reveals, checks, or writes a Telegram token or Supabase API credential.
export async function GET(request) {
  const denied=requireAdminRequest(request);
  if(denied)return denied;
  let botConfigured=null,ownerBound=null;
  try{
    const response=await fetch("https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot",{
      cache:"no-store",signal:AbortSignal.timeout(7000),
      headers:{Accept:"application/json"},
    });
    const status=await response.json().catch(()=>null);
    if(response.ok && status?.ok===true && status.phase==="owner_bot_setup") {
      botConfigured=status.configured===true;
      ownerBound=status.ownerBound===true;
    }
  }catch{/* A network failure is unknown status, never an inactive assertion. */}
  return adminSuccessResponse({
    preview:process.env.VERCEL_ENV==="preview",
    privateReviewEnabled:ownerReviewEnabled(),
    dedicatedBotDispatchEnabled:ownerBotNotificationReady(),
    // Operational summaries share the same Preview-only owner bot guard,
    // but are not consented customer contact or staff-review requests.
    operationalDigestReady:chatDigestReady(),
    dedicatedBotConfigured:botConfigured,
    ownerIdentityBound:ownerBound,
    legacyInquiryBotUntouched:true,
  });
}
