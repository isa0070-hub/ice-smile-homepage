import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { publicRateRows, rateTable } from "@/lib/assistantRateActions";

export const dynamic = "force-dynamic";
const headers = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" };

// Never accept a user's model, branch, symptoms or lookup key. Each browser
// filters the same allowlisted, approved, unexpired reference rows locally.
export async function GET() {
  try {
    const { data, error } = await supabaseAdmin.from(rateTable)
      .select("live").not("live","is",null).abortSignal(AbortSignal.timeout(4500));
    if (!error && Array.isArray(data)) return Response.json({ rates: publicRateRows(data) }, { headers });
  } catch { /* no inferred fallback prices */ }
  return Response.json({ rates: [] }, { status:503, headers });
}
