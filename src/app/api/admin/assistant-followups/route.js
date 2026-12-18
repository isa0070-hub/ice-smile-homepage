import { requireAdminRequest,adminErrorResponse,adminSuccessResponse } from "@/lib/adminApi";
import { listOwnerFollowups,answerOwnerFollowup } from "@/lib/assistantAsyncServer";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(request){
 const denied=requireAdminRequest(request);if(denied)return denied;
 try{return adminSuccessResponse({items:await listOwnerFollowups()});}
 catch{return adminErrorResponse("담당자 확인 요청을 조회할 수 없습니다.",503);}
}
export async function POST(request){
 const denied=requireAdminRequest(request,{requireSameOrigin:true});if(denied)return denied;
 let payload;
 try{payload=await request.json();}catch{return adminErrorResponse("요청을 확인해 주세요.",400);}
 if(!payload || typeof payload!=="object" || Array.isArray(payload) ||
    Object.keys(payload).sort().join(",")!=="answer,id")return adminErrorResponse("입력값을 확인해 주세요.",400);
 try{
   const saved=await answerOwnerFollowup(payload.id,payload.answer);
   return saved?adminSuccessResponse({answered:true}):adminErrorResponse("이미 답변됐거나 만료된 문의입니다.",409);
 }catch{return adminErrorResponse("답변을 저장할 수 없습니다.",503);}
}
