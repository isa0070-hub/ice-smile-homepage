export const WORKER_PATH = "/api/assistant-chat/worker";
export const MAX_ANSWER_LENGTH = 8000;
export const MAX_RESPONSE_BYTES = 1024 * 1024;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FAIL_CODES = new Set(["generation_failed", "invalid_answer", "timeout", "adapter_unavailable"]);
const MAX_PROTECTION_BYPASS_LENGTH = 2048;

export class WorkerError extends Error {
  constructor(code, { status = 0, retryable = false } = {}) {
    // Never place remote response text, tokens, customer data, or provider errors here.
    super(`AI Desk worker: ${code}`);
    this.name = "WorkerError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

export function validateWorkerEndpoint(value, { allowLocalhost = false } = {}) {
  let url;
  try { url = new URL(value); } catch { throw new WorkerError("invalid_endpoint"); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(allowLocalhost && local && url.protocol === "http:")) ||
      url.username || url.password || url.search || url.hash || url.pathname !== WORKER_PATH) {
    throw new WorkerError("invalid_endpoint");
  }
  return url.href;
}

function vercelProtectionHeaders(target, value) {
  if (value === undefined) return {};
  if (typeof value !== "string" || value.length < 1 || value.length > MAX_PROTECTION_BYPASS_LENGTH ||
      !/^[\x21-\x7e]+$/.test(value)) {
    throw new WorkerError("invalid_vercel_protection_bypass");
  }
  const url = new URL(target);
  if (url.protocol !== "https:" || url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+vercel\.app$/.test(url.hostname)) {
    throw new WorkerError("vercel_protection_bypass_endpoint");
  }
  return { "x-vercel-protection-bypass": value };
}

function identifier(value) {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) throw new WorkerError("invalid_job");
  return value;
}

function boundedObject(value, maximum) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkerError("invalid_job");
  const encoded = JSON.stringify(value);
  if (encoded.length > maximum) throw new WorkerError("invalid_job");
  return JSON.parse(encoded);
}

export function validateJob(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkerError("invalid_job");
  if (typeof value.leaseToken !== "string" || !/^[0-9a-f]{64}$/.test(value.leaseToken)) {
    throw new WorkerError("invalid_job");
  }
  if (!Array.isArray(value.history) || value.history.length < 1 || value.history.length > 50) {
    throw new WorkerError("invalid_job");
  }
  const history = value.history.map((item) => {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string" ||
        !item.content.trim() || item.content.length > (item.role === "user" ? 4000 : MAX_ANSWER_LENGTH)) {
      throw new WorkerError("invalid_job");
    }
    return Object.freeze({ role: item.role, content: item.content });
  });
  if (history.at(-1).role !== "user" || history.filter((item) => item.role === "user").length > 20 ||
      history.filter((item) => item.role === "assistant").length > 20 ||
      history.reduce((sum, item) => sum + item.content.length, 0) > 240000) {
    throw new WorkerError("invalid_job");
  }
  return Object.freeze({
    id: identifier(value.id), leaseToken: value.leaseToken,
    sessionId: identifier(value.sessionId), messageId: identifier(value.messageId),
    history: Object.freeze(history),
    context: boundedObject(value.context ?? {}, 12000),
    knowledge: boundedObject(value.knowledge, 160000),
    policy: boundedObject(value.policy ?? {}, 12000),
  });
}

export function validateAnswer(value) {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_ANSWER_LENGTH ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new WorkerError("invalid_answer");
  }
  return value.trim();
}

async function readBoundedJson(response) {
  if (Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES) throw new WorkerError("invalid_response");
  if (!response.body?.getReader) throw new WorkerError("invalid_response");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new WorkerError("invalid_response");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return data;
  } catch (error) {
    if (error instanceof WorkerError) throw error;
    throw new WorkerError("invalid_response");
  } finally { reader.releaseLock(); }
}

export function createQueueClient({ endpoint, token, workerId, vercelProtectionBypass, fetchImpl = globalThis.fetch,
  requestTimeoutMs = 10000, allowLocalhost = false }) {
  const target = validateWorkerEndpoint(endpoint, { allowLocalhost });
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) throw new WorkerError("invalid_worker_token");
  if (typeof workerId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(workerId)) throw new WorkerError("invalid_worker_id");
  if (typeof fetchImpl !== "function") throw new WorkerError("fetch_unavailable");
  const protectionHeaders = vercelProtectionHeaders(target, vercelProtectionBypass);

  async function request(action, fields = {}, { signal } = {}) {
    if (signal?.aborted) throw new WorkerError("stopped");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, requestTimeoutMs);
    try {
      const response = await fetchImpl(target, {
        method: "POST", redirect: "error", cache: "no-store", credentials: "omit",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...protectionHeaders },
        body: JSON.stringify({ action, workerId, ...fields }), signal: controller.signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        const code = [401, 403].includes(response.status) ? "worker_unauthorized"
          : [404, 409, 410].includes(response.status) ? "lease_lost" : "worker_unavailable";
        throw new WorkerError(code, { status: response.status, retryable: response.status >= 500 || response.status === 429 });
      }
      const data = await readBoundedJson(response);
      if (data.ok !== true) throw new WorkerError("invalid_response");
      return data;
    } catch (error) {
      if (error instanceof WorkerError) throw error;
      throw new WorkerError(signal?.aborted ? "stopped" : "request_failed", { retryable: !signal?.aborted });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }

  return Object.freeze({
    heartbeat: (active, options) => request("heartbeat", active ? {
      activeJobId: identifier(active.id), leaseToken: active.leaseToken,
    } : {}, options),
    async claim(options) {
      const data = await request("claim", {}, options);
      if (data.job === null) return null;
      return validateJob(data.job);
    },
    complete: (job, text, options) => request("complete", {
      jobId: identifier(job.id), leaseToken: job.leaseToken, text: validateAnswer(text),
    }, options),
    fail: (job, code, options) => {
      if (!FAIL_CODES.has(code)) throw new WorkerError("invalid_failure_code");
      return request("fail", { jobId: identifier(job.id), leaseToken: job.leaseToken, code }, options);
    },
  });
}
