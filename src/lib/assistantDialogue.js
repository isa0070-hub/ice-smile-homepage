// Local to the mounted public guide. Never persist, log, or send this context.
// Only the separately reviewed and consented form is eligible for submission.
import { getAssistantAnswer, normalizeAssistantBranchSlug } from "./assistantGuide.js";
import { getAssistantProductTriage, isExcludedGalaxyProduct } from "./assistantProductTriage.js";
import { branchSeo, branchSlugs } from "./branchSeo.js";
import { repairServices } from "./repairServices.js";

const devices = {
  iphone: "iPhone", ipad: "iPad", macbook: "MacBook", imac: "iMac",
  watch: "Apple Watch", surface: "Surface", genericTablet: "Tablet",
};
const models = {
  iphone: /(?:아이폰|iphone)\s*(?:1[0-9]|[4-9]s?|xr|xs|x|se(?:\s*[1-3]\s*세대)?)(?!\d)(?:\s*(?:프로\s*맥스|pro\s*max|프로|pro|미니|mini|플러스|plus|맥스|max|에어|air|[es](?![a-z])))?/giu,
  ipad: /(?:아이패드|ipad)\s*(?:(?:에어|프로|미니|air|pro|mini)\s*)?(?:(?:\d{1,2}(?:\.[079])?)\s*(?:인치\s*)?)?(?:\d{1,2}\s*세대|[am]\d{1,4}|\d{1,2}(?:\.[079])?(?:\s*인치)?)(?!\d)/giu,
  surface: /(?:서피스|surface)\s*(?:프로|랩탑|고|북|pro|laptop|go|book)\s*(?:\d{1,2}\+?|x)(?!\d)/giu,
  macbook: /(?:맥북|macbook)\s*(?:(?:에어|프로|air|pro)\s*)?(?:m[1-9](?:\s*(?:pro|max|프로|맥스))?|a\d{4}|20\d\d|1[1-6]\s*인치)(?!\d)/giu,
  lenovo: /(?:(?:레노버|lenovo)\s*)?(?:y700|tb\d{3,5}[a-z]{0,3}|(?:싱크패드|씽크패드|thinkpad)\s*[a-z]\d{1,3}(?:\s*(?:carbon|카본|gen\s*\d{1,2}))?)(?![a-z0-9])/giu,
};
const shortPhone = /(?<![\da-z])(?:1[0-9]|[4-9]|xs|xr|se)\s*(?:프로\s*맥스|pro\s*max|프로|pro|미니|mini|플러스|plus|에어|air)(?![a-z])/giu;
const correction = /정정|잘못|바꿔|수정|변경|말고|아니[고라]|대신|correction|actually/iu;
const privateInput = /@|(?:\+?82[- .]?)?0?1[016789][- .]?\d{3,4}[- .]?\d{4}|0\d{1,2}[- .]\d{3,4}[- .]\d{4}|\d{10,}|비밀\s*번호|잠금\s*번호|주민등록|일련번호\s*[:=\da-z]|imei\s*[:=\d]|password\s*[:=]/iu;
const clean = text => text.normalize("NFKC").trim().replace(/\s+/gu, " ");
const shortName = slug => branchSeo[slug].shortName.replace(/점$/u, "");
const branchPattern = slug => new RegExp("(?:" + shortName(slug) + "점?|" + slug + ")(?!점|\\s*(?:수리\\s*)?(?:사례|후기|게시글|블로그))", "giu");

function readModel(text, family, continuing) {
  const pattern = models[family];
  const matches = pattern ? [...text.matchAll(pattern)] : [];
  if (matches.length) return matches.at(-1)[0].trim();
  if (continuing && family === "iphone") {
    const short = [...text.matchAll(shortPhone)].at(-1);
    if (short) return "아이폰 " + short[0];
    const number = text.match(/(?:모델|기종|아이폰)(?:은|는|이)?\s*(1[0-9])(?=입|예|이|$)/u);
    if (number) return "아이폰 " + number[1];
  }
  if (continuing && ["ipad", "macbook", "surface"].includes(family)) {
    const prefix = { ipad: "아이패드", macbook: "맥북", surface: "서피스" }[family];
    const shorthand = text.match(/(?:에어|프로|미니|랩탑|고|북|air|pro|mini|laptop|go|book)\s*(?:\d{1,2}(?:\s*세대)?|m\d)(?!\d)/iu);
    if (shorthand) return (prefix + " " + shorthand[0]).match(pattern)?.[0] || "";
  }
  if (continuing && ["ipad", "macbook"].includes(family)) {
    return text.match(/\bA\d{4}(?!\d)/iu)?.[0] || "";
  }
  return "";
}

function getDevice(family, text) {
  if (!family || family === "unsupported") return "";
  if (devices[family]) return devices[family];
  if (/태블릿|tablet|y700|tb\d{3}/iu.test(text)) return "Tablet";
  return /노트북|laptop|thinkpad|씽크패드|리전|그램|zenbook|ideapad/iu.test(text) ? "Windows laptop" : "";
}

// Match only an existing, approved public case with the same model and symptom.
// A case is never a quote or evidence of today's stock.
function relatedCase({ family, model, branch }, text) {
  if (!model) return "";
  const comparable = value => value.toLowerCase().replace(/\s+/gu, "").replace(/^(?:레노버|lenovo)/u, "");
  const topics = [/침수|커피|음료|쏟/u, /배터리|팽창|부풀/u, /터치\s*(?:불량|안)|화면\s*떨/u,
    /유리|액정|화면.{0,4}파손/u, /키보드/u, /충전|전원/u, /부팅/u];
  const symptom = topics.find(rule => rule.test(text));
  if (!symptom) return "";
  const candidates = repairServices[family]?.focusCases?.flatMap(group => group.links) || [];
  const found = candidates.find(({ label }) => {
    const example = readModel(label, family, false);
    if (!example || comparable(example) !== comparable(model) || !symptom.test(label)) return false;
    return !branchSlugs.some(slug => slug !== branch && label.includes(branchSeo[slug].shortName));
  });
  return found?.label || "";
}

// Keep the original conversation visible. Only the editable staff draft is
// reconciled, so an old model or location cannot silently become the request.
export function changeGuideBranch(context, slug) {
  const branch = normalizeAssistantBranchSlug(slug);
  if (!context) return null;
  const prior = context.branch;
  if (prior === branch && !context.conflict) return context;
  const reconcile = context.conflict ? branchSlugs : prior ? [prior] : [];
  const turns = context.turns.map(turn => clean(reconcile.reduce((value, old) =>
    old === branch ? value : value.replace(branchPattern(old), branch ? branchSeo[branch].shortName : "지점 미선택"), turn)));
  return { ...context, branch, turns, conflict: false };
}

export function advanceGuide(previous, input, selectedBranch = "") {
  let text = clean(input);
  const branch = normalizeAssistantBranchSlug(selectedBranch);
  if (!text || text.length > 500 || privateInput.test(text)) {
    return { error: "연락처나 민감한 번호를 제외하고 모델과 증상, 궁금한 내용을 500자 이내로 입력해 주세요." };
  }
  // Check exclusions before normalizing any negation.
  if (isExcludedGalaxyProduct(text)) {
    return { context: null, answer: getAssistantAnswer({ question: text, branchSlug: branch }) };
  }
  // In "선릉점 말고 강변점" or "아이폰이 아니라 서피스", only the
  // remaining product/location is the requested destination.
  text = text.replace(/(?:선릉|강변|신도림)점?(?:이|가)?\s*(?:말고|아니[라고])\s*(?=선릉|강변|신도림)/gu, "")
    .replace(/(?:아이폰|아이패드|서피스|맥북|레노버)(?:이|가)?\s*(?:말고|아니[라고])\s*(?=아이폰|아이패드|서피스|맥북|레노버)/gu, "");
  const split = text.match(/^(.+?)(?:이|가)?\s*(?:아니라|아니고|말고)\s*(.+)$/u);
  if (split) {
    const [, before, after] = split;
    const oldFamily = getAssistantProductTriage(before)?.id || previous?.family;
    const replacement = getAssistantProductTriage(after);
    const qualified = oldFamily && readModel(after, oldFamily, true);
    if (replacement || qualified) {
      const oldPattern = models[oldFamily];
      const lead = oldPattern ? before.replace(oldPattern, "기존 기종") : before;
      const changed = replacement ? after : after.replace(shortPhone, () => qualified);
      text = lead + " 대신 " + changed;
    }
  }
  const current = getAssistantProductTriage(text);
  const distinct = previous?.family && current && current.id !== previous.family;
  const sameCategory = current?.id === "genericLaptop" && ["macbook","surface","lenovo","lg","asus","hp","dell"].includes(previous?.family)
    || current?.id === "genericTablet" && ["ipad","surface","lenovo"].includes(previous?.family);
  const changingDevice = distinct && !sameCategory;
  const prior = changingDevice ? null : previous;
  const family = prior?.family || current?.id || "";
  let known = readModel(text, family, Boolean(prior?.family));
  if (!known && prior?.model && correction.test(text)) {
    const suffix = text.match(/프로\s*맥스|pro\s*max|프로|pro|플러스|plus|미니|mini/iu);
    const prefix = prior.model.match(/^(?:아이폰|iphone)\s*1\d/iu);
    if (suffix && prefix) known = prefix[0] + " " + suffix[0];
  }
  const noModel = /(?:기종|모델)(?:명|번호)?(?:은|을|이|는)?\s*(?:미확인|모르|몰라|불명)/u.test(text);
  const unclearChange = !known && correction.test(text) && /기종|모델|세대/u.test(text);
  const model = noModel || unclearChange ? "" : known || prior?.model || "";
  const mentioned = branchSlugs.filter(slug => branchPattern(slug).test(text));
  const explicitSwitch = correction.test(input) && mentioned.length === 1;
  const conflict = mentioned.length > 1 || Boolean(prior?.conflict && !mentioned.length && !branch) || Boolean(mentioned.length === 1 && branch && branch !== mentioned[0] && !explicitSwitch && !changingDevice);
  const nextBranch = conflict ? "" : mentioned[0] || branch;
  const context = conflict ? prior : changeGuideBranch(prior, nextBranch);
  let turns = context?.turns || [];
  if (context?.model && context.model !== model) {
    turns = turns.map(turn => turn.replaceAll(context.model, model || "모델 미확인"));
  }
  let detail = text;
  if (known && !text.includes(known)) {
    const shorthand = known.replace(/^(?:아이폰|아이패드|맥북|서피스)\s*/u, "");
    detail = text.replace(shorthand, () => known);
  }
  // A correction mentioning both the old and new model must not leave
  // the negated model in the outgoing question.
  if (known && correction.test(detail) && models[family]) {
    detail = detail.replace(models[family], (match, index) =>
      index < detail.lastIndexOf(known) ? "기존 기종" : match);
  }
  if (turns.at(-1) !== detail) turns = [...turns, detail];
  const summary = turns.join(" · ");
  if (summary.length > 2000 || turns.length > 20) {
    return { error: "상담 한도에 도달했어요. 지금까지의 문의 초안을 확인하거나 새 상담을 시작해 주세요. 마지막 입력은 아직 반영되지 않았습니다." };
  }
  const device = getDevice(family, summary);
  const answer = getAssistantAnswer({
    question: text.replace(/(?:강변|선릉|신도림)점?(?=\s*(?:수리\s*)?(?:사례|후기|게시글|블로그))/gu, ""),
    branchSlug: nextBranch,
    productHistory: turns.slice(0, -1).join(" "),
    hasModel: Boolean(model),
  });
  if (conflict) {
    answer.branchSlug = "";
    answer.links = answer.links.filter(link => !link.href.includes("?branch=") && !link.href.startsWith("/branches/"));
    answer.answer = "지점이 두 곳 이상 언급되었거나 선택과 다릅니다. 희망 지점을 다시 선택해 주세요.\n\n" + answer.answer;
  }
  const next = { family, device, model, turns, branch: nextBranch, conflict };
  if (answer.match === "related" && !conflict) {
    const example = relatedCase(next, summary);
    if (example) answer.answer += "\n\n공개 수리사례 · " + example + "\n같은 기종이라도 실제 점검 결과에 따라 작업 범위가 달라집니다.";
    if (prior?.model && prior.model !== model) {
      answer.answer = "기종 변경을 문의 초안에 반영했어요. 아래 요약에서 모델을 확인해 주세요.\n\n" + answer.answer;
    }
  }
  return { context: next, answer, changedDevice: Boolean(changingDevice) };
}
