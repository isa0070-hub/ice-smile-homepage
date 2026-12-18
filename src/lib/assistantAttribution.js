// These describe observed referral channels and explicit visitor choices.
// A referral from an AI service is not proof that an AI visited the site.
export const ASSISTANT_MEASUREMENT_ID = "G-YELJDXWV3G";
export const ASSISTANT_PAGE_PATH = "/assistant";
export const ASSISTANT_PAGE_LOCATION =
  "https://www.ismileagain.co.kr/assistant";

export const ASSISTANT_EVENT_NAMES = Object.freeze([
  "assistant_visit",
  "assistant_topic",
  "assistant_fallback",
  "assistant_handoff",
  "assistant_resolved",
]);

export const ASSISTANT_ENTRY_IDS = Object.freeze([
  "header",
  "phone_dialog",
  "footer",
  "branch",
  "contact",
  "naver_place",
  "blog",
  "direct",
  "homepage",
  "mobile_menu",
  "repair_case",
  "repair_service",
]);

export const ASSISTANT_BRANCH_IDS = Object.freeze([
  "seolleung",
  "gangbyeon",
  "sindorim",
]);

export const ASSISTANT_TOPIC_IDS = Object.freeze([
  "hours",
  "location",
  "model",
  "intake",
  "services",
  "estimate",
  "shipping",
  "warranty",
]);

export const ASSISTANT_HANDOFF_IDS = Object.freeze([
  "online_inquiry",
  "naver_talk",
  "kakao_talk",
  "phone",
  "email",
  "assistant_chat",
]);

export const ASSISTANT_FALLBACK_IDS = Object.freeze([
  "needs_review",
  "unsupported",
  "missing_details",
  "unavailable",
]);

const EVENT_NAMES = new Set(ASSISTANT_EVENT_NAMES);
const ENTRY_IDS = new Set(ASSISTANT_ENTRY_IDS);
const BRANCH_IDS = new Set(ASSISTANT_BRANCH_IDS);
const TOPIC_IDS = new Set(ASSISTANT_TOPIC_IDS);
const HANDOFF_IDS = new Set(ASSISTANT_HANDOFF_IDS);
const FALLBACK_IDS = new Set(ASSISTANT_FALLBACK_IDS);
const ACTOR_IDS = new Set(["self", "customer_ai"]);

const REFERRAL_HOSTS = Object.freeze([
  ["own_site", ["ismileagain.co.kr", "ismileagain-gangbyeon.co.kr"]],
  ["naver", ["naver.com", "naver.me"]],
  ["google", ["google.com", "google.co.kr"]],
  ["chatgpt", ["chatgpt.com", "chat.openai.com"]],
  ["perplexity", ["perplexity.ai"]],
  ["claude", ["claude.ai"]],
]);

const MAX_QUERY_LENGTH = 8192;
const GA_RETRY_COUNT = 8;
const GA_RETRY_DELAY_MS = 150;

function allowedId(value, allowedValues) {
  return typeof value === "string" && allowedValues.has(value)
    ? value
    : undefined;
}

function matchesHostname(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function classifyAssistantSource(referrer = "") {
  if (typeof referrer !== "string" || !referrer) {
    return "unknown";
  }

  try {
    const url = new URL(referrer);

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return "unknown";
    }

    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");

    for (const [source, domains] of REFERRAL_HOSTS) {
      if (domains.some((domain) => matchesHostname(hostname, domain))) {
        return source;
      }
    }

    return "other";
  } catch {
    return "unknown";
  }
}

function readQueryId(parameters, name, allowedValues) {
  const values = parameters.getAll(name);

  // Repeated parameters are ambiguous, even if their first value is allowed.
  return values.length === 1
    ? allowedId(values[0], allowedValues)
    : undefined;
}

export function getAssistantAttribution({ search = "", referrer = "" } = {}) {
  const parameters = new URLSearchParams(
    typeof search === "string" && search.length <= MAX_QUERY_LENGTH
      ? search
      : ""
  );

  return {
    entry: readQueryId(parameters, "entry", ENTRY_IDS) || "unknown",
    branch: readQueryId(parameters, "branch", BRANCH_IDS) || "unknown",
    source: classifyAssistantSource(referrer),
  };
}

/**
 * Build a closed analytics payload. Never spread caller data into GA params:
 * question text, contact details, URLs and unknown query values must stay out.
 * `actor` is supplied only from the page's self/customer_ai selection; it is
 * never inferred from the referrer, user agent, or query string.
 */
export function buildAssistantEvent(
  eventName,
  details = {},
  { search = "", referrer = "" } = {}
) {
  if (!EVENT_NAMES.has(eventName)) {
    return null;
  }

  const attribution = getAssistantAttribution({ search, referrer });
  const parameters = {
    assistant_entry: attribution.entry,
    assistant_source: attribution.source,
    assistant_branch:
      allowedId(details?.branch, BRANCH_IDS) || attribution.branch,
    page_title: "AI 비서 문의 안내 | 아이스마일어게인",
    page_location: ASSISTANT_PAGE_LOCATION,
    page_path: ASSISTANT_PAGE_PATH,
    // Suppress GA's default document.referrer, which may contain a query.
    page_referrer: "",
    send_to: ASSISTANT_MEASUREMENT_ID,
  };

  const actor = allowedId(details?.actor, ACTOR_IDS);
  const topic = allowedId(details?.topic, TOPIC_IDS);
  const handoff = allowedId(details?.handoff, HANDOFF_IDS);
  const fallback = allowedId(details?.fallback, FALLBACK_IDS);

  if (actor) parameters.assistant_actor = actor;
  if (topic) parameters.assistant_topic = topic;
  if (handoff) parameters.assistant_handoff = handoff;
  if (fallback) parameters.assistant_fallback = fallback;

  return { eventName, parameters };
}

/**
 * Uses the existing GA initialization without touching the paid-lead tracker.
 * The optional browser argument allows tests to verify the exact emitted data.
 */
export async function trackAssistantEvent(
  eventName,
  details = {},
  browser = {}
) {
  const windowObject =
    browser.window || (typeof window !== "undefined" ? window : undefined);
  const documentObject =
    browser.document || (typeof document !== "undefined" ? document : undefined);

  if (!windowObject || !documentObject) {
    return false;
  }

  let event;

  try {
    const pathname = windowObject.location.pathname.replace(/\/+$/, "");

    if (pathname !== ASSISTANT_PAGE_PATH) {
      return false;
    }

    // Snapshot only the reduced data now, so later retries cannot pick up a
    // different page's query, title or referral information after navigation.
    event = buildAssistantEvent(eventName, details, {
      search: windowObject.location.search,
      referrer: documentObject.referrer,
    });
  } catch {
    return false;
  }

  if (!event) return false;

  for (let attempt = 0; attempt <= GA_RETRY_COUNT; attempt += 1) {
    if (typeof windowObject.gtag === "function") {
      try {
        windowObject.gtag("event", event.eventName, event.parameters);
        return true;
      } catch {
        return false;
      }
    }

    if (
      attempt === GA_RETRY_COUNT ||
      typeof windowObject.setTimeout !== "function"
    ) {
      return false;
    }

    await new Promise((resolve) => {
      windowObject.setTimeout(resolve, GA_RETRY_DELAY_MS);
    });
  }

  return false;
}
