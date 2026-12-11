import {
  getDeviceModelLabel,
  getRepairCaseSectionFactSummary,
  getRepairCaseVerificationSummary,
  normalizeAuthoringText,
  parseRepairCaseContentSections,
} from "./repairCaseAuthoring.js";
import { getLegacyRepairCasePresentation } from "./legacyRepairCasePresentation.js";

export const REVIEWED_CASE_CORRECTION_SLUGS = Object.freeze([
  "iphone-17-pro-repair",
  "lenovo-ideapad-49-battery-replacement",
]);

const IPHONE_TITLE_BEFORE =
  "강변점 아이폰17프로 충격을 받은 뒤 화면 전면 패널을 열기 위해 수리사례";
const IPHONE_TITLE_AFTER =
  "강변점 아이폰 17 프로 충격 후 화면 표시 불량·액정 교체 사례";
const IPHONE_REPAIR_SCENE =
  "전면 패널을 열기 위해 기기를 분리 장비에 고정한 모습입니다";
const IPHONE_VERIFICATION =
  "액정 교체와 조립을 마친 뒤 화면이 정상적으로 표시되는 것을 확인했습니다";

// Observed public section text on 2026-12-11, not a reconstructed DB row.
// Match every published stage so a later body edit invalidates this correction.
const IPHONE_OBSERVED_STAGES = Object.freeze([
  {
    title: "접수 증상과 기기 상태",
    summary: "충격을 받은 뒤 화면 내용을 볼 수 없고 지지직거리는 표시만 나타나는 아이폰 17 프로",
    content: "충격을 받은 뒤 화면 내용을 볼 수 없고 지지직거리는 표시만 나타나는 아이폰 17 프로\n\n화면 손상으로 사용 불가 상태",
  },
  {
    title: "점검 결과",
    summary: "디스플레이의 표시 불량과 하우징 네 모서리의 찌그러짐을 확인했습니다. 화면 손상으로 수리 전 기능 점검을 진행할 수 없는 상태였습니다",
    content: "디스플레이의 표시 불량과 하우징 네 모서리의 찌그러짐을 확인했습니다. 화면 손상으로 수리 전 기능 점검을 진행할 수 없는 상태였습니다\n\n화면 상태로 인해 기기 점검 불가. 수리 이후 체크하기로함",
  },
  {
    title: "진행한 수리 작업",
    summary: `${IPHONE_REPAIR_SCENE}. 화면에 흡착 장치를 부착하고 패널 개방을 진행했습니다`,
    content: `${IPHONE_REPAIR_SCENE}. 화면에 흡착 장치를 부착하고 패널 개방을 진행했습니다\n\n수리를 위해 기기 분해 진행. 이미 손상된 패널이라 분해는 신속하게 이뤄짐`,
  },
  {
    title: "수리 후 기능 확인",
    summary: IPHONE_VERIFICATION,
    content: `${IPHONE_VERIFICATION}\n\n현장 특이사항: 비활성화 상태 유무, 수리 이후 전반적인 점검이 필요했고 하우징 보정이 필요한 상태의 제품\n\n이어서 수리 전 화면 손상으로 진행하지 못했던 기능 점검을 실시했습니다. 점검한 기능이 모두 정상적으로 작동하는 것을 확인한 뒤 기기를 출고했습니다.`,
  },
]);

function compact(value) {
  return normalizeAuthoringText(value || "").toLowerCase().replace(/\s+/gu, "");
}

function comparableFact(value) {
  return normalizeAuthoringText(value || "").replace(/[.。]+$/gu, "");
}

function readSectionEntries(value) {
  let sections = value;
  for (let depth = 0; depth < 3 && typeof sections === "string"; depth += 1) {
    try {
      sections = JSON.parse(sections);
    } catch {
      return [];
    }
  }
  if (sections && !Array.isArray(sections) && typeof sections === "object") {
    if (Array.isArray(sections.sections)) sections = sections.sections;
    else if (Array.isArray(sections.content_sections)) sections = sections.content_sections;
    else sections = Object.values(sections);
  }
  return Array.isArray(sections) ? sections : [];
}

// Retain arrays, wrapper objects, JSON encoding, image ranges and unknown keys.
function mapSections(value, transform, depth = 0) {
  if (typeof value === "string") {
    if (depth >= 3) return value;
    try {
      const parsed = JSON.parse(value);
      const corrected = mapSections(parsed, transform, depth + 1);
      return corrected === parsed ? value : JSON.stringify(corrected);
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) {
    const corrected = value.map((section) => transform(section));
    return corrected.every((section, index) => section === value[index]) ? value : corrected;
  }
  if (!value || typeof value !== "object") return value;
  for (const key of ["sections", "content_sections"]) {
    if (!Array.isArray(value[key])) continue;
    const corrected = mapSections(value[key], transform, depth);
    return corrected === value[key] ? value : { ...value, [key]: corrected };
  }
  const entries = Object.entries(value);
  if (!entries.every(([, entry]) => entry && typeof entry === "object")) return value;
  const corrected = entries.map(([key, entry]) => [key, transform(entry)]);
  return corrected.every(([key, entry]) => entry === value[key])
    ? value
    : Object.fromEntries(corrected);
}

function isReviewedT490s(item) {
  if (item?.slug !== "lenovo-ideapad-49-battery-replacement") return false;
  const model = compact(item.model)
    .replace(/^(?:레노버|lenovo)/u, "")
    .replace(/^(?:아이디어패드|ideapad|씽크패드|thinkpad)/u, "");
  const identity = `${item.device || ""} ${item.model || ""}`;
  return model === "t490s" && /레노버|\blenovo\b/iu.test(identity);
}

function correctT490sText(value, identityField = false) {
  if (typeof value !== "string") return value;
  // Preserve URLs and link targets even when they contain the old product name.
  // In prose, correct only a family name attached to T490s; another IdeaPad
  // model mentioned for comparison must retain its own product family.
  const pattern = identityField
    ? /https?:\/\/[^\s<>"')]+|<[^>]*>|\]\([^\n)]*\)|\/[^\s<>"')]+|아이디어패드|\bideapad\b/giu
    : /https?:\/\/[^\s<>"')]+|<[^>]*>|\]\([^\n)]*\)|\/[^\s<>"')]+|아이디어패드(?=\s*t490s\b)|\bideapad(?=\s*t490s\b)/giu;
  return value.replace(pattern, (match) => {
    if (match === "아이디어패드") return "씽크패드";
    if (/^ideapad$/iu.test(match)) return "ThinkPad";
    return match;
  });
}

function mapTextFields(value, fields, transform) {
  if (!value || typeof value !== "object") return value;
  let result = value;
  for (const field of fields) {
    if (typeof value[field] !== "string") continue;
    const text = transform(value[field], field);
    if (text !== value[field]) result = { ...result, [field]: text };
  }
  return result;
}

function correctT490s(item) {
  if (!isReviewedT490s(item)) return item;
  let result = mapTextFields(item, [
    "title", "device", "model", "symptom", "seo_keyword", "repair_content",
    "alt_text", "description",
  ], (text, field) => correctT490sText(text, ["device", "model"].includes(field)));
  const sections = mapSections(item.content_sections, (section) => mapTextFields(
    section, ["title", "content", "fact_summary", "alt_text", "description"], (text) => correctT490sText(text),
  ));
  if (sections !== item.content_sections) result = { ...result, content_sections: sections };
  return result;
}

function reviewedIphoneStages(item) {
  if (item?.slug !== "iphone-17-pro-repair" || compact(item.branch) !== "강변점") return null;
  const model = compact(getDeviceModelLabel(item)).replace(/^(?:애플|apple)/u, "");
  if (!["아이폰17프로", "iphone17pro"].includes(model) ||
      normalizeAuthoringText(item.title) !== IPHONE_TITLE_BEFORE) return null;

  const raw = readSectionEntries(item.content_sections);
  if (raw.length !== 4 || raw.some((section) => !section || typeof section !== "object")) return null;
  const explicitMode = raw.some((section) => Object.hasOwn(section, "fact_summary"));
  if (explicitMode && raw.some((section) =>
    !Object.hasOwn(section, "fact_summary") || !normalizeAuthoringText(section.fact_summary || ""),
  )) return null;

  const presentation = getLegacyRepairCasePresentation(item);
  const published = parseRepairCaseContentSections(presentation.contentSections);
  if (published.length !== 4) return null;
  for (let index = 0; index < IPHONE_OBSERVED_STAGES.length; index += 1) {
    const expected = IPHONE_OBSERVED_STAGES[index];
    if (compact(raw[index].title) !== compact(expected.title) ||
        normalizeAuthoringText(published[index].content) !== normalizeAuthoringText(expected.content)) return null;
    if (explicitMode) {
      const fact = comparableFact(raw[index].fact_summary);
      const accepted = [expected.summary, ...(index === 2 ? [IPHONE_REPAIR_SCENE] : [])];
      if (!accepted.some((candidate) => comparableFact(candidate) === fact)) return null;
    }
  }

  const repair = comparableFact(getRepairCaseSectionFactSummary(raw[2]));
  const verification = comparableFact(getRepairCaseVerificationSummary(raw[3]));
  if (!repair.startsWith(IPHONE_REPAIR_SCENE) || verification !== IPHONE_VERIFICATION) return null;
  return { raw, explicitMode };
}

function correctIphone(item) {
  const matched = reviewedIphoneStages(item);
  if (!matched) return item;
  const summaries = new Map(matched.raw.map((section, index) => [
    compact(section.title),
    index === 2 ? "액정 교체" : index === 3
      ? getRepairCaseVerificationSummary(section)
      : getRepairCaseSectionFactSummary(section),
  ]));
  const sections = mapSections(item.content_sections, (section) => {
    const summary = summaries.get(compact(section?.title));
    if (summary === undefined) return section;
    // A lone added fact_summary would switch off the other three legacy facts.
    // Copy their existing reader values as well; the visible body stays intact.
    if (matched.explicitMode && compact(section.title) !== compact("진행한 수리 작업")) return section;
    return { ...section, fact_summary: summary };
  });
  return { ...item, title: IPHONE_TITLE_AFTER, seo_keyword: "액정 교체", content_sections: sections };
}

/** Bounded corrections to a public clone; never writes to the source record. */
export function applyReviewedRepairCaseCorrections(item) {
  if (!item || typeof item !== "object") return item;
  return correctIphone(correctT490s(item));
}

/** Only the reviewed T490s family name changes; image URLs/order are retained. */
export function applyReviewedRepairCaseImageCorrections(item, images) {
  if (!isReviewedT490s(item) || !Array.isArray(images)) return images;
  const corrected = images.map((image) => mapTextFields(
    image, ["alt_text", "description"], (text) => correctT490sText(text),
  ));
  return corrected.every((image, index) => image === images[index]) ? images : corrected;
}
