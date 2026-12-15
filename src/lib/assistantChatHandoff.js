// A staff inquiry starts as a local, editable snapshot. This module never
// submits a request, extracts contact details, or includes a room access token.
export const STAFF_INQUIRY_QUESTION_MAX_LENGTH = 2000;

export function isChatStaffDraftCurrent(draft, session, now = Date.now()) {
  const expiresAt = Date.parse(session?.expiresAt);
  return Boolean(draft && session && draft.sourceSessionId === session.id
    && session.status === "open" && Number.isFinite(expiresAt) && expiresAt > now);
}

export function prepareChatStaffDraft({ session, messages, pending = false, ending = false, now = Date.now() }) {
  if (pending || ending || !Array.isArray(messages)
    || !isChatStaffDraftCurrent({ sourceSessionId: session?.id }, session, now)) return null;
  if (messages.some((message) => message.role === "user" && ["queued", "processing"].includes(message.state))) return null;

  const question = messages.findLast((message) => message.role === "user");
  if (!question || question.state !== "completed" || typeof question.content !== "string") return null;
  const reply = messages.findLast((message) => message.role === "assistant" && message.state === "completed" && message.replyTo === question.id);
  if (!reply || typeof reply.content !== "string" || !reply.content.trim()) return null;

  const source = session.context?.reference;
  const reference = source && ["repair_case", "repair_service"].includes(source.kind) && typeof source.slug === "string"
    ? {
      kind: source.kind,
      slug: source.slug,
      href: `${source.kind === "repair_case" ? "/repair-cases/" : "/repair-services/"}${encodeURIComponent(source.slug)}`,
      label: typeof source.label === "string" ? source.label : "Repair reference",
    } : null;

  return {
    // Internal component identity only; do not send these identifiers to intake.
    sourceSessionId: session.id,
    sourceReplyId: reply.id,
    branch: ["gangbyeon", "seolleung", "sindorim"].includes(session.context?.branch) ? session.context.branch : "",
    reference,
    // Preserve every character. An oversized draft must be edited explicitly.
    symptom: `Latest customer question\n${question.content}\n\nLatest AI reply — review before submission\n${reply.content}`,
  };
}
