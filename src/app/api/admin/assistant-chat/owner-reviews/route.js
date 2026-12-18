import { ownerReviewHttp } from "@/lib/assistantOwnerReviewRoute";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request){return ownerReviewHttp.adminList(request);}
export async function POST(request){return ownerReviewHttp.adminReply(request);}
