import "server-only";

import { unstable_cache } from "next/cache";
import { supabase } from "@/lib/supabase";
import { applyRepairCasePublicPresentation } from "./repairCasePublicFacts.js";
import { REPAIR_CASE_FAMILY_TERMS } from "./repairCaseRelations.js";
import { REVIEWED_CASE_CORRECTION_SLUGS } from "./reviewedRepairCaseCorrections.js";

export const PUBLIC_REPAIR_CASES_CACHE_TAG = "public-repair-cases";

const RELATED_FILTER_FIELDS = new Set(["device", "category", "branch"]);

function databaseError(context, error) {
  console.error(`${context}:`, error);
  throw new Error("수리사례 자료를 불러오지 못했습니다.");
}

const getCachedRepairCaseBySlug = unstable_cache(
  async (slug) => {
    const { data, error } = await supabase
      .from("repair_cases")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      databaseError("repair case detail error", error);
    }

    return data;
  },
  ["public-repair-case-by-slug"],
  {
    revalidate: 3600,
    tags: [PUBLIC_REPAIR_CASES_CACHE_TAG],
  },
);

const getCachedRepairCaseImages = unstable_cache(
  async (repairCaseId) => {
    const { data, error } = await supabase
      .from("repair_case_images")
      .select("id,image_url,alt_text,description,sort_order")
      .eq("repair_case_id", repairCaseId)
      .order("sort_order", { ascending: true });

    if (error) {
      databaseError("repair case images error", error);
    }

    return data || [];
  },
  ["public-repair-case-images"],
  {
    revalidate: 3600,
    tags: [PUBLIC_REPAIR_CASES_CACHE_TAG],
  },
);

const getCachedRelatedRepairCaseRows = unstable_cache(
  async (field, value, excludedId) => {
    if (!RELATED_FILTER_FIELDS.has(field)) {
      throw new Error("지원하지 않는 수리사례 연관 조건입니다.");
    }

    const { data, error } = await supabase
      .from("repair_cases")
      // At most four rows: include the body and optional modification date so
      // reviewed facts are never applied on a slug alone or after a later edit.
      .select("*")
      .eq(field, value)
      .neq("id", excludedId)
      .order("created_at", { ascending: false })
      .limit(4);

    if (error) {
      databaseError("related repair cases error", error);
    }

    return data || [];
  },
  ["public-related-repair-case-rows"],
  {
    revalidate: 3600,
    tags: [PUBLIC_REPAIR_CASES_CACHE_TAG],
  },
);

const getCachedFamilyRepairCaseRows = unstable_cache(
  async (family, excludedId) => {
    const terms = REPAIR_CASE_FAMILY_TERMS[family];
    if (!terms) return [];
    const filters = terms.flatMap((term) => [
      `device.ilike.%${term}%`,
      `model.ilike.%${term}%`,
    ]).join(",");
    const { data, error } = await supabase
      .from("repair_cases")
      .select("*")
      .or(filters)
      .neq("id", excludedId)
      .order("created_at", { ascending: false })
      .limit(12);
    if (error) databaseError("related product family cases error", error);
    return data || [];
  },
  ["public-related-product-family-cases"],
  { revalidate: 3600, tags: [PUBLIC_REPAIR_CASES_CACHE_TAG] },
);

export async function getPublicFamilyRepairCaseRows(family, excludedId) {
  if (!Object.hasOwn(REPAIR_CASE_FAMILY_TERMS, family || "")) return [];
  const items = await getCachedFamilyRepairCaseRows(family, excludedId);
  return items.map(applyRepairCasePublicPresentation);
}

export async function getPublicRepairCaseBySlug(slug) {
  const normalizedSlug = String(slug || "").trim();

  if (!normalizedSlug) return null;
  const item = await getCachedRepairCaseBySlug(normalizedSlug);
  return applyRepairCasePublicPresentation(item);
}

// Lists keep their small queries. Only the two observed corrections need the
// supporting body; use the same cached record and guards as the detail page.
export async function preparePublicRepairCaseCards(items) {
  return Promise.all((items || []).map(async (item) => {
    if (!REVIEWED_CASE_CORRECTION_SLUGS.includes(item?.slug)) return item;
    if (Object.hasOwn(item, "repair_content") && Object.hasOwn(item, "content_sections")) {
      return applyRepairCasePublicPresentation(item);
    }
    try {
      const record = await getCachedRepairCaseBySlug(item.slug);
      return record ? applyRepairCasePublicPresentation(record) : item;
    } catch {
      // A temporary detail-read failure must not remove a working list link.
      return item;
    }
  }));
}

export async function getPublicRepairCaseImages(repairCaseId) {
  if (repairCaseId === null || repairCaseId === undefined) return [];
  return getCachedRepairCaseImages(repairCaseId);
}

export async function getPublicRelatedRepairCaseRows(
  field,
  value,
  excludedId,
) {
  const normalizedValue = String(value || "").trim();

  if (!normalizedValue) return [];
  const items = await getCachedRelatedRepairCaseRows(field, normalizedValue, excludedId);
  return items.map(applyRepairCasePublicPresentation);
}
