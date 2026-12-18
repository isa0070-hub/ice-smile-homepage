# AI Desk private session chat

Date: 2026-12-15 (Asia/Seoul)

Latest checkpoint (2026-12-16): the common consultation rules now cover every
product and symptom, and the base chat plus admin migrations have been applied
to the homepage Supabase project. See
[the live database checkpoint](assistant-db-checkpoint-20261216.md) for receipts,
verification and remaining activation gates. Earlier preparation-state notes
below are historical; they do not mean the database work is still unapplied.

## Scope and current release state

This revision changes the primary AI Desk interaction from a reply-email intake
form to a private, text-only conversation. The existing staff inquiry and email
paths remain optional. The ordinary `/contact` intake is unchanged.

The implementation is **disabled by default**. Source code and a Preview deploy
do not mean that OpenClaw, the new database schema or a model account are running.
No customer message, email, Telegram notification or model request was sent while
developing this revision. Do not describe a fixture test as a live model reply.

Deployment blockers at the time of implementation:

- No callable Vercel environment-management or Supabase database-management
  connector is available in this workspace. The new migration has not been
  applied to a live database and the feature environment variables are not set.
- There is no remote execution connection to the shop computer. The exact
  OpenClaw 2026.12.12 package is now installed in a separate local validation
  fixture, and its public SDK/CLI boundaries have been exercised. Actual shop
  Gateway execution and a website-to-model-to-website reply remain gates.
- The operator has selected the shop iMac and connected a model account. Service
  lifecycle, actual usage limits and model/transcript processing and retention
  must still be checked before enabling customer submissions.
- Executable browser tooling is unavailable here. Local compile/SSR checks do
  not establish mobile visual layout, LCP or CLS.

## Installation and validation checkpoint

The operator reported successful installation on the shop's Intel iMac running
macOS Sonoma 14.8.7 (32 GB memory). The private prefix is
`~/.ismile-ai-desk/runtime`, with OpenClaw **2026.12.12 (7ee53db)** and Node
24.22.1. The `ismile-ai-desk` profile's `customer-desk` agent was authenticated
through **Sign in with ChatGPT**, and `openai/gpt-6-astra` was selected. This is
an operator-provided installation/authentication receipt, not a model test.
Credentials and OAuth URLs are not retained in these project files.

The separate `integrations/openclaw-ai-desk/setup/prepare-mac.mjs` helper prepares
this exact profile without starting a service or enabling public chat. It keeps
the authenticated agent, preserves its original workspace, prepares a new
public-only workspace, validates a native configuration patch and leaves the
plugin/channel disabled. The operator has now reported the real iMac helper's
`AI_DESK_PREPARED` receipt: the account was preserved, the public workspace was
prepared, and the plugin/channel remain disabled. The receipt explicitly states
that no model request or Gateway start was performed.

The operator subsequently supplied a successful terminal-only `agent --local`
reply with `--thinking low`: the model returned the two requested Korean
questions about a synthetic dropped iPhone, without inventing a diagnosis,
price, stock or schedule. The run ended with `stopReason=stop`. This establishes
an actual iMac/model round trip, not website queue traffic, and contributes
nothing to the website consultation counters. The earlier `--thinking off`
argument was invalid for this model; `reasoningDefault: "off"` is a separate
reasoning-visibility setting and must not be changed for that reason.

This one-shot run reported about 51.647 seconds in prepared-runtime work before
dispatch and then 5-second CLI resource-cleanup warnings, including a remaining
Codex plugin call. The built-in superseded-runtime retry recovered in this run.
The answer passed, but resource cleanup and persistent-service latency remain
unresolved. Do not claim the warnings are harmless, blame the iMac's age, or
repeat authentication tests merely to prove the already-observed reply.

A source and pure local calculation against the exact installed provider confirm
that this model's bundled thinking-effort default is **medium**, with **low**
also supported. Agent/model/global or session overrides can change the effective
choice; the shop Mac's effective overrides were not read here. The website
adapter currently leaves effort selection to that supported host behavior.
`replyOptions.thinkingLevelOverride: "low"` is an available one-shot SDK setting
if later latency measurements justify it. No such tuning was added to 0.1.2,
and reasoning visibility stays separate.

The SQL gate has now executed successfully with **PGlite 0.6.3** in an isolated
in-memory PostgreSQL engine: **14 contract scenarios plus the parent test passed,
with no skips**. No production database was accessed or changed. This checks
SQL execution and contracts; it does not replace actual Supabase/PostgREST
integration or concurrent-connection load testing.

The released OpenClaw package also exposed issues hidden by mock-only tests:
top-level `await` in the plugin entry failed host compilation, and an empty
allowlist rejected jobs under the SDK's open-message policy. The entry is now
synchronous, and public website admission is explicit while command authority
remains denied. Real SDK routing and context helpers are exercised; the model
dispatcher remains a fixture. The exact CLI plugin validator passes.

After these updates, the combined repository suite passed **310 tests, with
zero failures and zero skips**, using the isolated PGlite engine and released
SDK. The new Mac preparation tests account for 14 checks. A separate fixture
ran the full preparation helper through 11 actual OpenClaw CLI calls on Linux,
with a temporary home and injected platform check. Plugin 0.1.1 was installed
but disabled, the channel stayed disabled, and the original main agent and
workspace file were preserved. No model request or Gateway start occurred.
This establishes the local preparation flow, not the shop Mac's completion.

The later operator-provided receipts establish the shop Mac's preparation and
a real terminal model reply. The persistent Gateway and website round trip
remain open.

On 2026-12-16 the operator also supplied the actual Mac's
`AI_DESK_UPGRADED: 0.1.2 installed` receipt. Account, agent settings and workspaces
were preserved; plugin and channel remain disabled. The receipt explicitly
confirms no model request or Gateway start. This upgrade gate is complete and
must not be repeated merely to prove installation. The next gate is the private
Preview/worker connection, followed by an actual website reply.

### Private worker-key preparation

`scripts/assistant-prepare-worker-key.cjs --apply` is a separate, dependency-free
Node 24 helper for the actual shop Mac. It requires the reviewed 0.1.2 package,
the named `customer-desk` agent and explicitly disabled plugin/channel. It
creates or reuses a 64-character random worker key in the OS account's
`~/.openclaw-ismile-ai-desk/.env`, preserves other settings, verifies mode 0600,
and sends only the key to `/usr/bin/pbcopy` through standard input. It does not
start OpenClaw, invoke a model or modify the installed runtime/configuration.

Ambiguous/duplicate dotenv assignments, mismatched inherited keys, unsafe file
types, conflicting edits and active installations stop with fixed error codes.
Node's dotenv parsing is cross-checked for ordinary multiline values; backticks
and escaped quotes are refused because OpenClaw's dotenv parser can interpret
them differently. The ready receipt
contains only created/reused state and allowlisted Gateway mode labels; it never
contains the key. If clipboard copying fails after a confirmed save, rerunning
copies the same saved key rather than rotating it.

The operator must enter `ASSISTANT_CHAT_WORKER_TOKEN` and select Preview in
Vercel before running the helper, then immediately paste into Value and save.
Copying field labels after the helper would replace the key on the clipboard.
Use the current AI Desk branch scope when available. Distribute the helper by
an immutable commit URL and validate its SHA-256 before execution. The helper's
18 focused local tests passed; clipboard behavior is stubbed in those tests.
Actual Mac execution, Vercel save and website readiness remain separate receipts.

The named-profile environment file is loaded by OpenClaw; inherited variables
and a working-directory `.env` have precedence. Start the later foreground
Gateway from the dedicated profile directory and check inherited key conflicts
first. Official Preview automation access and Gateway mode/configuration still
need preparation. Keep website admission disabled until that connection is ready.

The next private Preview-access helper and the supervised activation sequence
are documented in [the Mac connection checkpoint](assistant-mac-connection-20261216.md).

## Operator conversation history and counts

The administrator menu includes `/admin/assistant-chat`. Existing signed admin
authentication protects the page and a separate read-only admin API. This is an
owner review surface, not another route for customers or the reply worker.

- The dashboard shows new consultations today, this calendar month and across
  the recorded history, plus separate question and stored AI-reply counts. A
  seven-day date table uses `Asia/Seoul` explicitly.
- A consultation starts with its first accepted user question. An empty room is
  not a consultation, and repeated questions in one room do not create new
  consultation counts. Idempotent resends and reply commits do not add counts.
  These are room counts, not unique people or verified AI-service identities.
- Date-only aggregate rows contain numeric consultation/question/reply counts,
  not message text, room IDs, contact data, IP hashes or authentication values.
  They survive raw-session deletion so lifetime statistics do not shrink after
  seven days. Applied tracking time and optional available-history backfill
  time are shown; already-deleted history cannot be reconstructed.
- The paginated list shows the selected branch/reference, first question,
  start/latest times, question/reply counts and latest question state. Selecting
  a room displays its question/answer text in order, rendered as plain text.
  A stored answer does not establish that it was read or that a repair was sold.
- Only nonempty, unexpired rooms are returned. Admin access also ends seven days
  after room creation, even if worker maintenance has not physically removed the
  rows. Expired queue/lease states are reported as failed without mutating jobs
  from a read-only admin request.
- Authentication is checked before the server-only Supabase client is loaded.
  Responses are private/no-store/noindex, omit tokens and hashes, and return an
  unavailable state rather than invented zero counts if setup or storage fails.
  Saved history remains readable while new customer chat is paused.
- Refreshing the dashboard reads stored data only. It does not call an AI model,
  send a message, start the Gateway or enable customer submissions.

The separate `20261215160000_assistant_chat_admin.sql` migration must be applied
after the base chat migration before these counts and views are available. Until actual Supabase
configuration is completed, the Preview correctly reports that the history
store is not connected. The privacy notice now covers owner review and separate
date-only cumulative statistics without extending raw-transcript access.

Monitoring validation: **336 repository tests passed, zero failures/skips**. This
includes 8 new HTTP-boundary checks, 12 real local PostgreSQL checks and 6 UI
checks. The SQL output was also passed through the actual HTTP projection.
Tests cover first-question counting, duplicate sends/replies, rollback, expiry,
cleanup, KST boundaries, authenticated access, stale UI responses and escaping.

The final production build passed against a read-only local data fixture. Eight
checks against the compiled Next server confirmed login redirects, unauthorized
API rejection before DB access, authenticated admin/noindex HTML, bounded query
validation, honest missing-migration states and disabled customer chat. These
used synthetic local credentials only. No live DB or model request occurred.
Runtime testing found the site's global Referrer-Policy overriding individual
handlers; scoped private-chat rules now preserve no-referrer/no-store/noindex in
the actual HTTP responses. Public SEO fields and image caching are unchanged.

## Components and authority

1. `AgentChat` is the public client. It asks for a repair question and optional
   branch/reference, not an initial name, email or phone number. One consent
   confirms authority to share the question and the stated processing notice.
2. Next route handlers own session creation, access checks, bounded input,
   idempotency routing and the separation between customers and the worker.
3. A server-only Supabase RPC operates private tables. Browser clients cannot
   read tables directly. RLS and grants exclude `anon` and `authenticated`.
4. An outbound-only OpenClaw channel polls the website's narrow worker endpoint.
   The shop Gateway and Control UI remain private. The worker never receives the
   Supabase administrator key and a customer never receives the worker token.
5. A dedicated OpenClaw agent uses public shop material and this conversation.
   Tools are denied and memory search is disabled. Use a separate workspace
   containing only approved public shop instructions. Its SDK adapter must be
   validated against the installed host before claiming it is ready.

Reference identifiers are revalidated using the existing public case reader or
service whitelist. They describe a public page the visitor supplied. A previous
case's device, result, price or lead time is never auto-filled as the current
customer's situation. References cannot be used as arbitrary fetch/callback URLs.

## Conversation and delivery contract

- Create an empty room first; only send the first question once the room's access
  token has been received and saved. Losing the create acknowledgement may leave
  an empty room, but not a stranded question containing customer information.
- Server-issued session IDs are UUIDv4. Access requires a separate 32-byte random
  bearer token. Only its domain-separated SHA-256 digest is stored in Supabase.
- The browser stores access credentials, draft and an uncertain pending question
  in `sessionStorage`. Tokens and question text never enter URLs or analytics.
  Refreshing the same tab restores the connection; closing it may remove access.
- Customer `clientMessageId` is a UUIDv4 that is also the user message ID.
  Retrying that ID and the same normalized text returns the saved result. Reusing
  it with different content is a conflict. The SQL transaction serializes writes
  per room and permits only one unresolved question at a time.
- An uncertain submission retains its original ID and payload across errors and
  reloads. A later offline/429/validation response cannot erase an earlier
  uncertainty. Query the room before a bounded retry; never replace the pending
  question with a new ID until its outcome is resolved or the room is ended.
- Public input is limited to 4,000 JS UTF-16 code units, final replies to 8,000,
  and each room to 20 customer turns. The initial release has no attachment upload,
  voice call, booking, payment, email send or staff-alert operation.
- The first release displays processing state and the completed reply. It polls
  every two seconds while waiting, pauses in hidden tabs and backs off after
  errors. It does **not** advertise token-level SSE streaming.
- OpenClaw polls an empty queue at a longer interval. No response-time SLA is
  implied. A stale heartbeat disables new submissions while preserving history.
- Worker jobs use a random lease, hash-only storage and a 180-second expiry. A
  30-second heartbeat renews only a valid current lease. Model generation has a
  bounded timeout. An expired processing lease becomes a failed task and is not
  automatically regenerated. A user may explicitly ask again in a new turn.
- Committing the same job/lease/final text after a lost acknowledgement returns
  the original saved reply. A stale lease or changed reply cannot overwrite it.
  The worker retries the same final commit at most three times and does not turn
  an uncertain successful commit into a failure or start another model call.
- Closing ends the conversation and fails unfinished jobs. Access expires after
  seven days. Expired database rows are removed by worker maintenance; physical
  deletion is delayed while maintenance is stopped. OpenClaw transcripts and the
  model provider have separate retention settings requiring operational review.

## Website API

Every response is `no-store` and `X-Robots-Tag: noindex, nofollow`. No bearer token
is accepted in a query string. A browser Origin must match the website; an
origin-less non-browser assistant may use the same API with its room credential.

| Method and path | Input / authentication | Result |
| --- | --- | --- |
| `GET /api/assistant-chat/status` | No credential | Availability and limits; false while not configured or no worker heartbeat |
| `POST /api/assistant-chat/sessions` | JSON `{privacyConsent:true, branch?, reference?:{kind,slug}}` | Empty session plus one-time-returned bearer token |
| `GET /api/assistant-chat/sessions/{id}` | Session bearer | Session status and that room's messages |
| `POST /api/assistant-chat/sessions/{id}/messages` | Session bearer, JSON `{clientMessageId,text}` | Stored message ID/state and duplicate status |
| `POST /api/assistant-chat/sessions/{id}/close` | Session bearer | Closed session |
| `POST /api/assistant-chat/worker` | Worker bearer; no browser Origin | Narrow `heartbeat`, `claim`, `complete`, `fail` actions |

The `/assistant/guide.json` response describes the site-specific HTTP protocol,
checks current availability and points to the optional staff form separately.
It does not claim universal A2A/MCP support or that every customer AI has tools
to use an external service. API routes remain excluded from search indexing.

Worker payloads:

```json
{"action":"heartbeat","workerId":"shop-desk"}
```

An active heartbeat also has `activeJobId` and `leaseToken`. `claim` has the same
worker ID and returns either a null job or the server-owned room/message IDs,
history, reference context, approved knowledge, policy and an opaque lease.
`complete` has `jobId`, `leaseToken`, `text`; `fail` has `jobId`, `leaseToken`,
and one of `generation_failed`, `invalid_answer`, `timeout`, `adapter_unavailable`.
Worker requests never choose a recipient URL or an arbitrary tool/model action.

## Required configuration and activation sequence

Use the existing Git Preview. Keep the public website working with chat disabled
until all gates below are verified. Never use production customer messages to
debug an unverified worker.

1. Review and execute `supabase/migrations/20261215120000_assistant_chat.sql`, then
   `supabase/migrations/20261215160000_assistant_chat_admin.sql`, in the intended
   database through an authorized database administration path.
   It adds private chat tables and service-role-only functions; no legacy inquiry
   table is repurposed. Confirm access denial for public database roles.
2. Configure the Preview server with the existing `NEXT_PUBLIC_SUPABASE_URL` and
   `SUPABASE_SECRET_KEY`. Add a newly generated 32-byte hex
   `ASSISTANT_CHAT_WORKER_TOKEN` as a **server-only** secret. Never commit it, paste
   it into chat, put it in a URL or prefix it with `NEXT_PUBLIC_`.
3. For a controlled integration test, set `ASSISTANT_CHAT_ENABLED=true`. Keep the
   flag absent/false otherwise. The website still reports unavailable until a
   worker heartbeats. IP hashing uses the existing `INQUIRY_RATE_LIMIT_SECRET`
   or server Supabase secret under a separate domain; chat budgets do not consume
   the ordinary repair inquiry rate counters.
4. On the chosen OpenClaw host, use `integrations/openclaw-ai-desk/README.md` to
   configure a dedicated agent, isolated public-only workspace and the custom
   channel. The worker receives only its own token and a fixed HTTPS website
   endpoint. Confirm any Vercel Preview protection permits this authorized
   machine path; do not bypass account access controls or disclose gateway keys.
5. Verify SDK compatibility and the selected model connection/limits. Existing
   paid ChatGPT access does not automatically mean this account or customer
   service configuration is connected, eligible or unlimited. Do not enable
   automatic purchases or a paid fallback to complete a test.
6. Confirm the actual model provider's processing information and retention in
   the privacy notice and align OpenClaw session maintenance with the intended
   retention. Keep test data synthetic until this review is complete.
7. Exercise two synthetic rooms: multiple turns, session refresh, room separation,
   uncertain send/commit, worker shutdown, timeout, close and expiry. A real
   OpenClaw-generated answer appearing back in the originating room is the live
   acceptance test. Mock tests cannot satisfy it.
8. Before Production, complete AGENTS.md's actual-production SEO and mobile
   LCP/CLS gates. Merge/promote only after the release gates are satisfied.

## Business knowledge and limitations

`assistantChatKnowledge.js` supplies the existing published service guidance,
model/repair categories, branch facts and FAQ answers. It explicitly declares
that no live inventory, booking calendar or approved price list is connected.
The agent should collect relevant model/symptom details, answer what is supported
and distinguish what remains unverified. It must not claim that staff, stock or
another system was contacted, and should not send every query back to a phone.

The model used by OpenClaw does not inherit this ChatGPT conversation or memories.
Changes to shop policies or prices must be supplied through a reviewed data
source. Authentication and customer content do not grant operator authority.

### Owner-approved common repair consultation (2026-12-16 clarification)

`assistantRepairTraining.js` records the owner's 2026-12-15 direction and the
2026-12-16 clarification that it applies to every product category and symptom:
confirm the exact model/model number, give supported information first, label
uncertain supported guidance as approximate, and prepare unanswered questions
for later owner review. A family name, screen size or historical repair case
does not establish this customer's exact model or compatible part. Unknown
model information stays unknown; it does not block all general consultation.
`repairTraining.commonPolicy` is shared by every category. The separate
`productIdentification` profiles cover all seven published service categories,
with iMac/Apple Watch detail and an unlisted-device fallback. They only tailor
questions; they do not extend approved repair coverage. Identifiers remain
optional when unavailable, and full serial numbers, IMEI, passwords and unlock
codes must not be required. Previously answered questions are not repeated.

An approximate label never permits an invented price range, stock claim or
repair deadline. No approved price list or inventory connection was added.
The training contains a fictional multi-turn example, explicit model-check
guidance, and a draft summary format covering model confirmation, symptoms,
information already given, unresolved questions and missing information.
Every website job receives the approved version through the existing worker
claim. It is not automatic learning from chat, and the bare CLI smoke command
does not exercise this website-supplied policy.

The optional **Prepare staff inquiry** bridge is a separate consented step.
The customer can review and edit the current completed question/reply draft,
then use the existing intake form for a phone, authorized reply email and
required consent. Oversize text must be edited rather than silently truncated.
The form's confirmed receipt means the inquiry was stored. It does not prove
that Telegram notification succeeded, an owner read the inquiry, or email was
sent. A submitted staff inquiry follows the existing intake retention, not the
private chat's seven-day access period.

The owner can read submitted questions in the existing online-inquiries admin.
The owner also selected the existing website intake Telegram room for these
review requests. No recipient or bot credential was changed. In that existing
notification path, an inquiry with an authorized reply email is labelled as a
confirmation/reply request and the footer explains that a Telegram reply does
not yet flow back into the customer chat. Actual notification delivery remains
unverified, and no test message was sent by this development work.
That admin currently stores status changes only. An owner answer field,
approved answer delivery back to the private room, and outgoing email remain
unimplemented; do not describe this training/form bridge as a completed
automatic owner-answer loop. Detailed response examples and acceptance cases
are recorded in `docs/assistant-repair-training-20261216.md`. The earlier
`docs/assistant-lenovo-training-20261215.md` remains a Lenovo example of the
shared policy, not a restriction on its scope.

The 2026-12-15 revision's focused boundary checks passed **81 tests, zero failures/skips**:
policy delivery through the actual adapter assembly, optional protected-Preview
headers, chat/inquiry state, preserved oversize drafts and idempotent receipt
handling. The local production build and eight compiled-server checks also
passed. These are offline fixture checks; they do not establish actual model
adherence to every example or Telegram reception.

## Validation record

Validation before the Preview commit:

- Full Node suite: **280 passed, 0 failed, 1 skipped**. This includes 51 new
  executed tests: 13 HTTP/security, 11 UI/React state and SSR, and 27 worker/SDK
  adapter tests. All API transports/model runtimes in these tests are local mocks.
- The skipped test is the actual PostgreSQL migration/contract gate. It contains
  14 database scenarios to execute when an isolated local PGlite engine is
  available. No engine exists here; SQL execution was **not** claimed as passing.
- Scoped ESLint and `git diff --check` passed.
- Production builds passed with a read-only local Supabase fixture and chat
  disabled. The compiled Next app includes all six chat route handlers.
- A before/after SSR comparison made 12 comparisons (two synthetic case URLs,
  Surface/iPhone pages, each using normal/Googlebot/Yeti user agents). Existing
  SEO and JSON-LD fields were preserved except the explicitly reviewed AI Desk
  contact description. Bot parity passed.
- AI Desk normal/missing/duplicate/conflicting references were checked across
  three user agents: 21 intake checks. Overall 45 HTML, 3 guide JSON and 2 image
  responses were 200. Disabled chat status returned `available:false`, and
  creating a room returned 503 without a storage write.
- The fixture rejected writes; **0 live customer/DB/model/mail/Telegram writes**
  occurred. Real browser/mobile performance and a live OpenClaw round trip are
  still activation/release gates.

The comparison baseline is local snapshot `4bc7d75`, whose tree equals remote
`cd0b13ab0cce1314810a8302755028a76d06a929`. The AI Desk contact-point description
changes from email-first to channel-neutral availability wording. Existing case
and service titles, descriptions, canonicals, headings, images, URLs and other
JSON-LD fields must compare unchanged. AI Desk's own description changes to
reflect chat-first entry; its title and canonical stay the same.
