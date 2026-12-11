import { getComputerCaseKind } from "./repairServiceCases.js";

// Closed vocabulary: these values, never caller-supplied filter syntax, are
// used to retrieve a bounded set of public cases in the same product family.
export const REPAIR_CASE_FAMILY_TERMS = Object.freeze({
  iphone: ["아이폰", "iphone"],
  ipad: ["아이패드", "ipad"],
  macbook: ["맥북", "macbook"],
  "apple-watch": ["애플워치", "apple watch"],
  imac: ["아이맥", "imac"],
  surface: ["서피스", "surface"],
  lenovo: ["레노버", "lenovo", "thinkpad", "씽크패드"],
});

function normalized(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
}

function familyIn(value) {
  const text = normalized(value);
  const matches = Object.entries(REPAIR_CASE_FAMILY_TERMS)
    .filter(([, terms]) => terms.some((term) => text.includes(normalized(term))))
    .map(([family]) => family);
  return matches.length === 1 ? matches[0] : null;
}

export function getRepairCaseProductFamily(item) {
  const identity = [item?.device, item?.model].filter(Boolean).join(" ");
  // A title can mention another device for comparison. Prefer recorded identity.
  return familyIn(identity) || (!identity.trim() ? familyIn(item?.title) : null);
}

const symptomPatterns = [
  /침수|water|liquid/iu,
  /배터리|battery|스웰링|팽창/iu,
  /액정|디스플레이|화면|screen|display/iu,
  /키보드|keyboard/iu,
  /충전|charging/iu,
  /전원|power|부팅|boot/iu,
];

function symptoms(item) {
  const text = [item?.symptom, item?.seo_keyword].filter(Boolean).join(" ");
  return symptomPatterns.map((pattern) => pattern.test(text));
}

function rank(item, candidate) {
  const family = getRepairCaseProductFamily(item);
  const sameFamily = Boolean(family && family === getRepairCaseProductFamily(candidate));
  const kind = getComputerCaseKind(item);
  const candidateKind = getComputerCaseKind(candidate);
  const differentKind = kind && candidateKind && kind !== candidateKind;
  const model = normalized(item?.model || item?.device);
  const candidateModel = normalized(candidate?.model || candidate?.device);
  const modelMatches = Boolean(model && model === candidateModel);
  const sourceSymptoms = symptoms(item);
  const candidateSymptoms = symptoms(candidate);
  const symptomMatches = sourceSymptoms.some((matched, index) => matched && candidateSymptoms[index]);
  return [
    sameFamily ? 0 : 1,
    sameFamily && differentKind ? 1 : 0,
    sameFamily && modelMatches ? 0 : 1,
    sameFamily && symptomMatches ? 0 : 1,
    item?.branch && item.branch === candidate?.branch ? 0 : 1,
    item?.category && item.category === candidate?.category ? 0 : 1,
  ];
}

export function compareRelatedRepairCases(item, left, right) {
  const leftRank = rank(item, left);
  const rightRank = rank(item, right);
  for (let index = 0; index < leftRank.length; index += 1) {
    if (leftRank[index] !== rightRank[index]) return leftRank[index] - rightRank[index];
  }
  const time = (candidate) => Date.parse(candidate?.created_at || "") || 0;
  return time(right) - time(left) || String(left?.id || "").localeCompare(String(right?.id || ""));
}
