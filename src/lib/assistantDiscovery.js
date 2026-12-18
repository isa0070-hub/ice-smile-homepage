import { ASSISTANT_EMAIL } from "./assistantContact.js";
import { ORGANIZATION_ID, branchSlugs, getBranchSeoByName } from "./branchSeo.js";
import { getPublicRepairCasePath, isPublicRepairCaseSlug } from "./publicRepairCases.js";
import { getRepairService, getRepairServiceSlugs } from "./repairServices.js";
import { INQUIRY_MEMO_MAX_LENGTH } from "./inquiryReply.js";
import { getLegacyRepairCaseTitle } from "./legacyRepairCasePresentation.js";

export const ASSISTANT_SITE_URL = "https://www.ismileagain.co.kr";
export const ASSISTANT_DESK_URL = `${ASSISTANT_SITE_URL}/assistant`;
export const ASSISTANT_GUIDE_URL = `${ASSISTANT_DESK_URL}/guide.json`;
const SERVICE_SLUGS = new Set(getRepairServiceSlugs());

// These identifiers refer only to public business pages, never customer text.
export function normalizeAssistantReferenceRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { kind, slug } = value;
  if (kind === "repair_case" && isPublicRepairCaseSlug(slug)) return { kind, slug };
  if (kind === "repair_service" && typeof slug === "string" && SERVICE_SLUGS.has(slug)) return { kind, slug };
  return null;
}

export function assistantReferenceFromQuery(query) {
  if (!query || typeof query !== "object" || Array.isArray(query)) return null;
  const hasCase = Object.hasOwn(query, "case");
  const hasService = Object.hasOwn(query, "service");
  if (hasCase === hasService) return null;
  return normalizeAssistantReferenceRequest({
    kind: hasCase ? "repair_case" : "repair_service",
    slug: hasCase ? query.case : query.service,
  });
}

export function getAssistantDiscovery(input) {
  const reference = normalizeAssistantReferenceRequest(input);
  if (!reference) return null;
  const path = reference.kind === "repair_case"
    ? getPublicRepairCasePath(reference.slug)
    : `/repair-services/${reference.slug}`;
  const parameters = new URLSearchParams({ entry: reference.kind });
  parameters.set(reference.kind === "repair_case" ? "case" : "service", reference.slug);
  if (branchSlugs.includes(input.branchSlug)) parameters.set("branch", input.branchSlug);
  const href = `/assistant?${parameters.toString()}#agent-inquiry`;
  return { ...reference, path, canonical: `${ASSISTANT_SITE_URL}${path}`, href, url: `${ASSISTANT_SITE_URL}${href}` };
}

export function getAssistantDiscoveryPage(input) {
  const link = getAssistantDiscovery(input);
  if (!link) return null;
  return {
    "@type": "WebPage",
    "@id": link.canonical,
    url: link.canonical,
    mainEntity: { "@id": `${link.canonical}#${link.kind === "repair_case" ? "article" : "service"}` },
    relatedLink: [link.url, ASSISTANT_GUIDE_URL],
    publisher: {
      "@type": "Organization",
      "@id": ORGANIZATION_ID,
      name: "아이스마일어게인",
      contactPoint: {
        "@type": "ContactPoint",
        "@id": `${ASSISTANT_DESK_URL}#contact`,
        name: "AI Desk",
        contactType: "repair inquiries from customers and AI assistants",
        url: `${ASSISTANT_DESK_URL}#agent-inquiry`,
        email: ASSISTANT_EMAIL,
        description: "AI Desk provides deterministic public repair guidance without live quotes or stock, with customer-authorized staff inquiry and private website recheck. Generative chat is available only if explicitly enabled.",
      },
    },
  };
}

// The caller supplies the existing public case reader. A syntactically valid
// slug alone is not enough to claim that a reference page exists.
export async function resolveAssistantReference(request, readPublicCase) {
  const normalized = normalizeAssistantReferenceRequest(request);
  if (!normalized) return null;
  const link = getAssistantDiscovery(normalized);
  if (normalized.kind === "repair_service") {
    return { ...normalized, href: link.path, url: link.canonical, label: getRepairService(normalized.slug).name, branchSlug: "" };
  }
  const item = await readPublicCase(normalized.slug);
  if (!item || item.slug !== normalized.slug || !isPublicRepairCaseSlug(item.slug)) return null;
  const displayTitle = getLegacyRepairCaseTitle(item.slug, item.title) || item.title;
  const title = typeof displayTitle === "string" ? displayTitle.replace(/\s+/g, " ").trim() : "";
  return {
    ...normalized,
    href: link.path,
    url: link.canonical,
    label: title ? Array.from(title).slice(0, 140).join("") : "Repair case reference",
    branchSlug: getBranchSeoByName(item.branch)?.slug || "",
  };
}

export function appendAssistantReferenceMemo(memo, reference) {
  const normalized = normalizeAssistantReferenceRequest(reference);
  if (!normalized || typeof memo !== "string") return null;
  // Store a readable IRI rather than a percent-expanded Korean path. The
  // path is reconstructed from validated identifiers, not a submitted URL.
  const path = normalized.kind === "repair_case"
    ? `/repair-cases/${normalized.slug}` : `/repair-services/${normalized.slug}`;
  const note = `Reference supplied with inquiry (not proof of referral): ${ASSISTANT_SITE_URL}${path}\nReference only; it does not establish this device's diagnosis, quote or availability.`;
  const combined = `${memo}\n\n${note}`;
  return combined.length <= INQUIRY_MEMO_MAX_LENGTH ? combined : null;
}
