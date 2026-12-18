import { timingSafeEqual } from "node:crypto";

const MAX_UPDATE_BYTES = 16 * 1024;
const WEBHOOK_SECRET = /^[A-Za-z0-9_-]{32,256}$/;
const BOT_PREFIX = /^([0-9]{5,20}):[A-Za-z0-9_-]{20,}$/;
const CHAT_ID = /^-?[1-9][0-9]{0,19}$/;
const USER_ID = /^[1-9][0-9]{0,19}$/;
const ORIGINAL_RECEIPT = /(?:^|\n)접수번호:[ \t]*([1-9][0-9]{0,16})[ \t]*(?=\r?\n|$)/g;
const PRIVATE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

const json = (body, status = 200) => Response.json(body, { status, headers: PRIVATE_HEADERS });

export function getTelegramOwnerReplyConfig(env = process.env) {
  // This endpoint can never be enabled in Production in the initial release.
  if (env.VERCEL_ENV !== "preview" ||
    env.ASSISTANT_CHAT_ENABLED !== "true" ||
    env.ASSISTANT_OWNER_REVIEW_ENABLED !== "true" ||
    env.ASSISTANT_TELEGRAM_OWNER_REPLY_ENABLED !== "true") return null;

  const bot = BOT_PREFIX.exec(env.TELEGRAM_BOT_TOKEN || "");
  const secret = env.ASSISTANT_TELEGRAM_WEBHOOK_SECRET;
  const chatId = env.TELEGRAM_CHAT_ID;
  const rawAllowed = env.ASSISTANT_TELEGRAM_ALLOWED_SENDER_IDS || "";
  const ids = rawAllowed.split(",").map((value) => value.trim());
  if (!bot || !WEBHOOK_SECRET.test(secret || "") ||
      !CHAT_ID.test(chatId || "") || ids.length < 1 || ids.length > 10 ||
      ids.some((value) => !USER_ID.test(value)) ||
      new Set(ids).size !== ids.length) return null;
  return {
    botId: bot[1],
    chatId,
    secret,
    allowedSenders: new Set(ids),
  };
}

function safeSecretEquals(provided, expected) {
  if (typeof provided !== "string" || provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(provided, "utf8"), Buffer.from(expected, "utf8"));
}

export function parseTelegramOwnerReply(update, config) {
  const message = update?.message;
  const original = message?.reply_to_message;
  if (!config || !message || !original ||
      message.sender_chat || message.forward_origin || message.is_automatic_forward ||
      !Number.isSafeInteger(message?.date) ||
      String(message.chat?.id ?? "") !== config.chatId ||
      String(original.chat?.id ?? "") !== config.chatId ||
      String(original.from?.id ?? "") !== config.botId ||
      original.from?.is_bot !== true ||
      !config.allowedSenders.has(String(message.from?.id ?? "")) ||
      message.from?.is_bot !== false ||
      !Number.isSafeInteger(original.message_id) || original.message_id <= 0 ||
      !Number.isSafeInteger(message.message_id) || message.message_id <= original.message_id ||
      typeof original.text !== "string" || typeof message.text !== "string") return null;

  if (message.is_topic_message && original.message_thread_id !== message.message_thread_id) return null;
  const ids = [...original.text.matchAll(ORIGINAL_RECEIPT)];
  if (ids.length !== 1) return null;
  const inquiryId = Number(ids[0][1]);
  const answer = message.text.trim();
  if (!Number.isSafeInteger(inquiryId) || inquiryId <= 0 ||
      answer.length < 1 || answer.length > 1800 ||
      answer.startsWith("/") ||
      /[\u0000-\u0009\u000b-\u001f\u007f]/.test(answer)) return null;
  return { inquiryId, answer };
}

async function limitedJson(request) {
  if (!request.body) return null;
  let size = 0;
  const chunks = [];
  const reader = request.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_UPDATE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const combined = new Uint8Array(size);
    let at = 0;
    for (const part of chunks) {
      combined.set(part, at);
      at += part.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(combined));
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export function createTelegramOwnerReplyHandler({ env = process.env, lookup, save }) {
  return async function handleTelegramOwnerReply(request) {
    const config = getTelegramOwnerReplyConfig(env);
    if (!config) return json({ ok: false }, 404);
    if (!safeSecretEquals(request.headers.get("x-telegram-bot-api-secret-token"), config.secret)) {
      return json({ ok: false }, 403);
    }
    if (request.method !== "POST" ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      Number(request.headers.get("content-length") || 0) > MAX_UPDATE_BYTES) {
      return json({ ok: false }, 400);
    }
    const update = await limitedJson(request);
    if (!update || typeof update !== "object" || Array.isArray(update)) return json({ ok: false }, 400);
    const info = parseTelegramOwnerReply(update, config);
    // Acknowledge unrelated updates, commands and unauthorized senders silently.
    // No stored data or sender details are ever returned to the Telegram caller.
    if (!info) return json({ ok: true });

    try {
      const review = await lookup(info.inquiryId);
      if (review?.ok !== true ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(review.reviewId || "")) {
        return json({ ok: true });
      }
      const saved = await save(review.reviewId, info.answer);
      if (saved?.ok !== true && saved?.code !== "conflict") {
        return json({ ok: false }, 503);
      }
      // A repeated or edited reply cannot overwrite an already-approved answer.
      return json({ ok: true });
    } catch {
      // Telegram may retry a transient failure; SQL's immutable answer rule
      // makes an identical retry idempotent. Never log private reply text.
      return json({ ok: false }, 503);
    }
  };
}
