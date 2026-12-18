import { assistantChatAdmin } from "@/lib/assistantChatAdminServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { id } = await context.params;
  return assistantChatAdmin.read(request, id);
}
