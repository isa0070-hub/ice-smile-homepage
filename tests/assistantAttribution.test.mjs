import assert from "node:assert/strict";
import test from "node:test";

import {
  ASSISTANT_EVENT_NAMES,
  ASSISTANT_MEASUREMENT_ID,
  ASSISTANT_PAGE_LOCATION,
  buildAssistantEvent,
  classifyAssistantSource,
  getAssistantAttribution,
  trackAssistantEvent,
} from "../src/lib/assistantAttribution.js";

test("referral channels use hostname boundaries, not substring matches", () => {
  const examples = [
    ["https://www.ismileagain.co.kr/contact?phone=private", "own_site"],
    ["https://ismileagain-gangbyeon.co.kr/", "own_site"],
    ["https://m.place.naver.com/place/123", "naver"],
    ["https://naver.me/short-link", "naver"],
    ["https://www.google.co.kr/search?q=private", "google"],
    ["https://www.google.com/", "google"],
    ["https://CHATGPT.COM./c/private-conversation", "chatgpt"],
    ["https://chat.openai.com/", "chatgpt"],
    ["https://www.perplexity.ai/search/private-question", "perplexity"],
    ["https://claude.ai/chat/private-conversation", "claude"],
    ["https://chatgpt.com.attacker.example/", "other"],
    ["https://notnaver.com/", "other"],
    ["https://google.com@unrelated.example/", "other"],
    ["https://ismileagain.co.kr.unrelated.example/", "other"],
    ["https://example.com/?source=chatgpt.com", "other"],
    ["https://openai.com/", "other"],
  ];

  for (const [referrer, expected] of examples) {
    assert.equal(classifyAssistantSource(referrer), expected, referrer);
  }
});

test("missing, invalid and non-web referrers remain unknown", () => {
  for (const referrer of [
    "",
    null,
    undefined,
    "/private/path",
    "not a url",
    "javascript:alert(1)",
    "data:text/plain,private",
    "ftp://naver.com/file",
  ]) {
    assert.equal(classifyAssistantSource(referrer), "unknown");
  }
});

test("only approved entry and branch query values are retained", () => {
  assert.deepEqual(
    getAssistantAttribution({
      search:
        "?entry=naver_place&branch=seolleung&actor=customer_ai" +
        "&source=chatgpt&question=private&email=private%40example.com",
      referrer: "https://m.place.naver.com/place/123?private=value",
    }),
    { entry: "naver_place", branch: "seolleung", source: "naver" }
  );

  for (const entry of ["homepage", "mobile_menu", "phone_dialog", "direct"]) {
    assert.equal(getAssistantAttribution({ search: `?entry=${entry}` }).entry, entry);
  }
});

test("unmarked or ambiguous entry values do not become direct or trusted channels", () => {
  assert.deepEqual(getAssistantAttribution(), {
    entry: "unknown",
    branch: "unknown",
    source: "unknown",
  });

  for (const search of [
    "?entry=private%40example.com&branch=01012345678",
    "?entry=header&entry=blog&branch=seolleung&branch=gangbyeon",
    "?entry=HEADER&branch=Seolleung",
    "?entry=header&padding=" + "x".repeat(8192),
  ]) {
    const attribution = getAssistantAttribution({ search });
    assert.equal(attribution.entry, "unknown");
    assert.equal(attribution.branch, "unknown");
  }
});

test("event payloads cannot carry question text, contact details or raw URLs", () => {
  const event = buildAssistantEvent(
    "assistant_topic",
    {
      actor: "self",
      branch: "gangbyeon",
      topic: "estimate",
      question: "PRIVATE_QUESTION",
      phone: "PRIVATE_PHONE",
      name: "PRIVATE_NAME",
      email: "PRIVATE_EMAIL",
      source: "PRIVATE_SOURCE",
      entry: "PRIVATE_ENTRY",
      page_location: "https://example.com/?PRIVATE_LOCATION",
      page_path: "/?PRIVATE_PATH",
      page_referrer: "https://example.com/?PRIVATE_REFERRER",
      send_to: "PRIVATE_DESTINATION",
      event_callback: "PRIVATE_CALLBACK",
    },
    {
      search: "?entry=header&branch=seolleung&question=PRIVATE_QUERY",
      referrer: "https://chatgpt.com/c/PRIVATE_CONVERSATION?email=PRIVATE_EMAIL",
    }
  );

  assert.deepEqual(event, {
    eventName: "assistant_topic",
    parameters: {
      assistant_entry: "header",
      assistant_source: "chatgpt",
      assistant_branch: "gangbyeon",
      page_title: "AI 비서 문의 안내 | 아이스마일어게인",
      page_location: ASSISTANT_PAGE_LOCATION,
      page_path: "/assistant",
      page_referrer: "",
      send_to: ASSISTANT_MEASUREMENT_ID,
      assistant_actor: "self",
      assistant_topic: "estimate",
    },
  });
  assert.equal(JSON.stringify(event).includes("PRIVATE_"), false);
});

test("AI referrers and actor query parameters never establish visitor identity", () => {
  const event = buildAssistantEvent("assistant_visit", {}, {
    search: "?actor=customer_ai&source=chatgpt",
    referrer: "https://chatgpt.com/",
  });

  assert.equal(event.parameters.assistant_source, "chatgpt");
  assert.equal("assistant_actor" in event.parameters, false);

  const selected = buildAssistantEvent("assistant_resolved", {
    actor: "customer_ai",
    topic: "hours",
  });
  assert.equal(selected.parameters.assistant_actor, "customer_ai");
  assert.equal(selected.parameters.assistant_topic, "hours");
});

test("unknown interaction values are discarded rather than normalized into labels", () => {
  const event = buildAssistantEvent("assistant_handoff", {
    actor: "other@example.com",
    branch: "고객 집 주소",
    topic: "고객이 쓴 질문",
    handoff: "mailto:private@example.com",
    fallback: "01012345678",
  });

  assert.equal(event.parameters.assistant_branch, "unknown");
  for (const field of ["actor", "topic", "handoff", "fallback"]) {
    assert.equal(`assistant_${field}` in event.parameters, false);
  }
});

test("only assistant observation events are emitted, never paid-lead events", () => {
  for (const eventName of [
    "generate_lead",
    "phone_click",
    "online_inquiry_click",
    "purchase",
    "private@example.com",
  ]) {
    assert.equal(buildAssistantEvent(eventName), null);
  }

  for (const eventName of ASSISTANT_EVENT_NAMES) {
    const event = buildAssistantEvent(eventName, {
      actor: "self",
      topic: "intake",
      handoff: "online_inquiry",
      fallback: "needs_review",
    });
    assert.equal(event.eventName, eventName);
    assert.equal("value" in event.parameters, false);
  }
});

function browserFixture() {
  const calls = [];
  const window = {
    location: {
      pathname: "/assistant",
      search: "?entry=blog&branch=seolleung&phone=PRIVATE_PHONE",
      href: "https://www.ismileagain.co.kr/assistant?phone=PRIVATE_PHONE#PRIVATE_HASH",
    },
    gtag: (...args) => calls.push(args),
    fetch() {
      throw new Error("Assistant observation must not call the paid-action API");
    },
  };
  const document = {
    referrer: "https://blog.naver.com/private?email=PRIVATE_EMAIL",
    title: "PRIVATE_TITLE",
  };
  return { window, document, calls };
}

test("browser dispatch uses the closed payload and the existing GA destination", async () => {
  const browser = browserFixture();
  assert.equal(
    await trackAssistantEvent("assistant_handoff", {
      actor: "self",
      handoff: "online_inquiry",
    }, browser),
    true
  );

  assert.equal(browser.calls.length, 1);
  const [command, eventName, parameters] = browser.calls[0];
  assert.equal(command, "event");
  assert.equal(eventName, "assistant_handoff");
  assert.equal(parameters.send_to, ASSISTANT_MEASUREMENT_ID);
  assert.equal(parameters.page_location, ASSISTANT_PAGE_LOCATION);
  assert.equal(parameters.page_path, "/assistant");
  assert.equal(parameters.page_referrer, "");
  assert.equal(JSON.stringify(browser.calls).includes("PRIVATE_"), false);
  assert.equal("dataLayer" in browser.window, false);
});

test("assistant events do not execute on other routes", async () => {
  for (const pathname of ["/contact", "/admin", "/assistant-other", "/assistant/secret"]) {
    const browser = browserFixture();
    browser.window.location.pathname = pathname;
    assert.equal(await trackAssistantEvent("assistant_visit", {}, browser), false);
    assert.equal(browser.calls.length, 0);
  }
});

test("delayed GA initialization retains only the original safe attribution", async () => {
  const browser = browserFixture();
  delete browser.window.gtag;
  browser.window.setTimeout = (callback) => {
    browser.window.location = {
      pathname: "/contact",
      search: "?entry=contact&email=NEW_PRIVATE_EMAIL",
    };
    browser.document.referrer = "https://example.com/NEW_PRIVATE_REFERRER";
    browser.window.gtag = (...args) => browser.calls.push(args);
    callback();
  };

  assert.equal(await trackAssistantEvent("assistant_visit", {}, browser), true);
  assert.equal(browser.calls[0][2].assistant_entry, "blog");
  assert.equal(browser.calls[0][2].assistant_source, "naver");
  assert.equal(browser.calls[0][2].page_path, "/assistant");
  assert.equal(JSON.stringify(browser.calls).includes("PRIVATE_"), false);
});

test("blocked analytics stops retrying and never creates a replacement tracker", async () => {
  const browser = browserFixture();
  delete browser.window.gtag;
  let retries = 0;
  browser.window.setTimeout = (callback) => {
    retries += 1;
    callback();
  };

  assert.equal(await trackAssistantEvent("assistant_visit", {}, browser), false);
  assert.equal(retries, 8);
  assert.equal(browser.calls.length, 0);
  assert.equal("gtag" in browser.window, false);
  assert.equal("dataLayer" in browser.window, false);
});

test("analytics errors and invalid event names cannot interrupt the page", async () => {
  const browser = browserFixture();
  browser.window.gtag = () => {
    throw new Error("blocked");
  };

  assert.equal(await trackAssistantEvent("assistant_visit", {}, browser), false);
  assert.equal(await trackAssistantEvent("generate_lead", {}, browser), false);
  assert.equal(await trackAssistantEvent("assistant_visit"), false);
});
