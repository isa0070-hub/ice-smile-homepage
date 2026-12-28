import { models, readModel } from "./assistantModels.js";
import { getAssistantProductTriage } from "./assistantProductTriage.js";
import { branchSeo, branchSlugs, getBranchSeoByName } from "./branchSeo.js";
import { getPublicRepairCasePath, isPublicRepairCaseSlug } from "./publicRepairCases.js";

// Topic labels describe what was reported. They do not infer a diagnosis,
// performed repair, current part, turnaround time or price from a past case.
const topics = [
  ["liquid", "침수·액체 유입", /침수|물에\s*빠|물\s*유입|쏟|액체\s*유입|liquid\s*damage/i],
  ["battery", "배터리", /배터리|밧데리|스웰링|battery/i],
  ["camera", "카메라", /카메라|렌즈|camera/i],
  ["backGlass", "후면 파손", /(?:후면|뒷면|뒷판|후판|뒷)\s*(?:유리|글라스|파손|깨|금)|뒷판|back\s*glass/i],
  ["hinge", "힌지", /힌지|경첩|hinge/i],
  ["keyboard", "키보드", /키보드|keyboard/i],
  ["screen", "화면·터치", /액정|화면|디스플레이|패널|전면\s*유리|유리\s*파손|세로줄|가로줄|터치(?:가|는)?\s*(?:불량|안|되지|먹통)|display|screen/i],
  ["charging", "충전", /충전|차징|charging/i],
  ["power", "전원·부팅", /전원|부팅|안\s*켜|켜지지|boot|power/i],
];
const labels = new Map(topics.map(([key, label]) => [key, label]));

export function getAssistantCaseIssues(text) {
  if (typeof text !== "string") return [];
  const report = text.normalize("NFKC")
    .replace(/(?:침수|배터리|카메라|후면\s*유리|힌지|키보드|액정|화면|충전|전원)(?:은|는|이|가|도)?\s*(?:문제\s*없|정상|말고|아니고|아니라|아닙|아니에|괜찮|이상\s*없)/gu, "")
    .replace(/침수\s*(?:이력|흔적)?(?:은|는|이|가)?\s*(?:없|안\s*됐)/gu, "");
  // A broken rear cover or lens glass is not a front screen inquiry.
  const display = report.replace(/(?:후면|뒷면|뒷판|후판|뒷|카메라|렌즈)\s*유리/gu, "");
  return topics.filter(([key, , rule]) => rule.test(key === "screen" ? display : report))
    .map(([key]) => key);
}

export function getAssistantCaseIssue(text) {
  return getAssistantCaseIssues(text)[0] || "";
}

// Normalize spelling only, retaining generation, size, suffix, + and hyphens.
export function normalizeAssistantCaseModel(model) {
  if (typeof model !== "string") return "";
  return model.normalize("NFKC").toLowerCase().replace(/\s+/gu, "")
    .replace(/^아이폰/u, "iphone").replace(/^아이패드/u, "ipad")
    .replace(/^맥북/u, "macbook").replace(/^아이맥/u, "imac")
    .replace(/^애플워치/u, "applewatch").replace(/^서피스/u, "surface")
    .replace(/^surface랩탑/u, "surfacelaptop").replace(/^surface고/u, "surfacego")
    .replace(/^surface북/u, "surfacebook").replace(/^(?:레노버|lenovo)/u, "")
    .replace(/^(?:씽크패드|싱크패드)/u, "thinkpad").replace(/카본/gu, "carbon")
    .replace(/프로/gu, "pro").replace(/맥스/gu, "max").replace(/미니/gu, "mini")
    .replace(/에어/gu, "air").replace(/플러스/gu, "plus")
    .replace(/^surfacepro7plus$/u, "surfacepro7+");
}

function safeSlug(slug) {
  return isPublicRepairCaseSlug(slug) && /^[a-zA-Z0-9가-힣._+-]+$/u.test(slug) &&
    !/(?:0\d{1,2}[-.]\d{3,4}[-.]\d{4}|\d{10,})/u.test(slug);
}

// Only materialize model tokens, fixed vocabulary and an already public slug.
// Neither public prose nor any inquiry text is sent back in the search index.
export function buildAssistantCaseIndex(records) {
  const cases = [];
  const specific = value => value && !["genericLaptop", "genericTablet"].includes(value);
  const seen = new Set();
  for (const row of records) {
    if (!safeSlug(row?.slug) || seen.has(row.slug)) continue;
    const branch = getBranchSeoByName(row.branch)?.slug;
    // A single article topic is stronger evidence than incidental words
    // in the intake narrative (for example, using a broken phone as a camera).
    const titleIssues = getAssistantCaseIssues(row.title);
    const issue = titleIssues.length === 1 ? titleIssues[0] : getAssistantCaseIssue(row.symptom);
    if (!branch || !issue || typeof row.model !== "string" || !row.model.trim()) continue;
    const deviceFamily = getAssistantProductTriage(row.device)?.id;
    const modelFamily = getAssistantProductTriage(row.model)?.id;
    if (specific(deviceFamily) && specific(modelFamily) && deviceFamily !== modelFamily) continue;
    const identity = [row.device, row.model].filter(Boolean).join(" ").normalize("NFKC");
    const product = getAssistantProductTriage(identity);
    if (!product?.supported) continue;
    const family = product.id;
    const parsed = readModel(identity, family);
    if (!parsed || parsed.length > 64 || /\d{10,}/u.test(parsed)) continue;
    const model = normalizeAssistantCaseModel(parsed);
    if (!model || (family === "lg" && !model.includes("-"))) continue;
    cases.push({ slug: row.slug, branch, family, model, issue });
    seen.add(row.slug);
  }
  return cases;
}

// Runs only on the visitor's device. A branch preference is a strict filter,
// never derived from a matching article or inferred from a customer's location.
export function findAssistantCases(context, rows) {
  if (!context?.model || !context.family || context.conflict ||
      !Array.isArray(context.turns) || !Array.isArray(rows)) return [];
  const text = context.turns.join(" ");
  const issue = getAssistantCaseIssue(text);
  const model = normalizeAssistantCaseModel(context.model);
  if (!issue || !model || !Object.hasOwn(models, context.family)) return [];
  const mentions = text.matchAll(models[context.family]);
  if ([...mentions].some(m => normalizeAssistantCaseModel(m[0]) !== model)) return [];
  const found = [];
  for (const row of rows) {
    if (row?.family !== context.family || row.model !== model || row.issue !== issue ||
        !branchSlugs.includes(row.branch) || (context.branch && context.branch !== row.branch) ||
        !safeSlug(row.slug)) continue;
    const href = getPublicRepairCasePath(row.slug);
    if (found.some(item => item.href === href)) continue;
    const label = [branchSeo[row.branch].shortName, context.model, labels.get(issue)].join(" · ");
    found.push({ label, href });
    if (found.length === 2) break;
  }
  if (found.length === 2 && found[0].label === found[1].label) {
    found.forEach((item, index) => { item.label += " 사례 " + (index + 1); });
  }
  return found;
}
