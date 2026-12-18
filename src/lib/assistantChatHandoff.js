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

  const branch = ["gangbyeon", "seolleung", "sindorim"].includes(session.context?.branch)
    ? session.context.branch : "";
  const branchLabel = { gangbyeon: "강변점", seolleung: "선릉점", sindorim: "신도림점" }[branch];
  const questionHistory = messages.filter((message) => message.role === "user" && message.state === "completed"
    && typeof message.content === "string" && message.content.trim());
  const fullQuestions = questionHistory.map((message, index) => `${index + 1}. ${message.content}`).join("\n\n");

  return {
    // Internal component identity only; never submit access tokens to staff.
    sourceSessionId: session.id,
    sourceReplyId: reply.id,
    branch,
    reference,
    // A chat's starting branch is not proof of the customer's final preference.
    // The separate inquiry form requires an explicit, editable final selection.
    // Preserve ALL questions without silent truncation; the editable form must
    // ask the submitter to shorten an overlong draft before any transmission.
    symptom: `희망 지점(채팅 시작 설정, 최종 확인 필요): ${branchLabel || "미정"}\n\n대화 전체 고객 질문(미해결 질문 확인용)\n${fullQuestions}\n\n마지막 AI 답변(사장 확인 전 초안)\n${reply.content}`,
  };
}
