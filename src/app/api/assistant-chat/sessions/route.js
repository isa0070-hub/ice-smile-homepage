import { assistantChat } from "@/lib/assistantChatServer";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request) { return assistantChat.create(request); }
