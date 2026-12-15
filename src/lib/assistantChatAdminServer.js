import "server-only";
import { requireAdminRequest } from "./adminApi.js";
import { createAssistantChatAdminHandlers } from "./assistantChatAdmin.js";

async function store(action, payload) {
  const { supabaseAdmin } = await import("./supabaseAdmin.js");
  const { data, error } = await supabaseAdmin.rpc("assistant_chat_admin", {
    p_action: action,
    p_payload: payload,
  });
  if (error) {
    const failure = new Error("Chat administration storage unavailable.");
    if (["PGRST202", "42883"].includes(error.code)) failure.code = "CHAT_ADMIN_NOT_CONFIGURED";
    throw failure;
  }
  return data;
}

// Auth is checked before loading a privileged database client or reading data.
// Reading saved conversations also works while new customer chat is paused.
export const assistantChatAdmin = createAssistantChatAdminHandlers({
  authorize: requireAdminRequest,
  store,
});
