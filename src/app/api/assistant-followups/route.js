import { validateAsyncTicket } from "@/lib/assistantAsyncProtocol";
import { createAsyncFollowup, notifyAsyncFollowup } from "@/lib/assistantAsyncServer";
import { isSameOriginRequest } from "@/lib/adminSession";
import { consumeInquiryIpRateLimit,consumeInquiryGlobalRateLimit,consumeInquiryDistributedRateLimit } from "@/lib/onlineInquiries";
import { privateRecheckAdvice } from "@/lib/assistantRecheckTiming";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const noStore={"Cache-Control":"private, no-store, max-age=0","X-Robots-Tag":"noindex","Referrer-Policy":"no-referrer"};
const reply=(body,status=200)=>Response.json(body,{status,headers:noStore});
export async function POST(request) {
  if(!isSameOriginRequest(request))return reply({ok:false,error:"허용되지 않은 요청입니다."},403);
  if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false,error:"JSON 형식이 필요합니다."},415);
  if(Number(request.headers.get("content-length")||0)>5000)return reply({ok:false,error:"입력 크기 제한을 초과했습니다."},413);
  let limit;
  try {limit=consumeInquiryIpRateLimit(request);}catch{return reply({ok:false,error:"접수 보호 설정을 확인할 수 없습니다."},503);}
  if(!limit.allowed)return reply({ok:false,error:"잠시 후 다시 문의해 주세요."},429);
  let json;
  try {const input=await request.text();if(input.length>5000)return reply({ok:false,error:"입력이 너무 깁니다."},413);json=JSON.parse(input);}
  catch{return reply({ok:false,error:"잘못된 요청입니다."},400);}
  const checked=validateAsyncTicket(json);
  if(checked.error)return reply({ok:false,error:checked.error},400);
  const g=consumeInquiryGlobalRateLimit(); if(!g.allowed)return reply({ok:false,error:"잠시 후 다시 문의해 주세요."},429);
  try {const d=await consumeInquiryDistributedRateLimit(request);if(!d.allowed)return reply({ok:false,error:"잠시 후 다시 문의해 주세요."},429);}
  catch{return reply({ok:false,error:"접수를 보호하는 동안 오류가 발생했습니다."},503);}
  try {
    const {ticket,inserted}=await createAsyncFollowup(checked.value);
    const notification=inserted?await notifyAsyncFollowup(ticket.id):"previously_requested";
    return reply({ok:true,id:ticket.id,createdAt:ticket.created_at,expiresAt:ticket.expires_at,inserted,notification,
      recheckAdvice:inserted ? privateRecheckAdvice(checked.value.branch,ticket.created_at) : "이전에 접수한 문의입니다. 아래에서 현재 답변을 확인해 주세요."},inserted?201:200);
  }catch{return reply({ok:false,error:"접수를 저장하지 못했습니다."},503);}
}
