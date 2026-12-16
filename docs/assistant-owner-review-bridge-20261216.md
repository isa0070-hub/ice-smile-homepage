# AI Desk owner reply bridge, first guarded stage

This is **not** Telegram reply-bot integration yet. The current bot's webhook/getUpdates
configuration and authorized Telegram sender IDs have not been inspected or verified.
Do not alter that bot's webhook or forward Telegram replies without verifying sender,
chat, reply-to message and one-time request ownership.

The new private owner-review table connects a **consented online inquiry** to exactly
one seven-day AI chat room. Linking requires both the original browser room bearer token
and the unique online inquiry submission token, plus an already-saved assistant reply ID.
Knowing an inquiry's sequential numeric ID never grants linkage.

Signed admin sessions may list up to 50 pending/answered reviews and commit one
staff-approved answer, which is immutable once saved. Only a matching original room bearer
can subsequently read that answer. No reply leaks through the public status or chat guide.
Reviews disappear with the existing room expiry/deletion. The original online inquiry
and Telegram notification flows are untouched.

**Default off**: `ASSISTANT_OWNER_REVIEW_ENABLED` must be exactly `true`,
as must the existing `ASSISTANT_CHAT_ENABLED`. This prevents an accidental feature
exposure in Production. All new admin writes require same-origin admin cookie validation.
The existing chat and inquiry feature flags are not changed.

Missing work before this workflow is usable:
- Apply and verify the additive migration in the configured DB.
- Link a successfully submitted, consented AI Desk inquiry to its exact room.
- Add admin review/reply UI and a customer's authenticated staff-answer display.
- Verify real end-to-end routing without sending arbitrary synthetic Telegram messages.
- Add separate verified Telegram reply webhook only after inspecting existing bot setup.
- Test privacy, SEO/mobile and existing production function before merging draft PR #25.
