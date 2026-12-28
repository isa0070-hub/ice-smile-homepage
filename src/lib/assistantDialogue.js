// Local to the mounted public guide. Never persist, log, or send this context.
// Only the separately reviewed and consented form is eligible for submission.
import { getAssistantAnswer, normalizeAssistantBranchSlug } from "./assistantGuide.js";
import { getAssistantProductTriage, isExcludedGalaxyProduct } from "./assistantProductTriage.js";
import { models, readModel, shortPhone } from "./assistantModels.js";
import { normalizeAssistantCaseModel } from "./assistantCaseIndex.js";
import { branchSeo, branchSlugs } from "./branchSeo.js";
import { repairServices } from "./repairServices.js";

export { readModel };

const devices = {
  iphone: "iPhone", ipad: "iPad", macbook: "MacBook", imac: "iMac",
  watch: "Apple Watch", surface: "Surface", genericTablet: "Tablet",
};
const correction = /정정|잘못|바꿔|수정|변경|말고|아니[고라]|대신|correction|actually/iu;
const privateInput = /@|(?:\+?82[- .]?)?0?1[016789][- .]?\d{3,4}[- .]?\d{4}|0\d{1,2}[- .]\d{3,4}[- .]\d{4}|\d{10,}|비밀\s*번호|잠금\s*번호|주민등록|일련번호\s*[:=\da-z]|imei\s*[:=\d]|password\s*[:=]/iu;
const clean = text => text.normalize("NFKC").trim().replace(/\s+/gu, " ");
const shortName = slug => branchSeo[slug].shortName.replace(/점$/u, "");
const branchPattern = slug => new RegExp("(?:" + shortName(slug) + "점?|" + slug + ")(?!점|\\s*(?:수리\\s*)?(?:사례|후기|게시글|블로그))", "giu");

function getDevice(family, text) {
  if (!family || family === "unsupported") return "";
  if (devices[family]) return devices[family];
  if (/태블릿|tablet|y700|tb-?\d{3}|요가탭|샤오신패드/iu.test(text)) return "Tablet";
  if (["lg", "asus", "hp", "dell", "genericLaptop"].includes(family)) return "Windows laptop";
  return /노트북|laptop|thinkpad|[씽싱]크패드|리전|legion|x1\s*(?:카본|carbon)|그램|zenbook|ideapad|아이디어패드|요가|yoga/iu.test(text) ? "Windows laptop" : "";
}

// Match only an existing, approved public case with the same model and symptom.
// A case is never a quote or evidence of today's stock.
function relatedCase({ family, model, branch }, text) {
  if (!model) return "";
  const topics = [/침수|커피|음료|쏟/u, /배터리|팽창|부풀/u, /터치\s*(?:불량|안)|화면\s*떨/u,
    /유리|액정|화면.{0,4}파손/u, /키보드/u, /충전|전원/u, /부팅/u];
  const symptom = topics.find(rule => rule.test(text));
  if (!symptom) return "";
  const candidates = repairServices[family]?.focusCases?.flatMap(group => group.links) || [];
  const found = candidates.find(({ label }) => {
    const example = readModel(label, family, false);
    if (!example || normalizeAssistantCaseModel(example) !== normalizeAssistantCaseModel(model) || !symptom.test(label)) return false;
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

export function advanceGuide(previous, input, selectedBranch = "", { useStaticCases = true } = {}) {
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
  // A brand/code can refine an earlier generic "laptop" or "tablet" query.
  // Keep the symptoms and branch in that case, but isolate a new device.
  const refining = distinct && (
    (previous.family === "genericLaptop" && getDevice(current.id, text) === "Windows laptop")
    || (previous.family === "genericTablet" && getDevice(current.id, text) === "Tablet")
    || (previous.family === "genericLaptop" && current.id === "macbook")
    || (previous.family === "genericTablet" && current.id === "ipad")
  );
  const changingDevice = distinct && !sameCategory && !refining;
  const prior = changingDevice ? null : previous;
  const family = refining ? current.id : prior?.family || current?.id || "";
  let known = readModel(text, family, Boolean(prior?.family));
  if (!known && prior?.model && correction.test(text)) {
    const suffix = text.match(/프로\s*맥스|pro\s*max|프로|pro|플러스|plus|미니|mini/iu);
    const prefix = prior.model.match(/^(?:아이폰|iphone)\s*1\d/iu);
    if (suffix && prefix) known = prefix[0] + " " + suffix[0];
  }
  const noModel = !known && /(?:기종|모델)(?:명|번호)?(?:은|을|이|는)?\s*(?:미확인|모르|몰라|불명)/u.test(text);
  const unclearChange = !known && correction.test(text) && /기종|모델|세대/u.test(text);
  // Keep the original form value for spelling/spacing changes. This also
  // protects a manually edited field from a spurious draft update.
  const equivalent = prior?.model && known &&
    normalizeAssistantCaseModel(prior.model) === normalizeAssistantCaseModel(known);
  const resolvedModel = equivalent ? prior.model : known || prior?.model || "";
  const model = noModel || unclearChange ? "" : resolvedModel;
  const mentioned = branchSlugs.filter(slug => branchPattern(slug).test(text));
  const explicitSwitch = correction.test(input) && mentioned.length === 1;
  const conflict = mentioned.length > 1 || Boolean(prior?.conflict && !mentioned.length && !branch) || Boolean(mentioned.length === 1 && branch && branch !== mentioned[0] && !explicitSwitch && !changingDevice);
  const nextBranch = conflict ? "" : mentioned[0] || branch;
  const context = conflict ? prior : changeGuideBranch(prior, nextBranch);
  let turns = context?.turns || [];
  if (context?.model && context.model !== model) {
    const previousModel = new RegExp(context.model.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"), "giu");
    // A later correction must also replace other spellings of the old model.
    // Do not perform substring replacements inside a different variant.
    const oldKey = normalizeAssistantCaseModel(context.model);
    const pattern = models[family];
    const matcher = pattern && context.model.match(pattern) ? pattern : previousModel;
    turns = turns.map(turn => turn.replace(matcher, match =>
      normalizeAssistantCaseModel(match) === oldKey ? model || "모델 미확인" : match));
  }
  let detail = text;
  if (known && !text.includes(known) && !/(?:surface|ipad|macbook|iphone)\s/iu.test(text)) {
    const shorthand = known.replace(/^(?:아이폰|아이패드|맥북|서피스)\s*/u, "");
    detail = text.replace(shorthand, () => known);
  }
  // A correction mentioning both the old and new model must not leave
  // the negated model in the outgoing question.
  if (known && correction.test(detail) && models[family]) {
    detail = detail.replace(models[family], (match, index) =>
      index < detail.toLowerCase().lastIndexOf(known.toLowerCase()) ? "기존 기종" : match);
  }
  if (turns.at(-1) !== detail) turns = [...turns, detail];
  const summary = turns.join(" · ");
  if (summary.length > 2000 || turns.length > 20) {
    return { error: "상담 한도에 도달했어요. 지금까지의 문의 초안을 확인하거나 새 상담을 시작해 주세요. 마지막 입력은 아직 반영되지 않았습니다." };
  }
  const device = getDevice(family, summary);
  const modelUnavailable = noModel || (!model && context?.modelUnavailable === true);
  const answer = getAssistantAnswer({
    question: text.replace(/(?:강변|선릉|신도림)점?(?=\s*(?:수리\s*)?(?:사례|후기|게시글|블로그))/gu, ""),
    branchSlug: nextBranch,
    productHistory: turns.slice(0, -1).join(" "),
    productFamily: family,
    hasModel: Boolean(model),
    modelUnavailable,
  });
  if (conflict) {
    answer.branchSlug = "";
    answer.links = answer.links.filter(link => !link.href.includes("?branch=") && !link.href.startsWith("/branches/"));
    answer.answer = "지점이 두 곳 이상 언급되었거나 선택과 다릅니다. 희망 지점을 다시 선택해 주세요.\n\n" + answer.answer;
  }
  const next = { family, device, model, turns, branch: nextBranch, conflict, modelUnavailable };
  if (answer.match === "related" && !conflict) {
    const example = useStaticCases && relatedCase(next, summary);
    if (example) answer.answer += "\n\n공개 수리사례 · " + example + "\n같은 기종이라도 실제 점검 결과에 따라 작업 범위가 달라집니다.";
    if (prior?.model && prior.model !== model) {
      answer.answer = "기종 변경을 문의 초안에 반영했어요. 아래 요약에서 모델을 확인해 주세요.\n\n" + answer.answer;
    }
  }
  return { context: next, answer, changedDevice: Boolean(changingDevice) };
}
