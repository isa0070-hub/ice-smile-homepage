// Independent owner-only AI Desk bot. Does not change the legacy inquiry bot.
import { createOwnerBotHandler } from './core.mjs';
import { makeOwnerBotBridge } from './bridge.mjs';

const env={
  AI_DESK_OWNER_BOT_ENABLED: Deno.env.get('AI_DESK_OWNER_BOT_ENABLED'),
  AI_DESK_OWNER_BOT_TOKEN: Deno.env.get('AI_DESK_OWNER_BOT_TOKEN'),
  AI_DESK_OWNER_WEBHOOK_SECRET: Deno.env.get('AI_DESK_OWNER_WEBHOOK_SECRET'),
  AI_DESK_OWNER_TELEGRAM_USER_ID: Deno.env.get('AI_DESK_OWNER_TELEGRAM_USER_ID'),
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  SUPABASE_SECRET_KEYS: Deno.env.get('SUPABASE_SECRET_KEYS'),
};
Deno.serve(createOwnerBotHandler({env,bridge:makeOwnerBotBridge({env})}));
