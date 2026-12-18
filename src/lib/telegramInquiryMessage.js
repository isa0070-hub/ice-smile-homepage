const TELEGRAM_MESSAGE_MAX_LENGTH = 3900;
const TELEGRAM_ADMIN_URL =
  "https://www.ismileagain.co.kr/admin/online-inquiries";
const TELEGRAM_UNSAFE_CONTROL_CHARACTERS =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;

function cleanTelegramText(value) {
  if (typeof value !== "string") {
    return "-";
  }

  return (
    value
      .replace(/\r\n?/g, "\n")
      .replace(/[\u2028\u2029]/g, "\n")
      .replace(TELEGRAM_UNSAFE_CONTROL_CHARACTERS, "")
      .trim() || "-"
  );
}

function telegramSingleLine(value) {
  return cleanTelegramText(value).replace(/\s+/g, " ");
}

function telegramMultiline(value) {
  return cleanTelegramText(value)
    .split("\n")
    .map((line) => `│ ${line}`)
    .join("\n");
}

function keepFooterWithinLimit(body, footer) {
  const completeMessage = `${body}\n\n${footer}`;

  if (Array.from(completeMessage).length <= TELEGRAM_MESSAGE_MAX_LENGTH) {
    return completeMessage;
  }

  const truncatedSuffix = `\n│ … (긴 내용 일부 생략)\n\n${footer}`;
  const availableBodyLength =
    TELEGRAM_MESSAGE_MAX_LENGTH - Array.from(truncatedSuffix).length;

  return `${Array.from(body).slice(0, availableBodyLength).join("").trimEnd()}${truncatedSuffix}`;
}

export function buildTelegramInquiryMessage(inquiry, inquiryId) {
  // Reply requests may come from a person or an assistant. This label is a
  // workflow hint, not a verified agent identity or an owner-approval signal.
  const smsReply = inquiry.reply_to_sms === true;
  const callReply = inquiry.reply_to_call === true;
  const replyRequested = Boolean(inquiry.reply_to_email || smsReply || callReply);
  const preferredBranch = telegramSingleLine(inquiry.preferred_branch);
  const body = [
    replyRequested ? "🔔 수리 상담 · 확인 후 회신 요청" : "🔔 새 온라인 접수",
    "",
    `📍 방문/접수 희망 지점: ${preferredBranch}`,
    "※ 접수자가 선택한 희망 지점입니다. 방문 예약·수리 가능 여부는 확정되지 않았습니다.",
    "",
    `접수번호: ${telegramSingleLine(String(inquiryId ?? "-"))}`,
    `접수일시: ${new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "medium" }).format(new Date())}`,
    `성함: ${telegramSingleLine(inquiry.customer_name)}`,
    `연락처: ${telegramSingleLine(inquiry.phone)}`,
    ...(inquiry.reply_to_email ? [`요청 회신 이메일: ${telegramSingleLine(inquiry.reply_to_email)}`] : []),
    ...(smsReply ? ["요청 회신 방식: 고객 연락처로 문자(SMS) 회신 · 자동문자 미연동"] : []),
    ...(callReply ? ["요청 회신 방식: 고객 연락처로 직접 전화 · 자동전화 미연동"] : []),
    `기기: ${telegramSingleLine(inquiry.device)}`,
    `모델: ${telegramSingleLine(inquiry.model)}`,
    `연락가능시간: ${telegramSingleLine(inquiry.contact_time)}`,
    "",
    replyRequested ? "┌ 고객 문의·상담 요약" : "┌ 증상·문의 내용",
    telegramMultiline(inquiry.symptom),
    replyRequested ? "└ 고객 문의·상담 요약 끝" : "└ 증상·문의 내용 끝",
    "",
    "┌ 추가 메모",
    telegramMultiline(inquiry.memo),
    "└ 추가 메모 끝",
  ].join("\n");

  return keepFooterWithinLimit(
    body,
    `${replyRequested ? "담당자 확인 후 고객이 지정한 이메일·문자(SMS)·전화 방식으로 직접 회신해 주세요.\n현재 이 알림의 답글은 고객 채팅으로 자동 전달되지 않습니다.\n" : ""}관리자 확인: ${TELEGRAM_ADMIN_URL}`,
  );
}

export function buildTelegramInquiryLinkMessage(inquiryId) {
  return [
    "🔔 새 온라인 접수 1건이 등록되었습니다.",
    `접수번호: ${telegramSingleLine(String(inquiryId ?? "-"))}`,
    `접수일시: ${new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "medium" }).format(new Date())}`,
    "고객 정보와 문의 내용은 관리자 화면에서 확인해 주세요.",
    TELEGRAM_ADMIN_URL,
  ].join("\n");
}
