// Read-only production release gate. Never sends customer data, writes to the
// website, uses model APIs, or attempts to bypass Vercel Deployment Protection.
import assert from "node:assert/strict";
import { assistantTopics } from "../src/lib/assistantGuide.js";

const production = "https://www.ismileagain.co.kr";
const preview = process.env.PREVIEW_BASE;
const paths = ["/assistant", "/repair-services/ipad", "/repair-services/macbook",
  "/repair-services/apple", "/repair-services/notebook-tablet"];
const agents = {
  visitor: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/127.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  naver_yeti: "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
  mobile: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
};

function tags(html, element) {
  return [...html.matchAll(new RegExp("<" + element + "\\b[^>]*>", "gi"))].map(x => x[0]);
}
function attr(tag, name) {
  const escaped = name.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
  return tag.match(new RegExp("\\b" + escaped + '\\s*=\\s*["\\\']([^"\\\']*)["\\\']', "i"))?.[1] || "";
}
function metadata(html) {
  const title = html.match(/<title\\b[^>]*>([\\s\\S]*?)<\\/title>/i)?.[1] || "";
  const h1 = html.match(/<h1\\b[^>]*>([\\s\\S]*?)<\\/h1>/i)?.[1] || "";
  return {
    title: title.replace(/<[^>]*>/g, "").trim(),
    h1: h1.replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim(),
    canonical: attr(tags(html, "link").find(tag => attr(tag, "rel") === "canonical") || "", "href"),
    description: attr(tags(html, "meta").find(tag => attr(tag, "name") === "description") || "", "content"),
    robots: attr(tags(html, "meta").find(tag => attr(tag, "name") === "robots") || "", "content"),
  };
}
async function read(base, path, agent) {
  const response = await fetch(base + path, {
    headers: { "User-Agent": agent, Accept: "text/html" },
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
  });
  const location = response.headers.get("location") || "";
  if (response.status !== 200) {
    const reason = location.includes("vercel") || [401, 403].includes(response.status)
      ? "DEPLOYMENT_PROTECTION_NEEDS_AUTHORIZED_ACCESS"
      : "PUBLIC_HTTP_NOT_200";
    throw new Error(`${reason}: ${base === preview ? "PREVIEW" : "PRODUCTION"}${path} status=${response.status}`);
  }
  const html = await response.text();
  if (/Authentication Required|Sign in to Vercel|Log in to Vercel/i.test(html.slice(0, 5000))) {
    throw new Error(`DEPLOYMENT_PROTECTION_NEEDS_AUTHORIZED_ACCESS: ${path}`);
  }
  return { html, meta: metadata(html) };
}

if (!preview || !preview.startsWith("https://") || new URL(preview).pathname !== "/") {
  throw new Error("PREVIEW_BASE must be an explicit HTTPS origin.");
}
assert.equal(assistantTopics.length, 8);
let checked = 0;
for (const path of paths) {
  // Collect metadata only. No referrer, tokens, cookies or customer questions.
  const results = await Promise.all(Object.entries(agents).flatMap(([name, userAgent]) =>
    [[production, "production"], [preview, "preview"]].map(async ([base, environment]) =>
      ({ name, environment, ...(await read(base, path, userAgent)) }))
  ));
  const pick = (env, agent) => results.find(x => x.environment === env && x.name === agent);
  const before = pick("production", "visitor").meta;
  const after = pick("preview", "visitor").meta;
  for (const field of ["title", "h1", "canonical"]) {
    assert.ok(before[field] && after[field], `${path}: missing ${field}`);
    assert.equal(after[field], before[field], `${path}: ${field} changed unexpectedly`);
  }
  assert.ok(after.description && !/noindex/i.test(after.robots), `${path}: invalid SEO metadata`);
  if (path !== "/assistant") {
    assert.notEqual(after.description, before.description, `${path}: expected edited description`);
    assert.match(after.description, /수리|점검/);
  }
  for (const item of results) {
    for (const field of ["title", "h1", "canonical", "description"]) {
      const expected = item.environment === "production" ? before[field] : after[field];
      assert.equal(item.meta[field], expected, `${item.environment} ${item.name} ${path} ${field} mismatch`);
    }
  }
  if (path === "/assistant") {
    const scripts = [...pick("preview", "visitor").html.matchAll(
      /<script\\b[^>]*type=["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi
    )];
    const objects = scripts.flatMap(x => { try { return [JSON.parse(x[1])]; } catch { return []; } });
    const faq = objects.find(o => o["@type"] === "FAQPage" && o["@id"] === production + "/assistant#faq-guide");
    assert.ok(faq, "Preview FAQPage JSON-LD must be parseable");
    assert.equal(faq.mainEntity.length, assistantTopics.length);
    for (let i = 0; i < assistantTopics.length; i++) {
      assert.equal(faq.mainEntity[i].name, assistantTopics[i].question);
      assert.equal(faq.mainEntity[i].acceptedAnswer.text, assistantTopics[i].answer);
    }
  }
  checked++;
  console.log("SEO_PREVIEW_MATCH", JSON.stringify({ path, agents: Object.keys(agents),
    preserved: ["title", "h1", "canonical"], descriptionChanged: path !== "/assistant" }));
}
console.log("SEO_PREVIEW_GATE_PASS", JSON.stringify({ pages: checked, agents: 4,
  warning: "HTTP User-Agent simulation is not Core Web Vitals or authenticated mobile visual QA" }));
