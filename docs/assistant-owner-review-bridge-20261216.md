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

## Draft UI integration

The consented AgentInquiryForm now attempts a separate authenticated room-link POST
only after the regular online inquiry reports an inserted/duplicate receipt.
The submission token and room bearer are sent together only to the owner-review
bridge, never through the online inquiry, Telegram message or analytics. A failed
link does not undo the saved inquiry; an explicit link retry button uses the same
immutable submission token. The AI chat offers a separate authenticated staff-answer
read control. A signed-admin owner-review page lists the linked inquiries and
records an immutable answer. **Default off** until migration, manual checks and
appropriate Preview configuration. No Telegram webhook changes.

## Contract verification and protections

Admin actions return the existing `adminFetch` `success: true` envelope;
public session actions retain their `ok: true` envelope. Owner answers may
contain ordinary line feeds for a readable customer reply but reject all other
control characters. Explicit feature flag remains off until the migration,
staff authorization and actual Preview round trip are verified. Telegram bot
webhook and delivery settings are untouched.

## 2026-12-16 end-to-end DB transaction verification (Preview preparation)

The guarded owner-review database migration was already applied and the feature
flag remains **off** by default. A controlled, rollback-only transaction
exercised the real `public.assistant_chat_owner_review` function using an
existing synthetic AI chat room and a temporary synthetic, consented online
inquiry. It did **not** create a permanent customer inquiry, trigger Telegram,
or email a user.

Verified in a single transaction, with assertions that abort on failure:

1. Link is refused before separately recorded Telegram consent.
2. Once the synthetic inquiry is consented, linking by the same room token hash,
   original assistant reply ID and submission token succeeds. Branch is copied
   from the actual inquiry row, not inferred from the chat.
3. Repeated linking produces the same review ID, not a duplicate.
4. Cross-room linking fails.
5. Reading with an incorrect room key fails.
6. The signed-admin store operation lists the linked pending review.
7. One staff answer (including a newline) is saved.
8. Repeating the same staff answer is idempotent; replacing it with a different
   answer returns a conflict.
9. The original room sees exactly its approved answer and branch. A different
   synthetic room sees zero owner answers.

The transaction was rolled back. Subsequent read-only verification found
zero owner-review records and zero synthetic inquiry records, and the
OpenClaw worker remained online. Separately, Supabase's security, performance
and health checks reported no warning-or-higher issues at the last check.

**Verification boundaries:** This proves the database ownership, duplicate
handling and reply isolation, not the browser UI, Vercel Preview feature flag,
live Telegram callback/webhook, real admin session, email delivery or
human-approved production release. A successful Vercel Preview build does not
substitute for a browser end-to-end test.

**Operator guidance:** Do not enable `ASSISTANT_OWNER_REVIEW_ENABLED`
in Production or merge Draft PR #25 on the basis of this DB-only check. First
enable only Preview after reviewing the environment and test the existing
consented intake + room-link + admin reply + original-room read, with an
authorized operator. Preserve the current bot webhook and original online
inquiry flow. Observe AI response quality without changing the training rules
until a reproducible problem merits a separate reviewed patch.

## Disabled Preview management view: no false 503

The signed-admin `admin_list` GET responds with a no-store,
`{success:true,enabled:false,reviews:null}` **status**, not HTTP 503,
when the owner-review feature flag remains intentionally off. It does not
query private owner-review records, represent them as zero, expose existing
inquiries or enable any staff/customer writes. The UI explicitly distinguishes
"feature disabled" from "zero linked reviews" and links to the unchanged online
inquiry administration page. A true storage failure still returns 503.
The Telegram `getWebhookInfo` read-only status remains independently available.

The screenshot of the earlier Preview showed no registered Telegram webhook,
with polling status unknown. That does **not** establish that it is safe to
set a webhook. No webhook changes or changes to AI consultation training were
made as part of this status fix.
