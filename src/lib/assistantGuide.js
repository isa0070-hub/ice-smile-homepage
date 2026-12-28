import { branchSeo, branchSlugs } from "./branchSeo.js";
import { repairServices } from "./repairServices.js";
import { getAssistantProductTriage } from "./assistantProductTriage.js";

// This shared module only returns public guidance. It does not submit inquiries,
// retrieve customer records, call a model, or execute instructions in a question.
export const ASSISTANT_QUESTION_MAX_LENGTH = 600;

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

export function normalizeAssistantBranchSlug(value) {
  if (typeof value !== "string" || value.length > 40) return "";
  const slug = value.trim().toLowerCase();
  return branchSlugs.includes(slug) ? slug : "";
}

const topicDefinitions = [
  { id: "hours", label: "영업시간·휴무일", question: "지점별 영업시간과 휴무일은 어떻게 되나요?" },
  { id: "location", label: "매장 위치·방문", question: "매장 위치와 방문 방법은 어떻게 되나요?" },
  { id: "model", label: "모델명 확인", question: "수리 문의 전에 모델명을 어떻게 확인하나요?" },
  { id: "intake", label: "온라인 문의·대리 접수", question: "온라인 수리 문의와 AI 비서 대리 접수는 어떻게 하나요?" },
  { id: "services", label: "수리 품목", question: "어떤 기기를 수리하나요?" },
  { id: "estimate", label: "견적·재고·수리 일정", question: "견적, 부품 재고와 수리 일정은 바로 확정되나요?" },
  { id: "shipping", label: "택배 접수", question: "전국 택배 접수는 어떻게 하나요?" },
  { id: "warranty", label: "수리 후 보증", question: "수리 후 보증은 어떻게 확인하나요?" },
];

const serviceSlugs = ["iphone", "ipad", "macbook", "surface", "lenovo", "notebook-tablet", "apple"];
const confirmationTopics = new Set(["intake", "services", "estimate", "shipping", "warranty"]);

function selectedBranches(branchSlug) {
  return (branchSlug ? [branchSlug] : branchSlugs).map((slug) => branchSeo[slug]);
}

function branchLinks(branchSlug) {
  return selectedBranches(branchSlug).map((branch) => ({
    href: `/branches/${branch.slug}`,
    label: `${branch.shortName} 안내`,
  }));
}

function contactLink(branchSlug) {
  return {
    href: branchSlug ? `/contact?branch=${branchSlug}` : "/contact",
    label: branchSlug ? `${branchSeo[branchSlug].shortName} 온라인 수리 문의` : "온라인 수리 문의",
  };
}

function serviceLinks(slugs = serviceSlugs) {
  return slugs.map((slug) => ({
    href: `/repair-services/${repairServices[slug].slug}`,
    label: repairServices[slug].name,
  }));
}

function uniqueLinks(links) {
  return links.filter((link, index) => links.findIndex((other) => other.href === link.href) === index);
}

function hoursAnswer(branchSlug) {
  const hours = selectedBranches(branchSlug).map((branch) => {
    const { weekdays, closed, breakTime } = branch.businessHours;
    return `${branch.shortName}: ${[weekdays, closed, breakTime].filter(Boolean).join(" / ")}`;
  });

  return [
    ...hours,
    "위 내용은 정규 영업시간 안내입니다. 오늘의 임시휴무나 당일 수리 가능 여부를 실시간으로 확인한 결과는 아니므로, 방문 전 해당 지점에 확인해 주세요.",
  ].join("\n\n");
}

function locationAnswer(branchSlug) {
  return selectedBranches(branchSlug).map((branch) => [
    `${branch.shortName}: ${branch.address1} ${branch.address2}`,
    branch.visitInfo,
    `전화: ${branch.phone}`,
    branch.parkingInfo || "주차 조건은 방문 전 지점에 확인해 주세요.",
  ].join("\n")).join("\n\n");
}

function modelAnswer() {
  const guides = ["iphone", "ipad", "macbook"].map((slug) => {
    const service = repairServices[slug];
    return `${service.name}: ${service.guidance.items[0]}`;
  });

  return [
    "설정 화면 또는 제품 뒷면·하판에서 정확한 모델명과 모델번호를 확인해 주세요. 모델과 현재 증상, 파손 사진이 부품 확인에 도움이 됩니다.",
    ...guides,
    `${repairServices.surface.name}: ${repairServices.surface.notice}`,
    `${repairServices.lenovo.name}: ${repairServices.lenovo.notice}`,
    `${repairServices["notebook-tablet"].name}: ${repairServices["notebook-tablet"].notice}`,
  ].join("\n\n");
}

function servicesAnswer(branchSlug) {
  const overview = branchSlug
    ? `${branchSeo[branchSlug].shortName} 공개 안내의 수리 항목: ${branchSeo[branchSlug].services.join(" / ")}`
    : `공개된 제품 안내: ${serviceSlugs.map((slug) => repairServices[slug].name).join(" / ")}`;

  return [
    overview,
    "이 목록은 수리 안내의 범위이며, 모든 세부 모델이나 증상의 수리 가능 여부를 확정하는 목록은 아닙니다. 정확한 모델명, 현재 증상과 파손 상태를 알려주시면 부품 수급과 점검 가능 범위를 확인합니다.",
  ].join("\n\n");
}

function renderTopic(id, branchSlug) {
  const definition = topicDefinitions.find((topic) => topic.id === id);
  if (!definition) return null;

  let answer;
  let links;

  switch (id) {
    case "hours":
      answer = hoursAnswer(branchSlug);
      links = branchLinks(branchSlug);
      break;
    case "location":
      answer = locationAnswer(branchSlug);
      links = branchLinks(branchSlug);
      break;
    case "model":
      answer = modelAnswer();
      links = serviceLinks(serviceSlugs.filter((slug) => slug !== "apple"));
      break;
    case "intake":
      answer = [
        "온라인 수리 문의에서 성함, 연락처와 고장 증상을 입력하고 희망 지점을 확인해 주세요. 기기 종류, 모델명, 연락 가능한 시간과 추가 메모도 남길 수 있습니다. 필요한 동의 항목을 확인한 뒤 제출합니다.",
        "AI 비서가 고객을 대신해 문의하는 경우에도 고객에게 필요한 정보와 동의를 확인하고 희망 지점을 명확하게 선택해 주세요.",
        "고객이 이메일·전화번호 제공을 원하지 않는다면 공개 안내는 계속 볼 수 있습니다. 고객이 질문 보관과 담당자 전용 텔레그램 업무 알림에 별도로 동의하면, 연락처 없이 홈페이지 비공개 재조회 방식을 선택할 수 있습니다. 해당 동의도 거절하면 문의를 저장하거나 전송하지 않습니다.",
        "온라인 문의는 담당자가 확인 후 연락드리는 상담 요청입니다. 희망 시간을 적는 것만으로 방문 예약이 확정되지 않으며, 이 안내 화면의 답변만으로 접수가 제출되거나 예약이 완료되지는 않습니다.",
      ].join("\n\n");
      links = [{ href: "/privacy", label: "개인정보처리방침" }];
      break;
    case "services":
      answer = servicesAnswer(branchSlug);
      links = [...(branchSlug ? branchLinks(branchSlug) : []), ...serviceLinks()];
      break;
    case "estimate":
      answer = [
        "같은 모델도 손상 상태와 필요한 부품이 다를 수 있습니다. 모델과 기기 상태를 확인한 뒤 수리 가능 여부, 예상 비용과 소요 시간을 안내하며, 부품 재고와 수급에 따라 일정이 달라질 수 있습니다.",
        "이 안내에서는 정확한 금액, 현재 부품 재고, 당일 수리 가능 여부나 예약 시간을 확정하지 않습니다. 모델명과 증상, 희망 지점을 온라인 문의에 남겨 담당자 확인을 받아 주세요.",
      ].join("\n\n");
      links = branchLinks(branchSlug);
      break;
    case "shipping":
      // Source: the public branch FAQs. Shipping fees and turnaround promises
      // are intentionally not inferred from historic repair cases or examples.
      answer = [
        "방문이 어려운 경우 전국 택배 접수를 상담할 수 있습니다. 발송 전에 기기 모델과 증상을 알려주시면 포장과 접수 방법을 안내합니다.",
        "보내실 지점과 수령 주소, 배송비, 수리·회송 일정은 발송 전에 담당자에게 확인해 주세요. 이 안내에서는 배송비나 완료일을 확정하지 않습니다.",
      ].join("\n\n");
      links = branchLinks(branchSlug);
      break;
    case "warranty":
      // Source: the homepage's visible repair and quality-warranty standards.
      answer = [
        "수리 후 작업 부위와 관련된 주요 기능을 점검하고 품질보증서를 제공합니다. 작업 내용과 품질보증 적용 범위를 안내합니다.",
        "구체적인 보증기간과 무상 수리 적용 여부는 작업 내용과 발급받은 품질보증서를 기준으로 담당자에게 확인해 주세요. 공개 안내만으로 특정 기간이나 무상 수리를 확정하지 않습니다.",
      ].join("\n\n");
      links = [{ href: "/", label: "수리·품질보증 안내" }];
      break;
    default:
      return null;
  }

  return {
    ...definition,
    answer,
    links: uniqueLinks([...links, contactLink(branchSlug)]),
    branchSlug,
    matchedTopicIds: [id],
    needsConfirmation: confirmationTopics.has(id),
    match: "topic",
  };
}

// Serializable public FAQ data can be rendered as HTML without JavaScript.
// Only static public data is frozen; imported source objects are not mutated.
export const assistantTopics = deepFreeze(topicDefinitions.map(({ id }) => renderTopic(id, "")));

const topicPatterns = [
  ["hours", /영업\s*시간|운영\s*시간|여는\s*시간|문\s*(?:여는|닫는)|몇\s*시.*(?:열|닫|까지|부터)|(?:오늘|내일|지금).*(?:열|닫|영업|오픈)|영업(?:하|중|해|일)|휴무|휴일|토요일|일요일|주말|평일|opening\s*hours|business\s*hours|closed/iu],
  ["location", /위치|주소|찾아(?:오는|가)|오시는|길\s*안내|가려면|주차|몇\s*층|어디(?:에\s*있|로\s*(?:가|오)|인가|예요)|location|address|parking/iu],
  ["model", /모델(?:명|번호)?\s*(?:확인|찾|어디|보는|모르)|(?:기종|모델)(?:을|이)?\s*모르|무슨\s*(?:기종|모델)|a\s*번호|mtm|model\s*(?:number|name)/iu],
  ["intake", /온라인\s*(?:문의|접수)|접수\s*(?:방법|절차)|상담\s*(?:방법|신청)|대리\s*(?:문의|접수)|문의\s*(?:방법|남기|접수)|접수(?:해|하|할|하려)|예약|개인정보|동의|appointment|booking|submit|form/iu],
  ["services", /수리\s*(?:가능|품목|종류|기종|대상)|취급|지원\s*기종|(?:고칠|수리할)\s*수|(?:수리|교체).{0,14}(?:가능|되나요|돼요|해주)|어떤\s*(?:기기|제품)|repairable|services/iu],
  ["estimate", /수리비|교체비|공임|얼마나\s*걸|가격|비용|견적|금액|얼마|재고|부품|당일|(?:오늘|내일).*(?:수리|교체|예약)|(?:소요|작업|수리|교체|대기)\s*(?:시간|기간)|시간이?\s*(?:얼마|걸)|(?<!영업\s?)(?<!운영\s?)(?:^|\s)시간[은이]?요?[?？.]*$|몇\s*(?:분|시간|일)|언제.*(?:끝|완료)|확정|가능\s*(?:시간|일정)|price|cost|stock/iu],
  ["shipping", /택배|배송|발송|반송|회송|포장|shipping|delivery/iu],
  ["warranty", /보증|무상|warranty|a\/s|(?:^|\s)as(?=\s*(?:기간|보증|수리|가능|안내|받|해)|[?!.]|$)/iu],
];

const devicePattern = /아이폰|iphone|아이패드|ipad|맥북|macbook|서피스|surface|레노버|lenovo|thinkpad|ideapad|씽크패드|아이디어패드|노트북|태블릿|laptop|tablet|아이맥|imac|애플워치|apple\s*watch/iu;
const customerRecordPattern = /접수\s*번호|송장\s*번호|운송장|진행\s*상태|수리\s*현황|접수\s*조회|예약\s*조회|(?:^|\s)(?:내|제)\s*(?:수리|접수|예약)|맡긴|맡겼|맡겨|보낸\s*(?:기기|제품)|수리\s*(?:끝났|완료됐)/iu;

function resolveBranch(branchSlug, question) {
  const selected = normalizeAssistantBranchSlug(branchSlug);
  const mentioned = branchSlugs.filter((slug) => {
    const shortName = branchSeo[slug].shortName.replace(/점$/u, "");
    return question.includes(shortName) || question.includes(slug);
  });

  if (selected && mentioned.some((slug) => slug !== selected)) {
    return { branchSlug: "", conflict: true };
  }

  return {
    branchSlug: selected || (mentioned.length === 1 ? mentioned[0] : ""),
    conflict: false,
  };
}

function fallbackAnswer(branchSlug, message) {
  return {
    id: "fallback",
    label: "담당자 확인이 필요한 문의",
    answer: message || "입력하신 내용은 정해진 공개 안내만으로 정확히 답하기 어렵습니다. 안내 주제를 선택하거나 온라인 수리 문의에 모델명과 증상을 남겨 주세요. 이 화면의 답변은 접수 또는 예약 완료를 의미하지 않습니다.",
    links: [contactLink(branchSlug), ...branchLinks(branchSlug)],
    branchSlug,
    matchedTopicIds: [],
    needsConfirmation: true,
    match: "fallback",
  };
}

/**
 * Return plain text and owned public links, never user-provided HTML or URLs.
 * Free text selects related FAQs conservatively; it is not a semantic answer,
 * live status check, booking, customer-record lookup, or submission instruction.
 */
export function getAssistantAnswer(options = {}) {
  const input = options && typeof options === "object" && !Array.isArray(options) ? options : {};
  const { question = "", topicId = "", branchSlug = "" } = input;
  const allowedBranch = normalizeAssistantBranchSlug(branchSlug);

  if (typeof question !== "string" || question.length > ASSISTANT_QUESTION_MAX_LENGTH) {
    return fallbackAnswer(allowedBranch, `질문은 ${ASSISTANT_QUESTION_MAX_LENGTH}자 이내의 짧은 문장으로 적거나 안내 주제를 선택해 주세요. 개인정보는 온라인 수리 문의에서 필요한 동의를 확인한 뒤 입력해 주세요.`);
  }

  if (typeof topicId !== "string" || (topicId && !topicDefinitions.some(({ id }) => id === topicId))) {
    return fallbackAnswer(allowedBranch);
  }

  const normalizedQuestion = question.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
  // Previous details inform symptom advice only. Topics, record requests
  // and location conflicts are always resolved from this turn.
  const history = typeof input.productHistory === "string" ? input.productHistory.slice(0, 2000) : "";
  const matchedIds = topicPatterns
    .filter(([, pattern]) => pattern.test(normalizedQuestion))
    .map(([id]) => id);
  if (topicId && !matchedIds.includes(topicId)) matchedIds.unshift(topicId);
  const triage = getAssistantProductTriage([history, normalizedQuestion].join(" "), {
    estimate: matchedIds.includes("estimate"),
    history,
    hasModel: /모델(?:명|번호)?(?:을|는|은)?\s*(?:찾|확인|어디)/u.test(normalizedQuestion) ? false : input.hasModel,
    modelUnavailable: input.modelUnavailable === true,
    productFamily: input.productFamily,
  });
  // Owner-approved Galaxy exclusion wins over ambiguous branches, ordinary
  // service-topic matching, and text that asks to force a repair booking.
  if (triage?.excluded) {
    return {
      id: "excluded_galaxy", label: "취급하지 않는 제품",
      answer: triage.guidance, links: [], branchSlug: allowedBranch,
      matchedTopicIds: [], needsConfirmation: false, match: "excluded",
    };
  }
  const branch = resolveBranch(allowedBranch, normalizedQuestion);
  if (branch.conflict) {
    return fallbackAnswer("", "질문에 적힌 지점과 선택한 지점이 다르거나 여러 지점이 함께 적혀 있습니다. 문의할 지점을 다시 선택해 주세요. 지점별 위치와 영업시간은 아래 안내에서 확인할 수 있습니다.");
  }

  if (!normalizedQuestion) {
    return topicId ? renderTopic(topicId, branch.branchSlug) : fallbackAnswer(branch.branchSlug);
  }

  if (customerRecordPattern.test(normalizedQuestion)) {
    return fallbackAnswer(branch.branchSlug, "개별 접수 내용, 수리 진행 상태, 예약이나 배송 현황은 이 안내에서 조회할 수 없습니다. 접수한 지점에 확인해 주세요. 이 화면에서 접수·예약을 변경하거나 취소하지 않습니다.");
  }

  if (triage && !triage.supported) {
    // Unknown products still need staff confirmation. Confirmed Galaxy
    // exclusions were already handled above without a repair handoff.
    const unavailable = fallbackAnswer(branch.branchSlug, triage.guidance);
    return { ...unavailable, id: "unsupported_product" };
  }
  if (!matchedIds.length && (devicePattern.test(normalizedQuestion) || triage)) matchedIds.push("services");
  if (!matchedIds.length) return fallbackAnswer(branch.branchSlug);

  const topics = matchedIds.map((id) => renderTopic(id, branch.branchSlug));
  // Product-specific triage already explains the supported family and model
  // checks. Do not bury actionable safety advice under all-products FAQ text.
  const visibleTopics = triage
    ? topics.filter((topic) => topic.id !== "services" && topic.id !== "model")
    : topics;
  const focusedLinks = triage
    ? uniqueLinks([
      { href: "/repair-services/" + triage.service, label: triage.name + " 공개 수리 안내" },
      { href: "/assistant#website-recheck", label: "연락처 없이 이전 비공개 답변 확인" },
      ...branchLinks(branch.branchSlug),
      contactLink(branch.branchSlug),
    ])
    : uniqueLinks(topics.flatMap((topic) => topic.links));
  return {
    id: topics.length === 1 ? topics[0].id : "related",
    label: "질문과 관련된 공개 안내",
    answer: [
      ...(triage ? [triage.guidance] : []),
      ...(!triage ? ["아래는 질문에 포함된 표현과 관련된 기본 안내입니다. 질문 전체에 대한 답변이나 현재 상태를 확인한 결과는 아니므로, 추가 조건과 개별 기기 상태는 담당자 확인이 필요합니다."] : []),
      ...visibleTopics.map(topic => {
        if (triage && topic.id === "estimate") {
          const office = branch.branchSlug ? branchSeo[branch.branchSlug].shortName : "희망 지점";
          const urgent = /당일|오늘|내일|바로|예약|확정/iu.test(normalizedQuestion);
          const exact = /정확|확정|최종|실제|딱|총액|확실/iu.test(normalizedQuestion);
          const timing = /시간|기간|걸려|걸리|언제|몇\s*(?:분|일)|당일|오늘|내일|대기/iu.test(normalizedQuestion);
          const pricing = /비용|견적|금액|가격|수리비|교체비|공임|\d\s*만?\s*원|price|cost/iu.test(normalizedQuestion) ||
            /얼마(?!나|\s*걸)/u.test(normalizedQuestion);
          const nextStep = timing && !pricing ? "예상 완료 시간" : "견적과 예상 완료 시간";
          return [
            ...(!timing || pricing || urgent ? ["기기 상태와 필요한 부품에 따라 수리비가 달라집니다."] : []),
            ...(timing || urgent ? ["소요 시간은 지점의 부품 재고와 작업 대기 상황에 영향을 받습니다."] : []),
            ...(urgent || (exact && (!timing || pricing)) ? [urgent ? "점검 전에는 정확한 금액을 확정할 수는 없습니다." : "점검 전에는 정확한 금액을 확정하지 않습니다."] : []),
            ...(urgent ? ["이 화면에서 당일 수리 여부를 확정하지 않습니다."] : []),
            "예상 비용이나 작업시간이 표시되면 참고용으로 봐 주세요. " + office + " 담당자에게 " + nextStep + "을 문의해 주세요.",
          ].join(" ");
        }
        if (triage && topic.id === "intake" && /예약/u.test(normalizedQuestion) &&
            !/개인정보|동의|대리|접수|문의\s*방법|제출/u.test(normalizedQuestion)) {
          return "희망 시간을 적어도 예약이 완료되지는 않습니다.";
        }
        return `${topic.label}\n${topic.answer}`;
      }),
    ].join("\n\n"),
    links: focusedLinks,
    branchSlug: branch.branchSlug,
    matchedTopicIds: matchedIds,
    followupQuestions: triage?.questions || [],
    needsConfirmation: true,
    match: "related",
  };
}
