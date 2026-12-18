// Shared validation for a requested reply destination. This does not verify
// mailbox ownership or send email. Keep submitted addresses out of analytics.
export const REPLY_EMAIL_MAX_LENGTH = 254;
export const INQUIRY_MEMO_MAX_LENGTH = 1000;

export function normalizeReplyEmail(value) {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f]/.test(value)) return null;
  const email = value.trim();
  if (!email || email.length > REPLY_EMAIL_MAX_LENGTH) return null;
  const parts = email.split("@");
  if (parts.length !== 2) return null;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return null;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((label) => !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))) return null;
  // Preserve the local part; only the domain is case-insensitive by definition.
  return `${local}@${domain.toLowerCase()}`;
}

function replyPrefix(email) {
  return `Requested reply channel: email\nReply-to email: ${email}\nAddress authorization: declared by submitter; ownership not verified.\n\n`;
}

export function replyMemoLimit(email) {
  const normalized = normalizeReplyEmail(email);
  return normalized ? INQUIRY_MEMO_MAX_LENGTH - replyPrefix(normalized).length : INQUIRY_MEMO_MAX_LENGTH;
}

export function prepareInquiryReply({ email, confirmed, memo = "", required = false }) {
  if (typeof memo !== "string") return { error: "invalid_memo" };
  if (email === undefined || email === "") {
    if (required || confirmed === true) return { error: "email_required" };
    return memo.length <= INQUIRY_MEMO_MAX_LENGTH ? { email: "", memo } : { error: "memo_too_long" };
  }
  const normalized = normalizeReplyEmail(email);
  if (!normalized) return { error: "invalid_email" };
  if (confirmed !== true) return { error: "confirmation_required" };
  const combined = replyPrefix(normalized) + memo;
  if (combined.length > INQUIRY_MEMO_MAX_LENGTH) return { error: "memo_too_long" };
  return { email: normalized, memo: combined };
}
