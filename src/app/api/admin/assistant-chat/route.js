import { assistantChatAdmin } from "@/lib/assistantChatAdminServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  return assistantChatAdmin.overview(request);
}
