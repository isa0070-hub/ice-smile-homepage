import { adminErrorResponse, adminSuccessResponse, requireAdminRequest } from "@/lib/adminApi";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminColumns, planRateAction, rateTable, validateRateAction } from "@/lib/assistantRateActions";

export const dynamic = "force-dynamic";

const unavailable = () => adminErrorResponse("저장소 응답을 확인할 수 없습니다. 새로고침 후 상태를 확인해 주세요.", 503);
const stale = () => adminErrorResponse("항목이 변경되었습니다. 새로고침 후 다시 확인해 주세요.", 409);

export async function GET(request) {
  const denied = requireAdminRequest(request);
  if (denied) return denied;
  try {
    const { data, error, count } = await supabaseAdmin.from(rateTable)
      .select(adminColumns, {count:"exact"}).order("updated_at", {ascending:false});
    if (error || !Array.isArray(data) || count !== data.length) return unavailable();
    return adminSuccessResponse({rows:data});
  } catch { return unavailable(); }
}

export async function POST(request) {
  const denied = requireAdminRequest(request, { requireSameOrigin: true });
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    return adminErrorResponse("JSON 요청이 필요합니다.", 415);
  if (Number(request.headers.get("content-length")) > 4096)
    return adminErrorResponse("요청이 너무 큽니다.", 413);
  const body = await request.json().catch(() => null);
  const input = validateRateAction(body);
  if (input.error) return adminErrorResponse(input.error, input.status);
  try {
    let row = null;
    if (!input.create) {
      const {data,error} = await supabaseAdmin.from(rateTable).select(adminColumns)
        .eq("id",input.id).eq("revision",input.revision).maybeSingle();
      if (error) return unavailable();
      if (!data) return stale();
      row = data;
    }
    const plan = planRateAction(body, row);
    if (plan.error) return adminErrorResponse(plan.error, plan.status);
    const table = supabaseAdmin.from(rateTable);
    const mutation = input.create ? table.insert(plan.patch) :
      table.update(plan.patch).eq("id",input.id).eq("revision",input.revision);
    const {data,error} = await mutation.select(adminColumns).maybeSingle();
    if (error?.code === "23505") return adminErrorResponse("같은 지점·제품·작업 항목이 있습니다. 기존 항목을 확인해 주세요.",409);
    if (error) return unavailable();
    return data ? adminSuccessResponse({ row:data }) : stale();
  } catch { return unavailable(); }
}
