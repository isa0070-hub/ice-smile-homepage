import { ownerReviewHttp } from "@/lib/assistantOwnerReviewRoute";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request,{params}){return ownerReviewHttp.customerRead(request,(await params).id);}
