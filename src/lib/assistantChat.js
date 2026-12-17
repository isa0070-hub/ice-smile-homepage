import { paidModelUseApproved } from "./assistantBillingMode.js";
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

export const CHAT_LIMITS = Object.freeze({ maxMessageChars: 4000, maxReplyChars: 8000, maxTurns: 20 });
export const CHAT_RETENTION_DAYS = 7;
export const CHAT_PRIVACY_VERSION = "2026-12-15";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{64}$/;
const WORKER_ID = /^[A-Za-z0-9_-]{1,80}$/;
const BRANCHES = new Set(["", "gangbyeon", "seolleung", "sindorim"]);
const FAIL_CODES = new Set(["generation_failed", "invalid_answer", "timeout", "adapter_unavailable"]);
const ERROR_STATUS = {
  invalid_request: 400, invalid_reference: 400, forbidden: 403, not_found: 404,
  conflict: 409, closed: 409, pending_message: 409, lease_lost: 409,
  limit_reached: 429, rate_limited: 429, not_configured: 503,
  worker_offline: 503, backend_unavailable: 503,
};
const ERROR_TEXT = {
  invalid_request: "Please check the request and try again.",
  invalid_reference: "The reference could not be confirmed. Start without it or try again later.",
  forbidden: "This request is not allowed.",
  not_found: "This session is unavailable or its access key has expired.",
  conflict: "This message identifier has already been used for different content.",
  closed: "This session has ended.",
  pending_message: "Please wait for the current question to finish.",
  lease_lost: "This response task is no longer assigned to this worker.",
  limit_reached: "This session has reached its message limit.",
  rate_limited: "Please wait before trying again.",
  not_configured: "Chat is not connected yet.",
  worker_offline: "The assistant is temporarily offline. Your saved conversation is still available.",
  backend_unavailable: "The chat service could not be reached. Please try again later.",
};

export function chatHash(value, purpose) {
  return createHash("sha256").update(`ismile-chat-${purpose}\0${value}`).digest("hex");
}

export function chatResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...(body.retryAfter ? { "Retry-After": String(body.retryAfter) } : {}),
    },
  });
}

function failure(code, retryAfter) {
  return chatResponse({ ok: false, code, message: ERROR_TEXT[code] || ERROR_TEXT.backend_unavailable,
    ...(retryAfter ? { retryAfter } : {}) }, ERROR_STATUS[code] || 503);
}

function storeResponse(result, successStatus = 200) {
  if (!result || typeof result !== "object" || Array.isArray(result) || typeof result.ok !== "boolean") {
    return failure("backend_unavailable");
  }
  if (!result.ok) {
    // Database and provider diagnostics must never become customer-visible text.
    const code = Object.hasOwn(ERROR_STATUS, result.code) ? result.code : "backend_unavailable";
    const retry = Number.isInteger(result.retryAfter) ? Math.max(1, Math.min(3600, result.retryAfter)) : undefined;
    return failure(code, retry);
  }
  return chatResponse(result, successStatus);
}

function bearer(request) {
  const match = /^Bearer ([0-9a-f]{64})$/i.exec(request.headers.get("authorization") || "");
  return match && TOKEN.test(match[1]) ? match[1] : null;
}

function textValue(value, maxLength) {
  if (typeof value !== "string" || value.length > maxLength || !value.trim()) return null;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return null;
  return value.replace(/\r\n?/g, "\n").trim();
}

function sameSiteOrMachine(request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  // An absent Origin supports non-browser customer assistants; it does not bypass session authentication.
  if (!origin) return true;
  try { return origin === new URL(request.url).origin; } catch { return false; }
}

function exactKeys(value, allowed) {
  return value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).every((key) => allowed.includes(key));
}

async function readBody(request, maximum = 32 * 1024) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { error: chatResponse({ ok: false, code: "invalid_request", message: "Use application/json." }, 415) };
  }
  if (Number(request.headers.get("content-length") || 0) > maximum) {
    return { error: chatResponse({ ok: false, code: "invalid_request", message: "The request is too large." }, 413) };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: failure("invalid_request") };
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        return { error: chatResponse({ ok: false, code: "invalid_request", message: "The request is too large." }, 413) };
      }
      chunks.push(value);
    }
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: failure("invalid_request") };
    return { value };
  } catch { return { error: failure("invalid_request") }; }
}

function clientIp(request) {
  // Vercel supplies x-vercel-forwarded-for. On another host, configure a trusted proxy
  // which overwrites these headers; never trust a client-provided forwarding chain.
  const trusted = request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for") || "";
  const candidate = trusted.split(",")[0].trim().replace(/^::ffff:/, "");
  return isIP(candidate) ? candidate : "unknown";
}

function configurationState(env) {
  // Keep the existing activation predicates in one place. URL/key presence is
  // not a claim that the database connection or credentials have been tested.
  const requirements = {
    ASSISTANT_PAID_MODEL_USAGE_APPROVED: paidModelUseApproved(env),
    ASSISTANT_CHAT_ENABLED: env.ASSISTANT_CHAT_ENABLED === "true"
      && (env.VERCEL_ENV !== "production" || env.ASSISTANT_AI_DESK_PRODUCTION_ENABLED === "true"),
    ASSISTANT_CHAT_WORKER_TOKEN: TOKEN.test(env.ASSISTANT_CHAT_WORKER_TOKEN || ""),
    NEXT_PUBLIC_SUPABASE_URL: Boolean(env.NEXT_PUBLIC_SUPABASE_URL),
    SUPABASE_SECRET_KEY: Boolean(env.SUPABASE_SECRET_KEY),
  };
  return {
    configured: requirements.ASSISTANT_PAID_MODEL_USAGE_APPROVED
      && requirements.ASSISTANT_CHAT_ENABLED && requirements.ASSISTANT_CHAT_WORKER_TOKEN,
    storageConfigured: requirements.NEXT_PUBLIC_SUPABASE_URL && requirements.SUPABASE_SECRET_KEY,
    missingOrInvalid: Object.keys(requirements).filter((name) => !requirements[name]),
  };
}

/** Dependency injection keeps the HTTP/security contract testable without live customer data. */
export function createAssistantChatHandlers({ store, resolveReference, buildKnowledge, policy,
  env = process.env, now = () => Date.now(), randomToken = () => randomBytes(32).toString("hex"), newId = randomUUID }) {
  const counters = new Map();
  const configured = () => configurationState(env).configured;
  const storageConfigured = () => configurationState(env).storageConfigured;
  function ipHash(request) {
    const secret = env.INQUIRY_RATE_LIMIT_SECRET || env.SUPABASE_SECRET_KEY || env.ASSISTANT_CHAT_WORKER_TOKEN;
    if (!secret || Buffer.byteLength(secret) < 32) throw new Error("Missing chat rate-limit configuration.");
    return createHmac("sha256", secret).update(`assistant-chat-ip\0${clientIp(request)}`).digest("hex");
  }
  function publicGuard(request, mode, limit = 90) {
    if (!sameSiteOrMachine(request)) return failure("forbidden");
    const key = `${mode}:${ipHash(request)}`;
    const clock = now();
    if (counters.size > 10000) {
      for (const [k, v] of counters) if (v.until <= clock) counters.delete(k);
      if (counters.size > 10000 && !counters.has(key)) return failure("rate_limited", 60);
    }
    const counter = counters.get(key);
    if (!counter || counter.until <= clock) counters.set(key, { count: 1, until: clock + 60000 });
    else if (counter.count >= limit) return failure("rate_limited", Math.max(1, Math.ceil((counter.until - clock) / 1000)));
    else counter.count += 1;
    return null;
  }
  function sessionAccess(request, id) {
    const token = bearer(request);
    return UUID.test(id || "") && token ? { id: id.toLowerCase(), tokenHash: chatHash(token, "session") } : null;
  }
  async function safely(fn) {
    try { return await fn(); } catch { return failure("backend_unavailable"); }
  }

  return {
    status: async (request) => safely(async () => {
      const defaults = { ok: true, available: false, reason: "not_configured", limits: CHAT_LIMITS, retentionDays: CHAT_RETENTION_DAYS };
      const configuration = configurationState(env);
      if (!configuration.configured || !configuration.storageConfigured) {
        // Only fixed requirement names leave the server, and only on Preview.
        // Never return environment values, lengths, hashes, URLs or credentials.
        if (env.VERCEL_ENV === "preview") return chatResponse({ ...defaults, setup: {
          schema: "ismile-ai-desk-setup", version: 1,
          missingOrInvalid: configuration.missingOrInvalid,
        } });
        return chatResponse(defaults);
      }
      const rejected = publicGuard(request, "read");
      if (rejected) return rejected;
      try {
        const state = await store("status", {});
        if (!state?.ok) return chatResponse({ ...defaults, reason: "backend_unavailable" });
        return chatResponse({ ...defaults, available: state.available === true, reason: state.available ? "ready" : "worker_offline" });
      } catch { return chatResponse({ ...defaults, reason: "backend_unavailable" }); }
    }),

    create: async (request) => safely(async () => {
      if (!configured() || !storageConfigured()) return failure("not_configured");
      const rejected = publicGuard(request, "write", 30);
      if (rejected) return rejected;
      const body = await readBody(request);
      if (body.error) return body.error;
      const value = body.value;
      if (!exactKeys(value, ["branch", "reference", "privacyConsent"]) || value.privacyConsent !== true
        || !BRANCHES.has(value.branch ?? "")) return failure("invalid_request");
      let reference = null;
      if (value.reference != null) {
        if (!exactKeys(value.reference, ["kind", "slug"])) return failure("invalid_reference");
        reference = await resolveReference(value.reference);
        if (!reference) return failure("invalid_reference");
      }
      const token = randomToken();
      const result = await store("create", { id: newId(), tokenHash: chatHash(token, "session"), ipHash: ipHash(request),
        context: { branch: value.branch || "", reference }, privacyVersion: CHAT_PRIVACY_VERSION });
      if (!result?.ok) return storeResponse(result);
      if (!UUID.test(result.session?.id || "")) return failure("backend_unavailable");
      // The raw room key is returned only once and never persisted in the database.
      return chatResponse({ ok: true, session: result.session, token }, 201);
    }),

    read: async (request, id) => safely(async () => {
      if (!storageConfigured()) return failure("not_configured");
      const rejected = publicGuard(request, "read");
      if (rejected) return rejected;
      const access = sessionAccess(request, id);
      if (!access) return failure("not_found");
      const result = await store("read", access);
      if (result?.ok && !configured()) return chatResponse({ ...result, available: false, reason: "not_configured" });
      return storeResponse(result);
    }),

    send: async (request, id) => safely(async () => {
      if (!configured() || !storageConfigured()) return failure("not_configured");
      const rejected = publicGuard(request, "write", 30);
      if (rejected) return rejected;
      const access = sessionAccess(request, id);
      if (!access) return failure("not_found");
      const body = await readBody(request);
      if (body.error) return body.error;
      const value = body.value;
      const text = textValue(value.text, CHAT_LIMITS.maxMessageChars);
      if (!exactKeys(value, ["clientMessageId", "text"]) || !UUID.test(value.clientMessageId || "") || !text) return failure("invalid_request");
      // The SQL transaction performs duplicate lookup before worker/rate checks.
      return storeResponse(await store("send", { ...access, messageId: value.clientMessageId.toLowerCase(), text }));
    }),

    close: async (request, id) => safely(async () => {
      if (!storageConfigured()) return failure("not_configured");
      const rejected = publicGuard(request, "write", 30);
      if (rejected) return rejected;
      const access = sessionAccess(request, id);
      if (!access) return failure("not_found");
      return storeResponse(await store("close", access));
    }),

    worker: async (request) => safely(async () => {
      if (!configured() || !storageConfigured()) return failure("not_configured");
      // Worker requests are never accepted from a browser origin.
      if (request.headers.has("origin")) return failure("forbidden");
      const token = bearer(request);
      if (!token || !timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(env.ASSISTANT_CHAT_WORKER_TOKEN, "hex"))) return failure("forbidden");
      const body = await readBody(request);
      if (body.error) return body.error;
      const value = body.value;
      if (!WORKER_ID.test(value.workerId || "")) return failure("invalid_request");
      if (value.action === "heartbeat") {
        if (!exactKeys(value, ["action", "workerId", "activeJobId", "leaseToken"])) return failure("invalid_request");
        const payload = { workerId: value.workerId };
        if (value.activeJobId || value.leaseToken) {
          if (!UUID.test(value.activeJobId || "") || !TOKEN.test(value.leaseToken || "")) return failure("invalid_request");
          payload.activeJobId = value.activeJobId.toLowerCase();
          payload.leaseHash = chatHash(value.leaseToken, "lease");
        }
        return storeResponse(await store("heartbeat", payload));
      }
      if (value.action === "claim") {
        if (!exactKeys(value, ["action", "workerId"])) return failure("invalid_request");
        const leaseToken = randomToken();
        const result = await store("claim", { workerId: value.workerId, leaseHash: chatHash(leaseToken, "lease") });
        if (!result?.ok || !result.job) return storeResponse(result);
        const knowledge = await buildKnowledge(result.job.context);
        return chatResponse({ ok: true, job: { ...result.job, leaseToken, knowledge, policy } });
      }
      if (value.action === "complete" || value.action === "fail") {
        if (!UUID.test(value.jobId || "") || !TOKEN.test(value.leaseToken || "")) return failure("invalid_request");
        const payload = { workerId: value.workerId, jobId: value.jobId.toLowerCase(), leaseHash: chatHash(value.leaseToken, "lease") };
        if (value.action === "complete") {
          const text = textValue(value.text, CHAT_LIMITS.maxReplyChars);
          if (!exactKeys(value, ["action", "workerId", "jobId", "leaseToken", "text"]) || !text) return failure("invalid_request");
          return storeResponse(await store("complete", { ...payload, text, textHash: chatHash(text, "reply") }));
        }
        if (!exactKeys(value, ["action", "workerId", "jobId", "leaseToken", "code"]) || !FAIL_CODES.has(value.code)) return failure("invalid_request");
        return storeResponse(await store("fail", { ...payload, code: value.code }));
      }
      return failure("invalid_request");
    }),
  };
}
