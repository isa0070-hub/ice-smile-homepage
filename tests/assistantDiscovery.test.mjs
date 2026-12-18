import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  ASSISTANT_DESK_URL,
  ASSISTANT_GUIDE_URL,
  ASSISTANT_SITE_URL,
  appendAssistantReferenceMemo,
  assistantReferenceFromQuery,
  getAssistantDiscovery,
  getAssistantDiscoveryPage,
  normalizeAssistantReferenceRequest,
  resolveAssistantReference,
} from "../src/lib/assistantDiscovery.js";
import {
  ASSISTANT_MEASUREMENT_ID,
  ASSISTANT_PAGE_LOCATION,
  buildAssistantEvent,
  getAssistantAttribution,
} from "../src/lib/assistantAttribution.js";
import { ASSISTANT_EMAIL } from "../src/lib/assistantContact.js";
import { ORGANIZATION_ID } from "../src/lib/branchSeo.js";
import { prepareInquiryReply, replyMemoLimit } from "../src/lib/inquiryReply.js";
import { getRepairService, getRepairServiceSlugs } from "../src/lib/repairServices.js";

const CASE_SLUG = "아이폰-화면-수리-사례";
const CASE_REFERENCE = Object.freeze({ kind: "repair_case", slug: CASE_SLUG });
const REPLY_EMAIL = "Agent.Case+repair@example.com";
const SUBMISSION_TOKEN = "00000000-0000-4000-8000-000000000001";
const MAX_REPLY_EMAIL =
  "L".repeat(64) + "@" + "a".repeat(63) + "." + "b".repeat(63) + "." + "c".repeat(61);
const LONG_CASE_REFERENCE = Object.freeze({
  kind: "repair_case",
  slug: "가".repeat(160),
});

test("reference requests retain only public identifiers and whitelist services", () => {
  assert.deepEqual(normalizeAssistantReferenceRequest({
    ...CASE_REFERENCE,
    url: "https://unrelated.example/private",
    email: "PRIVATE_EMAIL",
    label: "PRIVATE_LABEL",
  }), CASE_REFERENCE);

  for (const slug of getRepairServiceSlugs()) {
    assert.deepEqual(
      normalizeAssistantReferenceRequest({ kind: "repair_service", slug }),
      { kind: "repair_service", slug },
    );
  }
  for (const slug of ["unknown-service", "IPHONE", "__proto__", "constructor"]) {
    assert.equal(
      normalizeAssistantReferenceRequest({ kind: "repair_service", slug }),
      null,
    );
  }
  for (const input of [null, undefined, [], "repair_case", { kind: "other", slug: CASE_SLUG }]) {
    assert.equal(normalizeAssistantReferenceRequest(input), null);
  }
});

test("case references reject raw URLs, path components and invalid slugs", () => {
  const invalid = [
    "",
    ".",
    "..",
    " leading-space",
    "trailing-space ",
    "x".repeat(161),
    "/repair-cases/example",
    "https://unrelated.example/case",
    "first/second",
    "first\\second",
    "encoded%20case",
    "case?email=private",
    "case#fragment",
    "case\n",
    "case\u0000name",
    ["one", "two"],
    123,
  ];
  for (const slug of invalid) {
    assert.equal(
      normalizeAssistantReferenceRequest({ kind: "repair_case", slug }),
      null,
      JSON.stringify(slug),
    );
    assert.equal(getAssistantDiscovery({ kind: "repair_case", slug }), null);
  }
  assert.deepEqual(
    normalizeAssistantReferenceRequest(LONG_CASE_REFERENCE),
    LONG_CASE_REFERENCE,
  );
});

test("query references reject duplicate or competing values and ignore free query fields", () => {
  assert.deepEqual(
    assistantReferenceFromQuery({
      case: CASE_SLUG,
      url: "https://unrelated.example/",
      email: "PRIVATE_EMAIL",
    }),
    CASE_REFERENCE,
  );
  assert.deepEqual(
    assistantReferenceFromQuery({ service: "iphone" }),
    { kind: "repair_service", slug: "iphone" },
  );
  for (const query of [
    null,
    [],
    {},
    { case: [CASE_SLUG, CASE_SLUG] },
    { service: ["iphone", "ipad"] },
    { case: CASE_SLUG, service: "iphone" },
    { case: CASE_SLUG, service: undefined },
    { case: "https://unrelated.example/case" },
    { service: "unknown-service" },
    Object.create({ case: CASE_SLUG }),
  ]) {
    assert.equal(assistantReferenceFromQuery(query), null);
  }
});

test("case discovery links encode the public slug and retain only recognized branches", () => {
  for (const branchSlug of ["gangbyeon", "seolleung", "sindorim"]) {
    const link = getAssistantDiscovery({
      ...CASE_REFERENCE,
      branchSlug,
      url: "https://unrelated.example/",
      question: "PRIVATE_QUESTION",
    });
    const desk = new URL(link.href, ASSISTANT_SITE_URL);

    assert.equal(link.path, "/repair-cases/" + encodeURIComponent(CASE_SLUG));
    assert.equal(link.canonical, ASSISTANT_SITE_URL + link.path);
    assert.equal(link.url, ASSISTANT_SITE_URL + link.href);
    assert.equal(desk.origin, ASSISTANT_SITE_URL);
    assert.equal(desk.pathname, "/assistant");
    assert.equal(desk.hash, "#agent-inquiry");
    assert.deepEqual([...desk.searchParams.entries()], [
      ["entry", "repair_case"],
      ["case", CASE_SLUG],
      ["branch", branchSlug],
    ]);
    assert.equal(JSON.stringify(link).includes("PRIVATE_"), false);
    assert.equal(JSON.stringify(link).includes("unrelated.example"), false);
  }

  for (const branchSlug of [undefined, "", "SEOLLEUNG", "unknown", ["seolleung"]]) {
    const link = getAssistantDiscovery({ ...CASE_REFERENCE, branchSlug });
    assert.equal(new URL(link.url).searchParams.has("branch"), false);
  }
});

test("service discovery links point to a real allowed service path", () => {
  for (const slug of getRepairServiceSlugs()) {
    const link = getAssistantDiscovery({
      kind: "repair_service",
      slug,
      branchSlug: "seolleung",
    });
    const desk = new URL(link.url);
    assert.equal(link.path, "/repair-services/" + slug);
    assert.equal(link.canonical, ASSISTANT_SITE_URL + link.path);
    assert.equal(desk.searchParams.get("entry"), "repair_service");
    assert.equal(desk.searchParams.get("service"), slug);
    assert.equal(desk.searchParams.has("case"), false);
  }
});

test("WebPage related links and publisher ContactPoint describe the same AI Desk", () => {
  for (const reference of [CASE_REFERENCE, { kind: "repair_service", slug: "iphone" }]) {
    const input = { ...reference, branchSlug: "gangbyeon" };
    const link = getAssistantDiscovery(input);
    const page = getAssistantDiscoveryPage(input);

    assert.equal(page["@type"], "WebPage");
    assert.equal(page["@id"], link.canonical);
    assert.equal(page.url, link.canonical);
    assert.equal(
      page.mainEntity["@id"],
      link.canonical + (reference.kind === "repair_case" ? "#article" : "#service"),
    );
    assert.deepEqual(page.relatedLink, [link.url, ASSISTANT_GUIDE_URL]);
    assert.equal(page.publisher["@type"], "Organization");
    assert.equal(page.publisher["@id"], ORGANIZATION_ID);
    const contact = page.publisher.contactPoint;
    assert.equal(contact["@type"], "ContactPoint");
    assert.equal(contact["@id"], ASSISTANT_DESK_URL + "#contact");
    assert.equal(contact.url, ASSISTANT_DESK_URL + "#agent-inquiry");
    assert.equal(contact.email, ASSISTANT_EMAIL);
    assert.match(contact.description, /deterministic public repair guidance/i);
  }
  assert.equal(getAssistantDiscoveryPage({ kind: "repair_service", slug: "unknown" }), null);
});

test("case resolution requires a matching public case and uses its title and branch", async () => {
  const calls = [];
  const result = await resolveAssistantReference({
    ...CASE_REFERENCE,
    url: "https://unrelated.example/",
    label: "UNTRUSTED_TITLE",
    branchSlug: "sindorim",
  }, async (slug) => {
    calls.push(slug);
    return { slug, title: "  공개된\n  수리 사례  ", branch: "선릉점" };
  });

  assert.deepEqual(calls, [CASE_SLUG]);
  assert.equal(result.kind, "repair_case");
  assert.equal(result.slug, CASE_SLUG);
  assert.equal(result.href, "/repair-cases/" + encodeURIComponent(CASE_SLUG));
  assert.equal(result.url, ASSISTANT_SITE_URL + result.href);
  assert.equal(result.label, "공개된 수리 사례");
  assert.equal(result.branchSlug, "seolleung");
  assert.equal(JSON.stringify(result).includes("UNTRUSTED_"), false);
});

test("missing or mismatched public records cannot become verified case references", async () => {
  for (const item of [
    null,
    undefined,
    {},
    { slug: "different-public-case", title: "다른 사례" },
    { slug: "/invalid-case", title: "잘못된 사례" },
  ]) {
    let reads = 0;
    const result = await resolveAssistantReference(CASE_REFERENCE, async () => {
      reads += 1;
      return item;
    });
    assert.equal(result, null);
    assert.equal(reads, 1);
  }

  let invalidReads = 0;
  assert.equal(await resolveAssistantReference({
    kind: "repair_case",
    slug: "https://unrelated.example/",
  }, async () => {
    invalidReads += 1;
    return null;
  }), null);
  assert.equal(invalidReads, 0);
});

test("service resolution uses the service whitelist without querying public cases", async () => {
  let reads = 0;
  const readPublicCase = async () => {
    reads += 1;
    throw new Error("Services must not query public case data");
  };
  for (const slug of getRepairServiceSlugs()) {
    const result = await resolveAssistantReference({ kind: "repair_service", slug }, readPublicCase);
    assert.equal(result.label, getRepairService(slug).name);
    assert.equal(result.url, ASSISTANT_SITE_URL + "/repair-services/" + slug);
    assert.equal(result.branchSlug, "");
  }
  assert.equal(
    await resolveAssistantReference({ kind: "repair_service", slug: "constructor" }, readPublicCase),
    null,
  );
  assert.equal(reads, 0);
});

test("public-reader failures remain failures rather than a claimed valid reference", async () => {
  const failure = new Error("Public reader is unavailable in this local fixture");
  await assert.rejects(
    resolveAssistantReference(CASE_REFERENCE, async () => { throw failure; }),
    (error) => error === failure,
  );
});

test("a 160-character Korean slug and 254-character email fit without silent memo truncation", () => {
  assert.equal(MAX_REPLY_EMAIL.length, 254);
  const preparedEmpty = prepareInquiryReply({
    email: MAX_REPLY_EMAIL,
    confirmed: true,
    memo: "",
  });
  const emptyCombined = appendAssistantReferenceMemo(preparedEmpty.memo, LONG_CASE_REFERENCE);
  assert.equal(typeof emptyCombined, "string");
  assert.ok(emptyCombined.length < 1000);
  const remaining = 1000 - emptyCombined.length;
  const customerMemo = "메".repeat(remaining);
  const prepared = prepareInquiryReply({
    email: MAX_REPLY_EMAIL,
    confirmed: true,
    memo: customerMemo,
  });
  const combined = appendAssistantReferenceMemo(prepared.memo, LONG_CASE_REFERENCE);

  assert.equal(combined.length, 1000);
  assert.ok(combined.startsWith(prepared.memo + "\n\n"));
  assert.ok(combined.includes(MAX_REPLY_EMAIL));
  assert.ok(combined.includes(customerMemo));
  assert.ok(combined.includes(ASSISTANT_SITE_URL + "/repair-cases/" + LONG_CASE_REFERENCE.slug));
  assert.equal(combined.includes(encodeURIComponent(LONG_CASE_REFERENCE.slug)), false);
  assert.match(combined, /not proof of referral/);
  assert.equal(appendAssistantReferenceMemo(prepared.memo + "끝", LONG_CASE_REFERENCE), null);
});

test("reference memo URLs are rebuilt from identifiers, never supplied URLs or labels", () => {
  const memo = appendAssistantReferenceMemo("기존 메모", {
    ...CASE_REFERENCE,
    url: "https://unrelated.example/PRIVATE",
    href: "/PRIVATE_PATH",
    label: "PRIVATE_LABEL",
  });
  assert.ok(memo.startsWith("기존 메모\n\n"));
  assert.ok(memo.includes(ASSISTANT_SITE_URL + "/repair-cases/" + CASE_SLUG));
  assert.equal(memo.includes("PRIVATE"), false);
  for (const reference of [null, { kind: "repair_service", slug: "unknown" }]) {
    assert.equal(appendAssistantReferenceMemo("기존 메모", reference), null);
  }
  assert.equal(appendAssistantReferenceMemo(null, CASE_REFERENCE), null);
});

test("discovery attribution records only the approved entry, not case data or private queries", () => {
  for (const entry of ["repair_case", "repair_service"]) {
    const query = new URLSearchParams({
      entry,
      branch: "seolleung",
      case: "PRIVATE_CASE",
      service: "PRIVATE_SERVICE",
      email: "PRIVATE_EMAIL@example.com",
      question: "PRIVATE_QUESTION",
      url: "https://unrelated.example/PRIVATE_URL",
      actor: "customer_ai",
    }).toString();
    const event = buildAssistantEvent("assistant_handoff", {
      handoff: "online_inquiry",
      case: "PRIVATE_CASE",
      reference: { kind: "repair_case", slug: "PRIVATE_CASE" },
      email: "PRIVATE_EMAIL@example.com",
    }, {
      search: "?" + query,
      referrer: ASSISTANT_SITE_URL + "/repair-cases/PRIVATE_REFERRER?email=PRIVATE_EMAIL",
    });

    assert.equal(event.parameters.assistant_entry, entry);
    assert.equal(event.parameters.assistant_branch, "seolleung");
    assert.equal(event.parameters.assistant_source, "own_site");
    assert.equal(event.parameters.assistant_handoff, "online_inquiry");
    assert.equal(event.parameters.page_location, ASSISTANT_PAGE_LOCATION);
    assert.equal(event.parameters.page_path, "/assistant");
    assert.equal(event.parameters.page_referrer, "");
    assert.equal(event.parameters.send_to, ASSISTANT_MEASUREMENT_ID);
    assert.equal(Object.hasOwn(event.parameters, "assistant_actor"), false);
    assert.equal(JSON.stringify(event).includes("PRIVATE_"), false);
  }
});

test("repeated or free-text discovery entry values cannot become attribution labels", () => {
  for (const search of [
    "?entry=repair_case&entry=repair_case",
    "?entry=repair_case&entry=repair_service",
    "?entry=repair_case%3APRIVATE_CASE",
    "?entry=PRIVATE_EMAIL%40example.com",
  ]) {
    const result = getAssistantAttribution({ search });
    assert.equal(result.entry, "unknown");
    assert.equal(JSON.stringify(result).includes("PRIVATE_"), false);
  }
});

function moduleUrl(source) {
  return "data:text/javascript;base64," + Buffer.from(source).toString("base64");
}

function replaceLocalImports(source, replacements) {
  for (const [specifier, url] of replacements) {
    const original = JSON.stringify(specifier);
    assert.ok(source.includes(original), "Expected local import boundary: " + specifier);
    source = source.replace(original, JSON.stringify(url));
  }
  assert.equal(source.includes("@/"), false, "An unstubbed application import was added");
  return source;
}

function sourceFile(relative) {
  return readFileSync(new URL(relative, import.meta.url), "utf8");
}

function fileUrl(relative) {
  return new URL(relative, import.meta.url).href;
}

let fixtureSequence = 0;

async function loadPostFixture({
  publicItem = { slug: CASE_SLUG, title: "공개 수리 사례", branch: "선릉점" },
  failPublicRead = false,
  failSubmissionLookup = false,
} = {}) {
  // All service boundaries are in-memory modules. The real route, request
  // parser, validator, resolver, memo builder and insert builder still run.
  const databaseUrl = moduleUrl([
    "export const writes = [];",
    "export const rateChecks = [];",
    "export const submissionLookups = [];",
    "export const savedTokens = new Set();",
    "export const supabaseAdmin = {",
    "  rpc(name, parameters) {",
    "    rateChecks.push({ name, parameters });",
    "    return { async maybeSingle() {",
    "      return { data: { allowed: true, retry_after: 0 }, error: null };",
    "    } };",
    "  },",
    "  from(table) {",
    "    return {",
    "      select(columns) {",
    "        return { eq(column, value) {",
    "          submissionLookups.push({ table, columns, column, value });",
    "          return { async maybeSingle() {",
    failSubmissionLookup
      ? "            return { data: null, error: { message: 'Local token lookup failure' } };"
      : "            return { data: savedTokens.has(value) ? { id: 'local-inquiry' } : null, error: null };",
    "          } };",
    "        } };",
    "      },",
    "      insert(rows) {",
    "        const write = { table, rows: structuredClone(rows) };",
    "        writes.push(write);",
    "        return { select(columns) {",
    "          write.columns = columns;",
    "          return { async maybeSingle() {",
    "            for (const row of rows) savedTokens.add(row.submission_token);",
    "            return { data: { id: 'local-inquiry' }, error: null };",
    "          } };",
    "        } };",
    "      },",
    "    };",
    "  },",
    "};",
    "// Isolated fixture: " + fixtureSequence++,
  ].join("\n"));

  const isolation = [
    "const process = { env: { INQUIRY_RATE_LIMIT_SECRET: 'local-test-only-rate-key-with-at-least-32-bytes' } };",
    "const globalThis = { __ismileInquiryRateLimitStore: new Map() };",
    "const fetch = () => { throw new Error('Network is forbidden in assistant discovery tests'); };",
  ].join("\n");
  const onlineSource = replaceLocalImports(sourceFile("../src/lib/onlineInquiries.js"), new Map([
    ["server-only", moduleUrl("export {};")],
    ["@/lib/supabaseAdmin", databaseUrl],
    ["@/lib/inquiryReply", fileUrl("../src/lib/inquiryReply.js")],
    ["@/lib/assistantDiscovery", fileUrl("../src/lib/assistantDiscovery.js")],
    ["@/lib/telegramInquiryMessage", fileUrl("../src/lib/telegramInquiryMessage.js")],
    ["@/lib/assistantProductTriage", fileUrl("../src/lib/assistantProductTriage.js")],
  ]));
  const onlineUrl = moduleUrl(isolation + "\n" + onlineSource);
  const alertUrl = moduleUrl([
    "export * from " + JSON.stringify(onlineUrl) + ";",
    "export const notifications = [];",
    "export async function sendTelegramInquiryAlert(inquiry, inquiryId) {",
    "  notifications.push({ inquiry: structuredClone(inquiry), inquiryId });",
    "}",
  ].join("\n"));
  const caseUrl = moduleUrl([
    "export const lookups = [];",
    "export const state = { item: " + JSON.stringify(publicItem) +
      ", fail: " + JSON.stringify(failPublicRead) + " };",
    "export async function getPublicRepairCaseBySlug(slug) {",
    "  lookups.push(slug);",
    "  if (state.fail) throw new Error('Public case reader unavailable');",
    "  return state.item;",
    "}",
  ].join("\n") + "\n// Fixture " + fixtureSequence);
  const adminUrl = moduleUrl([
    "export const adminErrorResponse = () => { throw new Error('Unexpected admin operation'); };",
    "export const adminSuccessResponse = adminErrorResponse;",
    "export const requireAdminRequest = adminErrorResponse;",
  ].join("\n"));
  const sessionUrl = moduleUrl(
    "export const isSameOriginRequest = (request) => request.headers.get('origin') === new URL(request.url).origin;",
  );
  const dedicatedUrl = moduleUrl("export const sendDedicatedIntakeNotice = () => { throw Error('No dedicated bot in ordinary inquiry fixture'); };");
  const routeSource = replaceLocalImports(sourceFile("../src/app/api/online-inquiries/route.js"), new Map([
    ["@/lib/adminApi", adminUrl],
    ["@/lib/adminSession", sessionUrl],
    ["@/lib/onlineInquiries", alertUrl],
    ["@/lib/supabaseAdmin", databaseUrl],
    ["@/lib/assistantDiscovery", fileUrl("../src/lib/assistantDiscovery.js")],
    ["@/lib/publicRepairCaseData", caseUrl],
    ["@/lib/assistantDedicatedIntake", dedicatedUrl],
  ]));

  const route = await import(moduleUrl(isolation + "\n" + routeSource));
  return {
    POST: route.POST,
    database: await import(databaseUrl),
    alerts: await import(alertUrl),
    reader: await import(caseUrl),
  };
}

function submissionFixture(overrides = {}) {
  return {
    customer_name: "로컬 테스트 고객",
    phone: "010-0000-0000",
    preferred_branch: "선릉점",
    device: "휴대전화",
    model: "테스트 모델",
    symptom: "화면이 켜지지 않습니다.",
    memo: "추가 문의 내용을 보존해 주세요.",
    privacy_consent: true,
    telegram_consent: true,
    reply_to_email: REPLY_EMAIL,
    reply_to_confirmed: true,
    website: "",
    reference: { ...CASE_REFERENCE },
    ...overrides,
  };
}

function localRequest(body) {
  // Constructing a Request does not send it. POST is invoked in this process.
  return new Request(ASSISTANT_SITE_URL + "/api/online-inquiries", {
    method: "POST",
    headers: {
      origin: ASSISTANT_SITE_URL,
      "content-type": "application/json",
      "idempotency-key": SUBMISSION_TOKEN,
    },
    body: JSON.stringify(body),
  });
}

test("the actual POST route saves the resolved reference memo and forwards that same memo", async () => {
  const fixture = await loadPostFixture();
  const body = submissionFixture({
    reference: { ...CASE_REFERENCE, url: "https://unrelated.example/PRIVATE", label: "PRIVATE_LABEL" },
  });
  const response = await fixture.POST(localRequest(body));

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true, inserted: true, telegramNotification: "sent", telegramDestination: "legacy_inquiry_chat" });
  assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
  assert.deepEqual(fixture.reader.lookups, [CASE_SLUG]);
  assert.equal(fixture.database.writes.length, 1);
  const write = fixture.database.writes[0];
  assert.equal(write.table, "online_inquiries");
  assert.equal(write.rows.length, 1);
  const row = write.rows[0];
  const prepared = prepareInquiryReply({ email: REPLY_EMAIL, confirmed: true, memo: body.memo });
  const expectedMemo = appendAssistantReferenceMemo(prepared.memo, CASE_REFERENCE);
  assert.equal(row.memo, expectedMemo);
  assert.equal(row.memo.includes("PRIVATE"), false);
  for (const field of ["reference", "replyEmail", "reply_to_email", "reply_to_confirmed"]) {
    assert.equal(Object.hasOwn(row, field), false);
  }
  assert.equal(fixture.alerts.notifications.length, 1);
  assert.equal(fixture.alerts.notifications[0].inquiry.memo, expectedMemo);
  assert.equal(fixture.alerts.notifications[0].inquiry.reply_to_email, REPLY_EMAIL);
});

test("missing or mismatched public references return a code without inserting an inquiry", async () => {
  for (const publicItem of [null, { slug: "a-different-case", title: "다른 사례" }]) {
    const fixture = await loadPostFixture({ publicItem });
    const response = await fixture.POST(localRequest(submissionFixture()));

    assert.equal(response.status, 400);
    const result = await response.json();
    assert.equal(result.ok, false);
    assert.equal(result.code, "reference_unavailable");
    assert.equal(fixture.database.writes.length, 0);
    assert.equal(fixture.alerts.notifications.length, 0);
    assert.deepEqual(fixture.reader.lookups, [CASE_SLUG]);
  }
});

test("a failed public case lookup produces a retryable error without an inquiry insert", async () => {
  const fixture = await loadPostFixture({ failPublicRead: true });
  const response = await fixture.POST(localRequest(submissionFixture()));

  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "reference_unavailable");
  assert.equal(fixture.database.writes.length, 0);
  assert.equal(fixture.alerts.notifications.length, 0);
});

test("a saved-token retry still succeeds after its public case disappears or becomes unavailable", async () => {
  for (const nextState of [{ item: null, fail: false }, { item: null, fail: true }]) {
    const fixture = await loadPostFixture();
    const body = submissionFixture();
    const firstResponse = await fixture.POST(localRequest(body));
    assert.equal(firstResponse.status, 201);
    assert.equal(fixture.database.savedTokens.has(SUBMISSION_TOKEN), true);

    // Simulate a lost success response, followed by a deleted or unavailable
    // reference. Retrying the same saved token must not depend on that page.
    Object.assign(fixture.reader.state, nextState);
    const retry = await fixture.POST(localRequest(body));
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), {
      ok: true,
      inserted: false,
      duplicate: true,
    });
    assert.deepEqual(fixture.reader.lookups, [CASE_SLUG]);
    assert.equal(fixture.database.writes.length, 1);
    assert.equal(fixture.alerts.notifications.length, 1);
    assert.deepEqual(fixture.database.submissionLookups, [
      { table: "online_inquiries", columns: "id", column: "submission_token", value: SUBMISSION_TOKEN },
      { table: "online_inquiries", columns: "id", column: "submission_token", value: SUBMISSION_TOKEN },
    ]);
  }
});

test("a failed saved-token lookup stops before resolving, inserting or notifying", async () => {
  const fixture = await loadPostFixture({ failSubmissionLookup: true });
  const response = await fixture.POST(localRequest(submissionFixture()));

  assert.equal(response.status, 500);
  assert.equal((await response.json()).ok, false);
  assert.equal(fixture.database.submissionLookups.length, 1);
  assert.deepEqual(fixture.reader.lookups, []);
  assert.equal(fixture.database.writes.length, 0);
  assert.equal(fixture.alerts.notifications.length, 0);
});

test("the POST route rejects reference memo overflow rather than cutting saved information", async () => {
  const fixture = await loadPostFixture();
  const body = submissionFixture({
    memo: "메".repeat(replyMemoLimit(REPLY_EMAIL)),
  });
  const response = await fixture.POST(localRequest(body));

  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "reference_unavailable");
  assert.equal(fixture.database.writes.length, 0);
  assert.equal(fixture.alerts.notifications.length, 0);
});

test("an allowed service reference saves without using the public case reader", async () => {
  const fixture = await loadPostFixture({ failPublicRead: true });
  const response = await fixture.POST(localRequest(submissionFixture({
    reference: { kind: "repair_service", slug: "iphone" },
  })));

  assert.equal(response.status, 201);
  assert.equal(fixture.database.writes.length, 1);
  assert.deepEqual(fixture.reader.lookups, []);
  assert.ok(fixture.database.writes[0].rows[0].memo.includes(
    ASSISTANT_SITE_URL + "/repair-services/iphone",
  ));
});

test("legacy POST requests without a reference remain independent of public case lookup", async () => {
  const fixture = await loadPostFixture({ failPublicRead: true });
  const body = submissionFixture({
    reference: undefined,
    reply_to_email: undefined,
    reply_to_confirmed: undefined,
  });
  const response = await fixture.POST(localRequest(body));

  assert.equal(response.status, 201);
  assert.equal(fixture.database.writes.length, 1);
  assert.equal(fixture.database.writes[0].rows[0].memo, body.memo);
  assert.deepEqual(fixture.reader.lookups, []);
});
