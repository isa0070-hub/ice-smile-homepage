import { assistantChat } from "@/lib/assistantChatServer";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request, { params }) { return assistantChat.send(request, (await params).id); }
