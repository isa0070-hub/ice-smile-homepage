import { unstable_cache } from "next/cache";
import { buildAssistantCaseIndex } from "@/lib/assistantCaseIndex";
import { PUBLIC_REPAIR_CASES_CACHE_TAG } from "@/lib/publicRepairCaseData";
import { supabase } from "@/lib/supabase";

// Match the public archive's anonymous read policy and publication criteria.
// Admin edits/deletes already invalidate this tag. Cache only the compact index.
const getIndex = unstable_cache(async () => {
  const { data, error } = await supabase.from("repair_cases")
    .select("slug,branch,device,model,symptom,title")
    .not("slug", "is", null)
    .neq("slug", "")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1000)
    .abortSignal(AbortSignal.timeout(4500));
  if (error || !Array.isArray(data)) throw new Error("수리사례 조회 실패");
  return buildAssistantCaseIndex(data);
}, ["assistant-case-index-v1"], { tags: [PUBLIC_REPAIR_CASES_CACHE_TAG], revalidate: 300 });

const headers = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" };

// A single fixed GET. Never consume query parameters, forms, or customer text.
export async function GET() {
  try {
    return Response.json({ cases: await getIndex() }, { headers });
  } catch {
    return Response.json({ cases: [] }, { headers, status: 503 });
  }
}
