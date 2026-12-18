// No model provider is contacted by the public guide or its deterministic FAQ.
// Production must fail closed for all paid-model chat routes until the owner
// explicitly approves both the existing launch flag and this cost-specific gate.
// Preview retains its already operating, separate credentials and behavior.
export const PAID_MODEL_APPROVAL_FLAG = "ASSISTANT_PAID_MODEL_USAGE_APPROVED";

export function productionPublicGuideOnly(env = process.env) {
  return env.VERCEL_ENV === "production"
    && env[PAID_MODEL_APPROVAL_FLAG] !== "true";
}

export function paidModelUseApproved(env = process.env) {
  return env.VERCEL_ENV !== "production"
    || env[PAID_MODEL_APPROVAL_FLAG] === "true";
}
