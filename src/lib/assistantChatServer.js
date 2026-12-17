import "server-only";
import { createAssistantChatHandlers } from "./assistantChat.js";
import { ASSISTANT_CHAT_POLICY, buildAssistantChatKnowledge } from "./assistantChatKnowledge.js";
import { resolveAssistantReference } from "./assistantDiscovery.js";

// These imports are lazy so a disabled chat feature does not require new tables,
// a model connection or a database round trip just to render the public website.
async function store(action, payload) {
  const { supabaseAdmin } = await import("./supabaseAdmin.js");
  const { data, error } = await supabaseAdmin.rpc("assistant_chat_operation", { p_action: action, p_payload: payload });
  if (error) throw new Error("Chat storage unavailable.");
  if (action === "complete" && data?.ok === true && typeof payload?.jobId === "string") {
    // The AI reply is already durably saved. A Telegram outage cannot undo it.
    // Send category-only operational metadata, never raw conversation content.
    try {
      const { notifyOwnerBotChatDigest } = await import("./assistantOwnerBotNotify.js");
      await notifyOwnerBotChatDigest(payload.jobId);
    } catch {
      // Invariants: no customer-facing failure and no unsafe retries.
    }
  }
  return data;
}

export const assistantChat = createAssistantChatHandlers({
  store,
  resolveReference: async (value) => {
    const { getPublicRepairCaseBySlug } = await import("./publicRepairCaseData.js");
    return resolveAssistantReference(value, getPublicRepairCaseBySlug);
  },
  buildKnowledge: buildAssistantChatKnowledge,
  policy: ASSISTANT_CHAT_POLICY,
});
