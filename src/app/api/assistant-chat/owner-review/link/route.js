import { ownerReviewHttp } from "@/lib/assistantOwnerReviewRoute";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request){return ownerReviewHttp.link(request);}
