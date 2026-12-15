export function createInquirySubmissionToken() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const value = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20),
  ].join("-");
}

export async function submitOnlineInquiry(form, submissionToken) {
  const response = await fetch("/api/online-inquiries", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": submissionToken,
    },
    body: JSON.stringify(form),
    cache: "no-store",
    credentials: "same-origin",
  });
  const result = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      result?.message || "접수 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    );
    error.status = response.status;
    if (typeof result?.code === "string") error.code = result.code;
    throw error;
  }

  if (
    result?.ok !== true ||
    typeof result.inserted !== "boolean" ||
    (result.inserted !== true && result.duplicate !== true)
  ) {
    throw new Error(
      "접수 저장 결과를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }

  return result;
}
