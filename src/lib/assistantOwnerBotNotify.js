import { paidModelUseApproved } from "./assistantBillingMode.js";
// Server-side bridge to the independent owner bot. Production remains closed
// until an explicit production launch flag is enabled after live acceptance.
// This code never runs in a client or touches the original Telegram bot.
const REVIEW = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EDGE_URL = "https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot";

export function assistantLaunchAllowed(env=process.env) {
  // Netlify Free evaluation always requires cost-specific owner approval, even
  // when a stale Vercel Preview flag has been copied into deployment settings.
  if ((env.NETLIFY === "true" || (env.SITE_ID && env.URL?.startsWith("https://"))) && !paidModelUseApproved(env)) return false;
  if (env.VERCEL_ENV === "preview") return true;
  return env.VERCEL_ENV === "production"
    && paidModelUseApproved(env)
    && env.ASSISTANT_AI_DESK_PRODUCTION_ENABLED === "true";
}
export function ownerBotNotificationReady(env=process.env) {
  return assistantLaunchAllowed(env)
    && env.ASSISTANT_CHAT_ENABLED === "true"
    && env.ASSISTANT_OWNER_REVIEW_ENABLED === "true"
    && env.ASSISTANT_OWNER_BOT_DISPATCH_ENABLED === "true"
    && typeof env.SUPABASE_SECRET_KEY === "string"
    && env.SUPABASE_SECRET_KEY.length >= 32
    && env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"") ===
       "https://lrgthpvydwpfjkczxwur.supabase.co";
}
export async function notifyOwnerBotReview(reviewId,{env=process.env,fetchImpl=fetch}={}) {
  if(!ownerBotNotificationReady(env))return "disabled";
  if(!REVIEW.test(reviewId||""))return "invalid";
  try{
    const response=await fetchImpl(EDGE_URL,{
      method:"POST",cache:"no-store",
      headers:{"Content-Type":"application/json",
        "x-ismile-owner-bot-internal-key":env.SUPABASE_SECRET_KEY},
      body:JSON.stringify({kind:"notify",reviewId}),
      signal:AbortSignal.timeout(10000),
    });
    const body=await response.json().catch(()=>null);
    if(response.ok && body?.ok===true)
      return body.status==="sent"?"sent":body.status==="already_reserved"?"already_reserved":"unconfirmed";
  }catch{/* The saved, consented inquiry remains available to the owner. */}
  return "unconfirmed";
}

/**
 * Operational-only consultation digest. The private DB returns categorical,
 * fixed-vocabulary labels; no contact details, raw chat, session token,
 * customer question or AI response can be placed in the Telegram request.
 * This does not turn a no-consent conversation into a staff inquiry.
 */
export function chatDigestReady(env=process.env) {
  // Independent of contact consent or staff-review flags. Preview retains its
  // current default. Production needs explicit digest + go-live opt-ins.
  return assistantLaunchAllowed(env)
    && env.ASSISTANT_CHAT_ENABLED === "true"
    && (env.VERCEL_ENV === "production"
      ? env.ASSISTANT_CHAT_DIGEST_ENABLED === "true"
      : env.ASSISTANT_CHAT_DIGEST_ENABLED !== "false")
    && typeof env.SUPABASE_SECRET_KEY === "string"
    && env.SUPABASE_SECRET_KEY.length >= 32
    && env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"") ===
      "https://lrgthpvydwpfjkczxwur.supabase.co";
}
export async function notifyOwnerBotChatDigest(jobId,{env=process.env,fetchImpl=fetch}={}) {
  if(!chatDigestReady(env))return "disabled";
  if(!REVIEW.test(jobId||""))return "invalid";
  try{
    const response=await fetchImpl(EDGE_URL,{
      method:"POST",cache:"no-store",
      headers:{"Content-Type":"application/json",
        "x-ismile-owner-bot-internal-key":env.SUPABASE_SECRET_KEY},
      body:JSON.stringify({kind:"chat_digest",jobId}),
      signal:AbortSignal.timeout(6500),
    });
    const body=await response.json().catch(()=>null);
    if(response.ok&&body?.ok===true)
      return ["sent","already_reserved"].includes(body.status)?body.status:"unconfirmed";
  }catch{/* A failed summary must never break the customer's saved answer. */}
  return "unconfirmed";
}
