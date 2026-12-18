# Shop Mac / protected Preview connection

Date: 2026-12-16 (Asia/Seoul)

## Observed state

- The operator supplied the actual Mac's successful 0.1.2 upgrade receipt.
  Account, agent settings and workspaces were preserved; plugin/channel remained
  disabled and no Gateway or model was started by that upgrade.
- The operator subsequently reported entering the Preview worker-token Value.
  This is an operator report of input,
  not proof of a matching Mac key, a saved deployment value or a network reply.
- The actual Mac subsequently returned
  `AI_DESK_PREVIEW_ACCESS_READY: saved; worker_key=present; plugin=disabled; channel=disabled; gateway.mode=not_set; gateway.auth.mode=not_set.`
  Both private key assignments passed the preparation checks. The Preview
  access secret is saved; do not repeat clipboard setup or generate another key.
  This receipt does not establish remote acceptance, matching server/Mac worker
  values, a running Gateway or a website model reply.
- The operator then supplied the Vercel form with Type `Config`,
  `ASSISTANT_CHAT_ENABLED=true`, environment `Preview`, and the successful
  environment-variable update toast. New deployments can now include this
  saved value; the actual status GET remains the network acceptance check.
- Commit `44cb3a56c56aeffffc10e6eea777f26ab95cb768` has a successful Vercel
  deployment status. That status alone does not prove that later environment
  changes were saved or included in that deployment.
- The activation helper was published in
  `33609b8b5cf957110304de9d2dceed8dee2e5d82`, and its Vercel check succeeded:
  `https://vercel.com/hwany-s-projects/ice-smile-homepage/4NxBih9biKc41qnBhjbQyLTLhCzW`.
  The immutable raw helper was compared byte-for-byte with the reviewed source.
- The actual Mac activation attempt returned
  `AI_DESK_PREVIEW_ACTIVATION_STOPPED: preview_not_ready_for_activation.`
  This precise error occurs after HTTP 200 JSON parsing and before native
  OpenClaw commands or configuration changes. The returned status tuple was not
  `ok=true`, `available=false`, `reason=worker_offline`; the existing helper
  intentionally does not print the actual returned reason.
- Follow-up direct Supabase checks showed complete security/performance/health
  coverage without warning/critical findings. A read-only transaction with
  `set local role service_role` returned the expected `worker_offline` status.
  This checks the database function and permissions, not the deployment's URL
  or API-key configuration. The operator has been asked to open the exact
  Preview `/api/assistant-chat/status` URL and return its public status JSON.
- The operator's next screenshot confirms that exact URL returns
  `{"ok":true,"available":false,"reason":"not_configured"}` with the expected
  chat limits. This branch returns before the database RPC: at least one of the
  deployed enabled flag, 64-character worker-key format, Supabase URL presence
  or Supabase server-key presence is not satisfied. It does not identify which
  prerequisite failed, nor establish that the stored Mac key needs replacing.
- The chat/admin database migrations are installed and verified. See
  [the database checkpoint](assistant-db-checkpoint-20261216.md).
- Production is unmerged. Actual website replies and Telegram receipt remain
  unverified; the owner-answer return path is still unimplemented.

## Private Preview access preparation

Use Vercel's official [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation).
Create a separate secret for the shop Mac when needed; do not regenerate or
delete another tool's existing secret. The token can authorize protected
deployments throughout this Vercel project until revoked. The website worker
still requires its separate `ASSISTANT_CHAT_WORKER_TOKEN`.

### Observed Vercel form constraint

The operator's 2026-12-16 Add Bypass dialog establishes that the first field is
the secret value and the second field is the optional note. Put the descriptive
name `ismile-ai-desk-imac` only in the note. The actual UI rejects a 64-character
secret with `Secret must be 32 characters, provided value is 64.`

For this Preview access key, generate a fresh value on the Mac with
`crypto.randomBytes(16).toString("hex")` and pass it only to `/usr/bin/pbcopy`
stdin. This produces the required 32 characters without printing the value.
The website worker key remains separately generated from 32 bytes as 64 hex
characters. Do not mix the two key formats or truncate a previously displayed
value. A fresh 32-character value is also accepted by the already-published
Preview helper, so an existing waiting helper need not be restarted for this
correction.

The setup helper now enforces the observed 32-character Vercel requirement;
the 0.1.2 transport's broader header syntax is not a Vercel creation constraint.
The installed runtime package is unchanged. The focused regression checks cover
31, 33 and 64-character rejection before `.env` mutation and valid quoted
32-character values. The operator's screenshot confirmed the separate third
Vercel bypass with note `ismile-ai-desk-imac`, and the actual Mac receipt now
confirms local saving. Network acceptance is checked separately below.

Official field definitions: [Vercel SDK Generate model](https://github.com/vercel/sdk/blob/00b05193f5f4b359f48d357d5f70ba9e0cda5326/docs/models/generate.md).

The Mac helper is `scripts/assistant-prepare-preview-access.cjs --apply`.
Distribute an immutable commit and verify SHA-256 before running it. Launch it
first, wait for the prompt, then use Vercel's Copy button and press Enter in the
terminal. This ordering avoids replacing the copied secret with the command.
The helper reads the controlling `/dev/tty`; the bootstrap's stdin is already
used by its Node heredoc. The secret itself is never typed at that prompt.

Only after acknowledgement does the helper read `/usr/bin/pbpaste`. It verifies
the named profile, disabled 0.1.2 package, fixed Preview endpoint and existing
worker key, and stores the automation secret in the profile's private `.env` as
`ASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS`. A different existing access secret
requires review rather than automatic rotation. It does not copy another key,
start OpenClaw or a Gateway service, invoke a model or change OpenClaw configuration.

An on-disk key receipt does not prove that Vercel accepts the secret. The
reviewed 0.1.2 transport sends it only in `x-vercel-protection-bypass` to the
approved HTTPS `*.vercel.app` worker endpoint. It is not placed in a URL, job,
model prompt, public variable or chat message.

Preparation validation: 17 focused tests passed, along with scoped ESLint,
syntax and diff checks. Two real Linux controlling-PTY checks covered Enter and
accidental-paste cancellation with stdin supplied as a closed Node-source pipe.
Both restored full terminal attributes; Enter read the clipboard stub once and
saved the fixture secret, while cancellation never read it or changed `.env`.
These are local fixture checks, not actual macOS clipboard or Vercel acceptance.

## Supervised activation order

1. Confirm Preview's worker secret was saved, and confirm the Mac preparation
   receipt. Keep a real user question out of the first connection test.
2. Set `ASSISTANT_CHAT_ENABLED=true` only in the test Preview environment and
   deploy the saved values. The site remains unavailable until the actual
   worker heartbeats. Never manufacture a heartbeat to make setup look ready.
3. Run the pinned, hash-verified `scripts/assistant-activate-preview.cjs --apply`.
   It checks the existing profile, keys, reviewed package and public workspace,
   then makes a read-only GET of the fixed Preview's `/api/assistant-chat/status`.
   Only HTTP 200 JSON with `ok=true`, `available=false`, `reason=worker_offline`
   permits the native configuration step. This confirms the deployed chat flag,
   a valid-shaped server worker key and the database status route; it does not
   compare the server key with the Mac key.
4. With the Gateway stopped, the helper validates and applies the three fields
   `gateway.mode=local`, plugin enabled and channel enabled as one native patch.
   It preserves the account, auth settings, agent restrictions, workspaces and
   private `.env`; no Gateway, heartbeat, service or model request is started.
   After the activation receipt, run the Gateway in the foreground, bound to
   loopback with Tailscale off. Use the
   dedicated profile directory as working directory and review inherited
   environment overrides so another `.env` or state path cannot take precedence.
5. Verify two synthetic website rooms, isolation, multiple turns and the admin
   counters. A model answer stored in the originating room is the acceptance
   receipt. The prior terminal-only model test is a separate milestone.
6. Confirm the existing Telegram intake room receives the synthetic handoff;
   implement and verify the owner-answer return path. Service installation and
   production promotion are later gates, not consequences of preparing keys.

For exact OpenClaw 2026.12.12, config validation uses
`config patch --file <private-patch-file> --dry-run --json`; the actual apply drops both `--dry-run`
and `--json`. `config validate --json` is a separate validation command.

Activation preparation validation: eight focused test groups passed, together
with scoped ESLint, Node syntax and diff checks. Tests cover the exact package
and prepared-workspace bytes, native validation contracts, three-field patch
preservation, status failures, idempotence, secret-safe errors, concurrent
changes and refusal to replay or broadly roll back an uncertain native write.
Native command responses are fixtures checked against the exact released
source; a native Mac activation has not yet been observed. The helper has no
clipboard step, does not rewrite `.env`, and does not start a process that
serves customer questions.

At this checkpoint, saving Config variable `ASSISTANT_CHAT_ENABLED=true` in
Preview is confirmed by the operator's screenshot. Publish the reviewed helper
with this checkpoint and verify the resulting Preview deployment, then supply
its immutable commit URL and SHA-256 checked bootstrap. Do not instruct the
operator to redo the completed key preparation. The activation helper's
SHA-256 is `172970a8247973fd0ff62330660c5404eb50bacd94ffe0f66ea90126eb5ff4dd`.

If Gateway auth mode and credentials are absent, the exact release defaults to
token auth and can generate a runtime-only token on startup. It does not persist
that token. The startup warning contains no token value. This supports the first
supervised outbound worker test without a credential dump; it does not establish
durable auth for later separate CLI/UI clients. Preserve configured auth.

Exact-release references: [config CLI](https://github.com/openclaw/openclaw/blob/v2026.12.12/docs/cli/config.md),
[environment loading](https://github.com/openclaw/openclaw/blob/v2026.12.12/docs/help/environment.md),
[startup auth](https://github.com/openclaw/openclaw/blob/v2026.12.12/src/gateway/startup-auth.ts),
[fixed warning](https://github.com/openclaw/openclaw/blob/v2026.12.12/src/gateway/server-kernel.ts).

## Preview prerequisite diagnosis

The actual deployed `not_configured` result did not identify the failed
prerequisite. The status handler now includes `setup` only when
`VERCEL_ENV === "preview"` and the existing configuration check fails. Its
constant schema is `ismile-ai-desk-setup`, version `1`; `missingOrInvalid`
contains only failed names from the four existing checks. It never includes
environment values, lengths, hashes, URLs or deployment identifiers.

The existing activation and authorization predicates are unchanged. This
response still exits before a database call. Default/production responses and
configured Preview responses retain their previous shape and behavior. No
Mac helper, key, runtime package, public page or SEO field changes are needed.
The HTTP test file passes all 16 tests, including three new diagnostic groups;
scoped ESLint and diff checks pass. Independent review found no blocker.

After deployment, reload the same `/api/assistant-chat/status` page to identify
the specific deployed prerequisite before changing any Vercel setting. Keep
the original pinned activation helper; retry it only after the status becomes
`worker_offline`. Do not infer that a locally valid key needs regeneration.
