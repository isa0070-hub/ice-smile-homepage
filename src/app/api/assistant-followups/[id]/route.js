import { getAsyncFollowup } from "@/lib/assistantAsyncServer";
import { formatAssistantReply } from "@/lib/assistantPoliteReply";
import { privateRecheckAdvice } from "@/lib/assistantRecheckTiming";
export const runtime="nodejs";export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex"};
export async function GET(request,{params}) {
  const {id}=await params;
  const auth=request.headers.get("authorization")||"";
  const token=auth.startsWith("Bearer ")?auth.slice(7):"";
  try {
    const ticket=await getAsyncFollowup(id,token);
    if(!ticket)return Response.json({ok:false,error:"접근 권한이 없거나 만료된 문의입니다."},{status:404,headers});
    return Response.json({ok:true,ticket:{id:ticket.id,status:ticket.status,branch:ticket.branch,
      device:ticket.device,model:ticket.model,question:ticket.question,answer:ticket.status==="answered" ? formatAssistantReply(ticket.answer) || null : null,
      recheckAdvice:ticket.status==="pending" ? privateRecheckAdvice(ticket.branch,ticket.created_at) : null,
      answeredAt:ticket.answered_at||null,createdAt:ticket.created_at,expiresAt:ticket.expires_at,
      notification:ticket.notification_state}},{headers});
  }catch{return Response.json({ok:false,error:"답변 상태를 불러오지 못했습니다."},{status:503,headers});}
}
