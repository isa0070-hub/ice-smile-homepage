// Dedicated owner bot endpoint; the original online inquiry bot remains untouched.
import { createOwnerBotHandler } from './core.mjs';

Deno.serve(createOwnerBotHandler({
  env: {
    AI_DESK_OWNER_BOT_ENABLED: Deno.env.get('AI_DESK_OWNER_BOT_ENABLED'),
    AI_DESK_OWNER_BOT_TOKEN: Deno.env.get('AI_DESK_OWNER_BOT_TOKEN'),
    AI_DESK_OWNER_WEBHOOK_SECRET: Deno.env.get('AI_DESK_OWNER_WEBHOOK_SECRET'),
    AI_DESK_OWNER_TELEGRAM_USER_ID: Deno.env.get('AI_DESK_OWNER_TELEGRAM_USER_ID'),
  },
}));
