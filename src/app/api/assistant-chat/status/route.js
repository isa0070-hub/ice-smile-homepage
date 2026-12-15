import { assistantChat } from "@/lib/assistantChatServer";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request) { return assistantChat.status(request); }
