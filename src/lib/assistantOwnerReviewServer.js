import { paidModelUseApproved } from "./assistantBillingMode.js";
import "server-only";

export const OWNER_REVIEW_FLAG = "ASSISTANT_OWNER_REVIEW_ENABLED";
export function ownerReviewEnabled(env = process.env) {
  return env[OWNER_REVIEW_FLAG] === "true"
    && env.ASSISTANT_CHAT_ENABLED === "true"
    && paidModelUseApproved(env)
    && (env.VERCEL_ENV !== "production" || env.ASSISTANT_AI_DESK_PRODUCTION_ENABLED === "true");
}

export async function ownerReviewStore(action, payload) {
  const { supabaseAdmin } = await import("./supabaseAdmin.js");
  const { data, error } = await supabaseAdmin.rpc("assistant_chat_owner_review", {
    p_action: action, p_payload: payload,
  });
  if (error || !data || typeof data.ok !== "boolean") {
    throw new Error("Owner review storage unavailable");
  }
  return data;
}
