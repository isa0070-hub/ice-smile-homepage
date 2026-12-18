## Telegram reply-to-original-alert bridge (guarded, Preview only)

**Goal:** the owner replies directly to the *existing bot notification* in the
existing Telegram work chat. The notification already contains a numeric
`접수번호`. There is no second room, no new alert and no change to the existing
`sendTelegramInquiryAlert` code. A customer's consented saved online inquiry
must first be linked to exactly one originating AI Desk room.

This new webhook consumer is *off* unless all four conditions hold:
`VERCEL_ENV=preview`, `ASSISTANT_CHAT_ENABLED=true`,
`ASSISTANT_OWNER_REVIEW_ENABLED=true` and
`ASSISTANT_TELEGRAM_OWNER_REPLY_ENABLED=true`.

It also requires four private server-only settings:

- `TELEGRAM_BOT_TOKEN`: the *existing* bot token, used solely to identify the
  original bot sender. It is not placed in a URL, reply, log or database row.
- `TELEGRAM_CHAT_ID`: the existing work chat ID, matched exactly.
- `ASSISTANT_TELEGRAM_ALLOWED_SENDER_IDS`: explicit comma-separated Telegram
  numeric *personal user IDs* of approved staff; at most 10, no anonymous admins.
- `ASSISTANT_TELEGRAM_WEBHOOK_SECRET`: independently generated 32–256
  character alphanumeric/underscore/hyphen secret for Telegram's
  `secret_token` webhook header. Do not reuse the bot token or Vercel bypass.

The webhook path is
`/api/assistant-chat/telegram-owner-reply`. It accepts only a genuine-looking
Telegram `message` object replying to the same work-chat bot's original
notification with a single `접수번호: N`. Sender and bot IDs, original and
reply chat IDs, message order, permitted text and secret header are checked.
A service-role-only database lookup independently confirms that the inquiry
was submitted with Telegram consent, linked to an open unexpired AI chat and
still awaiting staff approval. Only then does the immutable existing
`admin_reply` operation save the answer; the original room bearer remains
necessary to read it. There is no Telegram acknowledgement to the customer
and no automatic email.

### Explicit rollout gate

**Do not call Telegram `setWebhook` or `getUpdates` yet.**
First inspect the bot's existing `getWebhookInfo` and any existing update
consumer. Telegram permits either webhook **or** polling, not both. Replacing
an existing webhook could break another workflow. A Telegram webhook also
cannot automatically pass Vercel's deployment protection, so authenticated
Preview delivery needs a separately reviewed ingress approach. Never turn
off Deployment Protection globally or put the bot token in a public URL.

The API remains Preview-only and disabled by default. It is safe to merge
nothing and keep receiving existing outgoing notifications unchanged.
Once the existing bot's update ownership and authorized sender identities
are verified, either integrate this parser into that existing consumer or
explicitly approve a compatible webhook route. An ignored reply received
*before the online inquiry is linked to its AI room* is not queued; the owner
must use the existing admin form if this race occurs. Return-path reporting
must distinguish a saved owner reply from customer reading it.

This stage adds only the parser/webhook route, the additive lookup RPC and
offline tests. It makes no outgoing Telegram API call and does not install
a webhook. No AI behavior/training rules are changed.

## Administrator read-only Telegram inspection

The signed-admin page
`/admin/assistant-chat/owner-reviews` includes a manual
"기존 텔레그램 수신 상태 확인" button that calls the protected
`/api/admin/assistant-chat/telegram-owner-status?inspect=1` endpoint.
It invokes only Telegram `getWebhookInfo` (GET), which neither consumes
updates nor modifies existing webhook registration. It reports sanitized
statuses (no webhook, this Preview, another consumer, unavailable), and
whether the Preview-specific owner-review and reply-receiver gates are active.

It does not show the actual bot token, webhook URL, secret, chat ID or
sender allowlist and does not alter the bot's existing routing. An existing
other consumer is a stop condition for installing a new webhook.


## Existing work-chat outgoing test (added to Draft PR #25)

An authenticated administrator can request an **explicit manual test send** from
`/admin/assistant-chat/owner-reviews` after the Preview Telegram status check.
This button sends **one clearly labeled synthetic `[AI Desk 테스트 문의]`**
message to the existing `TELEGRAM_CHAT_ID` using the existing bot credentials.
The test POST route requires a valid administrator session, strict same-origin
request, `VERCEL_ENV=preview` and `ASSISTANT_CHAT_ENABLED=true`.
It does not accept a client-supplied destination or message content.

This does **not** create an online inquiry or any customer DB row, touch
existing send-inquiry logic, register a webhook, read polling updates, send
email, or establish Telegram replies back to customers. The text explicitly
states the message is synthetic and that Telegram replies will not reach AI
Desk. The result `telegramAccepted=true` means Telegram's API returned
`ok:true`; human observation of the work chat is still required.

Unit tests cover synthetic labeling, the work-chat-only target, Preview gates,
and failure responses. **No live Telegram message has been sent as part of the
repository change.** This remains a Draft PR and must not be merged into
Production before Preview confirmation and regression checks.
