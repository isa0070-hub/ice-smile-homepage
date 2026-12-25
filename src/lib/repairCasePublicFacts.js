import { createHash } from "node:crypto";
import { getReviewedIphoneFacts, REVIEWED_IPHONE_SLUGS } from "./reviewedIphoneCaseFacts.js";
import { REVIEWED_MACBOOK_13_PHOTO_TEXT } from "./reviewedMacbook13PhotoText.js";
import {
  buildRepairCaseActionLabel,
  buildRepairCaseSearchSummary,
  getDeviceModelLabel,
  getRepairCaseSectionFactSummary,
  getRepairCaseVerificationSummary,
  normalizeAuthoringText,
  parseRepairCaseContentSections,
} from "./repairCaseAuthoring.js";
import {
  getLegacyRepairCasePresentation,
  sanitizeRepairCaseSearchText,
} from "./legacyRepairCasePresentation.js";

// This is the date of the bounded public-content review, not a build date.
export const REPAIR_CASE_EVIDENCE_REVIEWED_AT = "2026-12-03";
const REVIEWED_AT_ISO = "2026-12-03T12:58:31Z";
const REVIEWED_AT_MS = Date.parse(REVIEWED_AT_ISO);

// Each fallback is supported by the existing case body. These are summaries
// of published records, not new claims about work performed or guarantees.
const REVIEWED_CASES = Object.freeze({
  "iphone-15-screen-water-damage-no-display-repair": {
    previousModel: "애플 아이폰15",
    previousBranch: "선릉점",
    previousSymptom: "화장실 침수이후 1시간 가량은 이상없다가 갑자기 전원재부팅 및 화면 안나옴",
    bodyFingerprint: "2e367a14d6bb7046ec21c2a57a992355a755f2d71bf2a8c0c7cd7c0c0275476e",
    anchors: [
      "수분 침투로 상해 있던 액정 모듈",
      "커넥터 단자를 완벽히 보수했습니다",
      "디스플레이 화면 출력, 터치 반응속도",
      "모든 기능이 정상 작동함을 확인했습니다",
    ],
    previousAction: "화장실 침수이후 1시간 가량은 이상없다가 갑자기 전원재부팅",
    facts: {
      model: "아이폰 15",
      symptom: "침수 후 반복 재부팅과 화면 무표시",
      repairAction: "내부 세척·건조, 액정 교체 및 커넥터 보수",
      verification: "수리 후 화면 출력과 터치·충전 작동을 확인했습니다.",
      description: "아이폰 15 침수 후 반복 재부팅과 화면 무표시 사례입니다. 내부 세척·건조, 액정 교체 및 커넥터 보수 후 화면 출력·터치·충전 작동을 확인했습니다.",
    },
  },
  "ipad-pro-12-9-95th-charging-port-not-replacement": {
    previousModel: "아이패드프로12.9 5세대",
    previousBranch: "강변점",
    previousSymptom: "충전안됨",
    bodyFingerprint: "d02368247603ae92c11441ea85bae5cb6a7523ddaf81b718fbad8c12d60469c7",
    anchors: [
      "충전단자 부식",
      "새 충전단자를 기기에 연결한 뒤 충전 테스트",
      "정상적으로 충전되는 것을 확인했습니다",
    ],
    previousAction: "충전안",
    facts: {
      model: "아이패드 프로 12.9인치 5세대",
      symptom: "간헐적 충전 불량 후 충전되지 않음",
      repairAction: "부식된 충전단자 교체",
      verification: "교체한 단자를 연결한 뒤 정상 충전을 확인했습니다.",
      description: "아이패드 프로 12.9인치 5세대의 간헐적 충전 불량 후 충전되지 않은 사례입니다. 분해 점검에서 부식된 충전단자를 확인하고, 단자 교체 후 정상 충전을 확인했습니다.",
    },
  },
  "macbook-pro-m2": {
    previousModel: "맥북프로 M2",
    previousBranch: "선릉점",
    previousSymptom: "음료침수로 인한 맥북프로 전원불 데이터 중요",
    bodyFingerprint: "30bc348ec5b6f2aa32d44c93ab64f6b5766237fbb918317119a033d20e60f5aa",
    anchors: [
      "침수된 부위를 전문 장비를 이용하여 세척",
      "세척과 수리를 마친 후 메인보드",
      "최종적으로 정상 부팅에 성공하였으며",
      "중요한 데이터도 모두 정상적으로 확인되었습니다",
    ],
    previousAction: "음료침수로 인한 전원불 데이터 중요",
    facts: {
      model: "맥북 프로 M2",
      symptom: "음료 침수 후 전원이 켜지지 않음",
      repairAction: "침수 부위 세척 및 메인보드 수리",
      verification: "정상 부팅과 기존 문서·사진 데이터 접근을 확인했습니다.",
      description: "맥북 프로 M2 음료 침수 후 전원이 켜지지 않은 사례입니다. 침수 부위 세척과 메인보드 수리 후 정상 부팅, 기존 문서·사진 데이터 접근을 확인했습니다.",
    },
  },
  "surface-pro-8-battery-swelling-no-power-cleaning": {
    previousModel: "마이크로소프트 surface pro8",
    previousBranch: "선릉점",
    previousSymptom: "서피스프로8 배터리갑자기 부풀어 오르며 전원 안 켜짐",
    bodyFingerprint: "aa383975901e4948d9d5ebe3adfff794c8e9ac4ae3a0e9ed6bac232a47ed4bc0",
    anchors: [
      "부풀어 오른 기존 배터리",
      "신품 배터리로 정밀하게 교체 장착",
      "최종 점검표를 기준으로 정밀 테스트",
      "모두 정상 작동함을 확인했습니다",
    ],
    previousAction: "서피스프로8 배터리갑자기 부풀어 오르며",
    replacements: [
      [", Face ID(얼굴 인식 로그인)", ""],
      ["등 8가지 필수 핵심 항목", "등 주요 항목"],
    ],
    facts: {
      model: "서피스 프로 8",
      symptom: "배터리 팽창·액정 들뜸과 전원 불량",
      repairAction: "배터리 교체 및 내부 세척",
      verification: "수리 후 화면·터치·충전과 무선 연결의 정상 작동을 확인했습니다.",
      description: "서피스 프로 8 배터리 팽창·액정 들뜸과 전원 불량 사례입니다. 배터리 교체와 내부 세척 후 화면·터치·충전과 무선 연결의 정상 작동을 확인했습니다.",
    },
  },
  "surface-laptop-3-microphone-no-power-not-charging-repair": {
    previousModel: "마이크로소프트 서피스랩탑3",
    previousBranch: "선릉점",
    previousSymptom: "전원이켜지지 않고 충전도 안되고 있습니다.",
    bodyFingerprint: "70444c6c670e959e642ef2aef5f42daf8495246245034d66f05c140d5cb40c1c",
    anchors: [
      "메인보드 전원부 소자 교체",
      "내부 정밀 세척",
      "충전 전류 산출 및 배터리 완충 테스트",
      "정상 작동 상태를 최종 확인했습니다",
    ],
    previousAction: "전원이켜지지 않고",
    replacements: [
      ["이후 EDL Mode(Emergency Download Mode : 긴급 복구 모드) 체크 및 펌웨어 안정성 점검을 진행했으며, ", ""],
    ],
    facts: {
      model: "서피스 랩탑 3",
      symptom: "전원과 충전 반응 없음",
      repairAction: "메인보드 전원부 소자 교체 및 내부 세척",
      verification: "재조립 후 전원·충전과 터치 작동을 확인했습니다.",
      description: "서피스 랩탑 3 전원과 충전 반응이 없었던 사례입니다. 메인보드 전원부 소자 교체와 내부 세척 후 전원·충전·터치 작동을 확인했습니다.",
    },
  },
  "lenovo-legion-70-boot-issue-repair": {
    previousModel: "레노버 태블릿 TB373",
    previousBranch: "강변점",
    previousSymptom: "갑자기 이상한 영문 문구뜨면서 전원켜지지 않음 벽돌됨",
    bodyFingerprint: "63775910040dff228b94aa40baa07a142d6d31568e506f25e6a9fd66e6f593d3",
    anchors: [
      "시스템 파티션을 완전히 초기화한 후",
      "Google Play 서비스 인스톨",
      "무한 재부팅 현상이 말끔히 해결되었고",
      "한국어 설정 및 구글 서비스 이용까지",
    ],
    previousAction: "갑자기 이상한 영문 문구뜨면서",
    replacements: [
      [" 및 아이폰 14 프로 블랙 시리즈 수리 전문", ""],
      ["Face ID 및 센서 정상 / ", ""],
    ],
    facts: {
      // Preserve the published model identifier; do not infer its generation.
      model: "레노버 태블릿 TB373",
      symptom: "오류 문구가 나타나고 부팅되지 않음",
      repairAction: "펌웨어 복구·반글화 및 Google Play 설치",
      verification: "정상 부팅, 한국어 설정과 Google Play 사용을 확인했습니다.",
      description: "레노버 태블릿 TB373 오류 문구와 부팅 불가 사례입니다. 펌웨어 복구·반글화 및 Google Play 설치 후 정상 부팅, 한국어 설정과 Google Play 사용을 확인했습니다.",
    },
  },
  "lenovo-y700-repair": {
    previousModel: "레노버 태블릿 레노버 y700 4세대",
    previousBranch: "선릉점",
    previousSymptom: "중국에서 직구로 구매한 제품 잘 사용하던중 업데이트를 잘못해서 벽돌발생됨",
    bodyFingerprint: "3ce7a88ce3694fe95086f16eb518fb94462bae01fff0153a4bb9f26cf546ee90",
    anchors: [
      "Flashing (플래싱, 펌웨어 및 운영체제 이미지 재설치 작업)",
      "부팅 직후",
      "반글화와 구글 플레이스토어 접속여부도 확인했습니다",
    ],
    previousAction: "중국에서 직구로 구매한 제품 잘 사용하던중 업데이트를 잘못해서",
    facts: {
      model: "레노버 Y700 4세대",
      symptom: "시스템 업데이트 후 부팅 불가",
      repairAction: "펌웨어 복구·반글화 및 Google Play 설치",
      verification: "정상 부팅과 반글화 설정, Google Play 접속을 확인했습니다.",
      description: "레노버 Y700 4세대 시스템 업데이트 후 부팅되지 않은 사례입니다. 펌웨어 복구·반글화 및 Google Play 설치 후 정상 부팅과 설정, Google Play 접속을 확인했습니다.",
    },
  },
  "macbook-pro-13-logic-board-water-damage-cleaning": {
    previousModel: "애플 맥북프로13인지",
    previousBranch: "강변점",
    previousSymptom: "커피숍에서 커피를 쏟아 맥북침수 키보드 안눌림 수리 의뢰",
    bodyFingerprint: "02c9a14090fa6ffb61c3c908ed377293ab79be4cc53ea6a5e656d19efb43d34c",
    anchors: [
      "메인보드 화학 세척과 키보드 잔여물 세척",
      "화학 세척 및 건조 작업을 완료",
      "화면 정상 출력, 키보드 입력, 트랙패드 반응, 충전 전류",
      "데이터 보존 상태를 정밀하게 검수",
    ],
    previousAction: "커피숍에서 커피를 쏟아 맥북침수 키보드 안눌림 수리 의뢰",
    replacements: [
      ["맥북프로13인지", "맥북프로 13인치"],
      ["Magsafe/Type-C 충전 전압", "충전 상태"],
    ],
    imageTextReplacements: [["맥북프로13인지", "맥북프로13인치"]],
    reviewedPhotoText: REVIEWED_MACBOOK_13_PHOTO_TEXT,
    facts: {
      model: "맥북 프로 13인치",
      symptom: "커피 침수 후 키보드 일부 키 입력 불량",
      repairAction: "키보드·메인보드 세척 및 건조",
      verification: "화면 출력, 키보드·트랙패드 입력, 충전과 기존 데이터 상태를 확인했습니다.",
      description: "맥북 프로 13인치 커피 침수 후 키보드 입력 불량 사례입니다. 키보드·메인보드 세척과 건조 후 화면 출력, 입력장치, 충전 및 기존 데이터 상태를 확인했습니다.",
    },
  },
  "레노버노트북-액정파손교체수리": {
    previousModel: "레노버싱크",
    previousBranch: "선릉점",
    previousSymptom: "충격 액정파손",
    bodyFingerprint: "039b4f02b0357883524e2bf80a5b82cd0f206c6104bc720b7a990ebc67f8223e",
    anchors: [
      "노트북 사이에 이어폰을 두고",
      "상판 프레임에서 고장 난 레노버 액정 패널",
      "역순으로 정밀하게 조립합니다",
      "처음 입고되었을 때의 무지개색 세로줄은",
      "찾아볼 수 없을 정도로 깨끗하고 선명한 화질을 자랑합니다",
    ],
    previousAction: "충격 액정파손",
    facts: {
      model: "레노버 노트북",
      symptom: "액정 파손과 화면 가로·세로줄",
      repairAction: "손상된 액정 패널 교체",
      verification: "패널 교체 후 화면 표시와 줄 증상 해소를 확인했습니다.",
      description: "레노버 노트북 액정 파손과 화면 가로·세로줄 사례입니다. 손상된 액정 패널 교체 후 화면 표시와 줄 증상 해소를 확인했습니다.",
    },
  },
});

export const REVIEWED_REPAIR_CASE_SLUGS = Object.freeze([
  ...Object.keys(REVIEWED_CASES),
  ...REVIEWED_IPHONE_SLUGS,
]);

const SECTION_ROLES = Object.freeze({
  접수증상과기기상태: "symptom",
  점검결과: "diagnosis",
  진행한수리작업: "repairAction",
  수리후기능확인: "verification",
});

function comparable(value) {
  return normalizeAuthoringText(value || "").toLowerCase().replace(/\s+/gu, "");
}

function evidenceText(value) {
  return normalizeAuthoringText(value || "").replace(/[*_\u0060#]/gu, "");
}

function bodyEvidence(item) {
  return evidenceText([
    typeof item?.repair_content === "string" ? item.repair_content : "",
    ...parseRepairCaseContentSections(item?.content_sections).map(
      (section) => [section.title, section.content, section.fact_summary].filter(Boolean).join(" "),
    ),
  ].filter(Boolean).join(" "));
}

function readSectionEntries(value) {
  let sections = value;
  for (let count = 0; count < 3 && typeof sections === "string"; count += 1) {
    try {
      sections = JSON.parse(sections);
    } catch {
      return [];
    }
  }
  if (sections && !Array.isArray(sections) && typeof sections === "object") {
    sections = sections.sections || sections.content_sections || Object.values(sections);
  }
  return Array.isArray(sections) ? sections : [];
}

function reviewedBodyFingerprint(item, profile) {
  const presentation = getLegacyRepairCasePresentation(item);
  const publicBody = [
    presentation.repairContent || "",
    ...parseRepairCaseContentSections(presentation.contentSections).flatMap(
      (section) => [section.title, section.content],
    ),
  ].join(" ");
  // Applying the same bounded corrections before hashing makes the public
  // clone idempotent, while any other visible body edit invalidates the review.
  const comparableBody = evidenceText(
    replaceReviewedText(publicBody, profile.replacements || []),
  );
  return createHash("sha256").update(comparableBody).digest("hex");
}

function reviewedProfile(item) {
  const profile = REVIEWED_CASES[item?.slug];
  if (!profile) return null;

  // Legacy saves do not always advance updated_at. Match the full published
  // body and observed identity as well; preserved anchor phrases are not enough.
  if (readSectionEntries(item.content_sections).some(
    (section) => section && Object.hasOwn(section, "fact_summary"),
  )) return null;
  if (comparable(getDeviceModelLabel(item)) !== comparable(profile.previousModel)) return null;
  if (comparable(item.branch) !== comparable(profile.previousBranch)) return null;
  const symptom = comparable(sanitizeRepairCaseSearchText(item.symptom || ""));
  if (![profile.previousSymptom, profile.facts.symptom].some(
    (expected) => symptom === comparable(expected),
  )) return null;

  // Later editorial changes invalidate this snapshot, even if some original
  // phrases remain in the body. No timestamp is written back to the record.
  const modifiedAt = item?.updated_at || item?.created_at;
  if (modifiedAt) {
    const modifiedMs = Date.parse(modifiedAt);
    if (!Number.isFinite(modifiedMs) || modifiedMs > REVIEWED_AT_MS) return null;
  }

  const evidence = bodyEvidence(item);
  return evidence && profile.anchors.every((anchor) => evidence.includes(evidenceText(anchor))) &&
    reviewedBodyFingerprint(item, profile) === profile.bodyFingerprint
    ? profile
    : null;
}

function authoredFacts(item) {
  const sections = readSectionEntries(item?.content_sections);
  const facts = {};
  const explicitMode = sections.some(
    (section) => section && Object.hasOwn(section, "fact_summary"),
  );
  let hasExplicitFact = false;
  let hasUnmappedExplicitFact = false;

  sections.forEach((section) => {
    if (!section || section.type === "closing") return;
    const title = comparable(section.title).replace(/[^a-z0-9가-힣]/gu, "");
    const role = Object.entries(SECTION_ROLES).find(([name]) => title.includes(name))?.[1];
    if (!role && Object.hasOwn(section, "fact_summary")) {
      hasUnmappedExplicitFact = true;
    }
    if (!role || Object.hasOwn(facts, role)) return;
    const isExplicit = Object.hasOwn(section, "fact_summary");
    hasExplicitFact ||= isExplicit;
    if (explicitMode && !isExplicit) return;
    // An explicitly cleared fact must not resurrect an old paragraph result.
    const source = isExplicit ? { content: section.fact_summary || "" } : section;
    facts[role] = normalizeAuthoringText(
      role === "verification"
        ? getRepairCaseVerificationSummary(source)
        : getRepairCaseSectionFactSummary(source),
    );
  });

  if (hasUnmappedExplicitFact ||
      (!hasExplicitFact && !Object.values(SECTION_ROLES).every((role) => facts[role]))) {
    return null;
  }

  // A partially edited fact block is authoritative too. Do not fill its
  // missing result or action with the old, reviewed success story.
  return {
    model: getDeviceModelLabel(item),
    symptom: Object.hasOwn(facts, "symptom")
      ? facts.symptom
      : normalizeAuthoringText(item?.symptom),
    diagnosis: facts.diagnosis || "",
    repairAction: facts.repairAction || "",
    verification: facts.verification || "",
  };
}

function changedManualAction(item, profile) {
  const label = normalizeAuthoringText(item?.seo_keyword);
  if (!label || comparable(label) === comparable(profile.facts.repairAction)) return "";
  const draft = {
    branch: item?.branch,
    device: item?.device,
    model: item?.model,
  };
  const action = buildRepairCaseActionLabel({ ...draft, repairLabel: label });
  const previousAction = buildRepairCaseActionLabel({
    ...draft,
    repairLabel: profile.previousAction,
  });
  return comparable(action) === comparable(previousAction) ? "" : label;
}

function withDescription(item, facts) {
  return {
    ...facts,
    description: buildRepairCaseSearchSummary({
      branch: item?.branch,
      device: item?.device,
      model: item?.model,
      symptom: facts.symptom,
      repairAction: facts.repairAction,
      verification: facts.verification,
    }),
    source: "authored",
    reviewed: false,
  };
}

/**
 * Facts used by the public summary, metadata and structured data.
 * Unreviewed cases stay on the existing rendering path.
 */
export function getRepairCasePublicFacts(item) {
  if (!item || !REVIEWED_CASES[item.slug]) return getReviewedIphoneFacts(item);
  const authored = authoredFacts(item);
  if (authored) return withDescription(item, authored);

  const profile = reviewedProfile(item);
  if (!profile) return null;
  const manualAction = changedManualAction(item, profile);
  if (manualAction) {
    return withDescription(item, {
      model: getDeviceModelLabel(item),
      symptom: normalizeAuthoringText(item.symptom),
      diagnosis: "",
      repairAction: manualAction,
      verification: "",
    });
  }

  return {
    ...profile.facts,
    diagnosis: "",
    description: normalizeAuthoringText(
      [item.branch, profile.facts.description].filter(Boolean).join(" "),
    ),
    source: "reviewed",
    reviewed: true,
    reviewedAt: REPAIR_CASE_EVIDENCE_REVIEWED_AT,
    reviewedAtIso: REVIEWED_AT_ISO,
  };
}

function replaceReviewedText(value, replacements) {
  return replacements.reduce(
    (text, [source, replacement]) => text.replaceAll(source, replacement),
    value,
  );
}

/** Correct only reviewed photo text; preserve cached rows and image identity. */
export function applyRepairCasePublicImagePresentation(item, images, formatters = {}) {
  const profile = reviewedProfile(item);
  const replacements = profile?.imageTextReplacements;
  if (!replacements?.length || !Array.isArray(images)) return images;

  const corrected = images.map((image, index) => {
    let result = image;
    for (const field of ["alt_text", "description"]) {
      if (typeof image?.[field] !== "string") continue;
      const text = replaceReviewedText(image[field], replacements);
      if (text !== image[field]) result = { ...result, [field]: text };
    }
    // Replaced or reordered photos always invalidate this visual review.
    // Text must match the raw value or the explicit public-display mode below.
    const photo = profile.reviewedPhotoText?.details[index];
    if (!photo || result?.image_url !== photo.image_url) return result;

    const matchesRawText = result.alt_text === photo.before.alt_text &&
      result.description === photo.before.description;
    // Two observed legacy ALTs lose adjacent words in the existing page
    // formatter. For those rows only, match both exact public display values.
    // An edit that formats to the same display text is intentionally equivalent;
    // this branch does not claim to protect invisible raw-text differences.
    const matchesPublishedText = photo.matchPublishedText === true &&
      typeof result.alt_text === "string" &&
      typeof result.description === "string" &&
      typeof formatters?.formatAlt === "function" &&
      typeof formatters?.formatCaption === "function" &&
      formatters.formatAlt(result.alt_text) === photo.before.alt_text &&
      formatters.formatCaption(result.description) === photo.before.description;
    if (matchesRawText || matchesPublishedText) {
      result = { ...result, ...photo.after };
    }
    return result;
  });
  return corrected.every((image, index) => image === images[index]) ? images : corrected;
}

function replaceSectionText(value, replacements, depth = 0) {
  if (typeof value === "string") {
    if (depth < 3) {
      try {
        const parsed = JSON.parse(value);
        if (parsed && (typeof parsed === "object" || typeof parsed === "string")) {
          const corrected = replaceSectionText(parsed, replacements, depth + 1);
          return corrected === parsed ? value : JSON.stringify(corrected);
        }
      } catch {
        // Plain paragraph text is not JSON.
      }
    }
    return replaceReviewedText(value, replacements);
  }
  if (!value || typeof value !== "object") return value;

  const entries = Object.entries(value).map(([key, entry]) => {
    const corrected = typeof entry === "object" || ["title", "content"].includes(key)
      ? replaceSectionText(entry, replacements, depth)
      : entry;
    return [key, corrected];
  });
  if (entries.every(([key, entry]) => value[key] === entry)) return value;
  return Array.isArray(value) ? entries.map(([, entry]) => entry) : Object.fromEntries(entries);
}

/**
 * Prepare a public-only view without changing the stored record.
 * A row without its supporting body is deliberately left unchanged.
 */
export function applyRepairCasePublicPresentation(item) {
  // Keep the iPhone source fields intact for the exact editorial snapshot.
  // Its display values are supplied by getRepairCasePublicFacts at render time.
  if (!item || !REVIEWED_CASES[item.slug]) return item;
  const profile = reviewedProfile(item);
  if (!profile && !getRepairCasePublicFacts(item)) return item;
  const replacements = profile?.replacements || [];
  let result = item;

  if (replacements.length) {
    const repairContent = typeof item.repair_content === "string"
      ? replaceReviewedText(item.repair_content, replacements)
      : item.repair_content;
    const contentSections = replaceSectionText(item.content_sections, replacements);
    if (repairContent !== item.repair_content || contentSections !== item.content_sections) {
      result = { ...item, repair_content: repairContent, content_sections: contentSections };
    }
  }

  if (profile?.imageTextReplacements?.length && typeof result.alt_text === "string") {
    const altText = replaceReviewedText(result.alt_text, profile.imageTextReplacements);
    if (altText !== result.alt_text) result = { ...result, alt_text: altText };
  }
  const hero = profile?.reviewedPhotoText?.hero;
  if (hero && result.image_url === hero.image_url &&
      result.alt_text === hero.before.alt_text) {
    result = { ...result, alt_text: hero.after.alt_text };
  }

  const facts = getRepairCasePublicFacts(result);
  if (facts &&
      (result.seo_keyword !== facts.repairAction || result.symptom !== facts.symptom)) {
    result = { ...result, seo_keyword: facts.repairAction, symptom: facts.symptom };
  }
  return result;
}
