// No model provider is contacted by the public guide or its deterministic FAQ.
// Production must fail closed for all paid-model chat routes until the owner
// explicitly approves both the existing launch flag and this cost-specific gate.
// Preview retains its already operating, separate credentials and behavior.
export const PAID_MODEL_APPROVAL_FLAG = "ASSISTANT_PAID_MODEL_USAGE_APPROVED";

// Netlify's commercial-eligible Free plan is evaluated only in a separate
// branch. Its deployment environments must fail closed for paid models until
// the shop owner explicitly approves the additional costs.
export function isFreeHostingEvaluation(env = process.env) {
  // NETLIFY is build-time only; Netlify Functions expose URL and SITE_ID
  // at runtime, so both phases must explicitly fail closed for paid models.
  return env.NETLIFY === "true" ||
    (typeof env.SITE_ID === "string" && env.SITE_ID.length > 0 &&
      typeof env.URL === "string" && env.URL.startsWith("https://"));
}

export function productionPublicGuideOnly(env = process.env) {
  return (env.VERCEL_ENV === "production" || isFreeHostingEvaluation(env))
    && env[PAID_MODEL_APPROVAL_FLAG] !== "true";
}

export function paidModelUseApproved(env = process.env) {
  return !(env.VERCEL_ENV === "production" || isFreeHostingEvaluation(env))
    || env[PAID_MODEL_APPROVAL_FLAG] === "true";
}
