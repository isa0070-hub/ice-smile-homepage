import { createAsyncFollowup, notifyAsyncFollowup } from "@/lib/assistantAsyncServer";
import { validateAsyncTicket } from "@/lib/assistantAsyncProtocol";
import { requireAdminRequest, adminErrorResponse, adminSuccessResponse } from "@/lib/adminApi";
export const runtime="nodejs";
export const dynamic="force-dynamic";

// Owner-authorized, Preview-only synthetic end-to-end verification.
// Every field except idempotency values is fixed. Never uses customer PII.
export async function POST(request) {
  const denied=requireAdminRequest(request,{requireSameOrigin:true});
  if(denied)return denied;
  if(process.env.VERCEL_ENV!=="preview")return adminErrorResponse("미리보기 관리자 전용 검사입니다.",404);
  if(Number(request.headers.get("content-length")||0)>300)return adminErrorResponse("요청 크기가 너무 큽니다.",413);
  let data;
  try{
    const raw=await request.text();
    if(raw.length>300)return adminErrorResponse("요청 크기가 너무 큽니다.",413);
    data=JSON.parse(raw);
  }catch{return adminErrorResponse("요청 형식을 확인해 주세요.",400);}
  if(!data||typeof data!=="object"||Array.isArray(data)||
    Object.keys(data).sort().join(",")!=="accessToken,requestId"){
    return adminErrorResponse("관리자 테스트 확인값이 올바르지 않습니다.",400);
  }
  const payload={
    requestId:data.requestId,accessToken:data.accessToken,
    actor:"self",branch:"seolleung",device:"iPhone",model:"15 Pro",
    question:"[AI Desk 내부 왕복 검증] 아이폰 15 Pro 액정 파손의 정확한 비용과 재고는 아직 미확인입니다. 사장님의 테스트 답변을 요청합니다. 실제 고객 문의나 수리 예약이 아닙니다.",
    privacyConsent:true,telegramConsent:true,website:"",
  };
  const validation=validateAsyncTicket(payload);
  if(validation.error)return adminErrorResponse("검증용 비공개 확인값이 올바르지 않습니다.",400);
  try{
    const {ticket,inserted}=await createAsyncFollowup(validation.value);
    const telegramNotification=inserted?await notifyAsyncFollowup(ticket.id):"previously_requested";
    return adminSuccessResponse({
      id:ticket.id,expiresAt:ticket.expires_at,telegramNotification,inserted,
      staffReviewOnly:true,
    },inserted?201:200);
  }catch{return adminErrorResponse("내부 검증 접수 처리에 실패했습니다.",503);}
}
