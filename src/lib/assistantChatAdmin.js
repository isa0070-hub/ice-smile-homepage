// Read-only HTTP boundary. Production supplies the existing signed admin-session
// verifier and a server-only database adapter; neither is supplied by a client.
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie",
};

function json(body, status = 200) {
  return Response.json(body, { status, headers: PRIVATE_HEADERS });
}

function failure(code) {
  const errors = {
    invalid_request: [400, "조회 조건이 올바르지 않습니다."],
    not_found: [404, "상담을 찾을 수 없거나 대화 조회 기간이 만료되었습니다."],
    not_configured: [503, "상담 기록 저장소 연결을 준비하고 있습니다. 아직 상담 건수를 확인할 수 없습니다."],
    backend_unavailable: [503, "상담 기록을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요."],
  };
  const safeCode = Object.hasOwn(errors, code) ? code : "backend_unavailable";
  const [status, message] = errors[safeCode];
  return json({ success: false, code: safeCode, message }, status);
}

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid chat count.");
  return value;
}

function counters(value) {
  return {
    conversations: count(value?.conversations),
    questions: count(value?.questions),
    replies: count(value?.replies),
  };
}

function timestamp(value, nullable = false) {
  if (nullable && value == null) return null;
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw new Error("Invalid chat timestamp.");
  }
  return value;
}

function context(value) {
  const result = { branch: "", reference: null };
  if (["gangbyeon", "seolleung", "sindorim"].includes(value?.branch)) result.branch = value.branch;
  const source = value?.reference;
  if (source && ["repair_case", "repair_service"].includes(source.kind)) {
    // The chat intake validates references against published shop material.
    // Whitelist fields again here; never serialize an entire private DB row.
    result.reference = Object.fromEntries(
      ["kind", "slug", "label", "branchSlug", "href", "url"]
        .filter((key) => typeof source[key] === "string")
        .map((key) => [key, source[key]]),
    );
  }
  return result;
}

function session(value) {
  if (!SESSION_ID.test(value?.id || "") || !["open", "closed"].includes(value?.status)) {
    throw new Error("Invalid chat session.");
  }
  if (!["queued", "processing", "completed", "failed"].includes(value.lastQuestionState)) {
    throw new Error("Invalid chat state.");
  }
  if (typeof value.firstQuestion !== "string") throw new Error("Invalid chat preview.");
  return {
    id: value.id,
    createdAt: timestamp(value.createdAt),
    startedAt: timestamp(value.startedAt),
    expiresAt: timestamp(value.expiresAt),
    closedAt: timestamp(value.closedAt, true),
    status: value.status,
    context: context(value.context),
    questionCount: count(value.questionCount),
    replyCount: count(value.replyCount),
    lastActivityAt: timestamp(value.lastActivityAt),
    lastQuestionState: value.lastQuestionState,
    firstQuestion: value.firstQuestion,
  };
}

function overview(value) {
  if (!Array.isArray(value.sessions) || value.sessions.length > 25 ||
      !Array.isArray(value.daily) || value.daily.length !== 7 ||
      value.timezone !== "Asia/Seoul" || value.page?.limit !== 25 ||
      typeof value.page?.hasMore !== "boolean") throw new Error("Invalid chat overview.");
  return {
    asOf: timestamp(value.asOf),
    timezone: value.timezone,
    trackingStartedAt: timestamp(value.trackingStartedAt),
    historyCompleteFrom: timestamp(value.historyCompleteFrom),
    backfilledFrom: timestamp(value.backfilledFrom, true),
    summary: {
      today: counters(value.summary?.today),
      month: counters(value.summary?.month),
      allTime: counters(value.summary?.allTime),
    },
    daily: value.daily.map((row) => {
      if (typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
        throw new Error("Invalid chat date.");
      }
      return { date: row.date, ...counters(row) };
    }),
    retainedSessions: count(value.retainedSessions),
    sessions: value.sessions.map(session),
    page: { offset: count(value.page.offset), limit: 25, hasMore: value.page.hasMore },
  };
}

function transcript(value, id) {
  const selected = session(value.session);
  if (selected.id !== id || !Array.isArray(value.messages) || value.messages.length > 40) {
    throw new Error("Invalid chat transcript.");
  }
  return {
    session: selected,
    messages: value.messages.map((message) => {
      if (!SESSION_ID.test(message?.id || "") || !["user", "assistant"].includes(message.role) ||
          typeof message.content !== "string" ||
          !["queued", "processing", "completed", "failed"].includes(message.state)) {
        throw new Error("Invalid chat message.");
      }
      return {
        id: message.id,
        role: message.role,
        content: message.content,
        state: message.state,
        createdAt: timestamp(message.createdAt),
        replyTo: typeof message.replyTo === "string" ? message.replyTo : null,
      };
    }),
  };
}

export function createAssistantChatAdminHandlers({ authorize, store, env = process.env }) {
  async function guard(request) {
    const denied = await authorize(request);
    if (denied) {
      for (const [key, value] of Object.entries(PRIVATE_HEADERS)) denied.headers.set(key, value);
      return denied;
    }
    return null;
  }

  async function readStore(action, payload, project) {
    if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return failure("not_configured");
    try {
      const result = await store(action, payload);
      if (result?.ok !== true) return failure(result?.code);
      return json({ success: true, ...project(result), featureEnabled: env.ASSISTANT_CHAT_ENABLED === "true" });
    } catch (error) {
      return failure(error?.code === "CHAT_ADMIN_NOT_CONFIGURED" ? "not_configured" : "backend_unavailable");
    }
  }

  return {
    async overview(request) {
      const denied = await guard(request);
      if (denied) return denied;
      const query = new URL(request.url).searchParams;
      const offset = query.get("offset") ?? "0";
      if ([...query.keys()].some((key) => key !== "offset") || query.getAll("offset").length > 1 ||
          !/^(0|[1-9]\d{0,4})$/.test(offset) || Number(offset) > 10000) return failure("invalid_request");
      return readStore("overview", { offset: Number(offset) }, overview);
    },
    async read(request, id) {
      const denied = await guard(request);
      if (denied) return denied;
      if (!SESSION_ID.test(id || "") || new URL(request.url).search.length > 0) return failure("invalid_request");
      const normalizedId = id.toLowerCase();
      return readStore("read", { id: normalizedId }, (result) => transcript(result, normalizedId));
    },
  };
}
