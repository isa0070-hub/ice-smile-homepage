# iSmile AI Desk — outbound OpenClaw channel

This package is the execution-side connection for the website's separate customer conversations. An existing, continuously running OpenClaw host pulls an authenticated website queue, generates one text answer with a dedicated customer agent, and returns the completed answer to the same queue. Customers use the website; they do not receive a Gateway address, Gateway credential, model credential, or worker credential.

**Status: the released OpenClaw 2026.12.12 SDK and CLI plugin validator have been exercised in an isolated Linux fixture, together with a simulated queue/model dispatcher. The shop operator has reported successful installation, Sign in with ChatGPT authentication, and a real CLI model reply ending with `stopReason=stop` on the iMac. A running shop Gateway and live website/database round trip have not been verified. Keep the channel disabled until the host checks below succeed.** This repository does not include OpenClaw itself.

## What is implemented

| Component | Responsibility |
| --- | --- |
| `src/transport.mjs` | Dependency-free Node `fetch` client, fixed HTTPS endpoint, bounded JSON, strict identifiers and sanitized errors |
| `src/worker.mjs` | One active job, lease heartbeat, generation deadline, bounded completion retries and shutdown |
| `src/sdk-adapter.mjs` | Public SDK contract checks, dedicated-agent checks, isolated conversation routing, approved policy/context and final-text collection |
| `src/plugin.mjs` | Official channel registration and host-owned account scheduling; disabled by default |
| `index.mjs`, `openclaw.plugin.json` | Synchronous extension entry with static public SDK imports, and channel configuration schema |

The queue client and worker have no third-party dependencies. The plugin entry requires the host's `openclaw/plugin-sdk/*` exports. The runtime channel has no separate SDK package to install, direct model-provider fallback, shell runner, browser automation, or owner Gateway API fallback.

The separate operator helper under `setup/` runs only when the operator explicitly invokes it. It prepares local files and invokes the installed OpenClaw CLI; it is not imported by the plugin entry or exposed to a customer conversation.

The website polls for a completed answer. This implementation does **not** stream model tokens to the browser. Attachments, group chats, proactive messages, e-mail, repair bookings, live inventory, administrative tools, and deferred/subagent final delivery are not implemented.

## Server contract

All actions use `POST /api/assistant-chat/worker`, `Content-Type: application/json`, and `Authorization: Bearer <ASSISTANT_CHAT_WORKER_TOKEN>`. Requests omit browser credentials and `Origin`; redirects are rejected. The endpoint must be an HTTPS URL with exactly that path and no username, password, query, or fragment. The transport's explicit `allowLocalhost` option is for local tests only; the plugin does not expose it.

The worker token is a dedicated random **64-character lowercase hexadecimal** value shared only between the website server environment and the OpenClaw process environment. Never use a Gateway token, model key, customer session token, `NEXT_PUBLIC_*` variable, committed configuration file, or query parameter for this purpose.

For a protected Vercel Preview, the optional private OpenClaw environment variable **`ASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS`** supplies the project's approved [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) secret. The transport adds it only as `x-vercel-protection-bypass` to the configured HTTPS `*.vercel.app` worker endpoint on the default HTTPS port. The independent queue `Authorization` header remains required. It does not use browser login cookies, query parameters, or Vercel's set-cookie option.

Leave that optional variable unset when it is not needed. When supplied, it must contain 1–2,048 printable ASCII characters with no whitespace or control characters; an empty or invalid value stops startup. Supplying it with a non-Vercel endpoint also stops startup before any request. Remove it before changing to a custom-domain endpoint. The secret is never added to a job, model input, account status, or request body. Vercel's project secret is separate from `ASSISTANT_CHAT_WORKER_TOKEN` and is not a public website setting.

For the shop's named profile, private persistent variables belong in `/Users/mac/.openclaw-ismile-ai-desk/.env` with owner-only permissions (`0600`), loaded by the selected `ismile-ai-desk` profile. Do not rely only on an interactive shell export to configure a later Gateway service. This package neither writes secrets nor starts that service.

Every action includes `workerId`, matching `^[A-Za-z0-9_-]{1,80}$`.

| Action | Additional request fields | Successful response |
| --- | --- | --- |
| `heartbeat` | Optional `activeJobId`, `leaseToken` together | `{ "ok": true }` |
| `claim` | None | `{ "ok": true, "job": null }` or one job |
| `complete` | `jobId`, `leaseToken`, `text` | `{ "ok": true, ... }` |
| `fail` | `jobId`, `leaseToken`, `code` | `{ "ok": true, ... }` |

A claimed job contains UUIDv4 `id`, `sessionId`, `messageId`; a 64-character lowercase hexadecimal `leaseToken`; `history`; `context`; `knowledge`; and `policy`. History consists only of `user` and `assistant` text and already includes the current user message as its last entry. The adapter uses earlier entries as recent conversation history and does not submit the current message twice.

The accepted server history is bounded to 20 user entries of at most 4,000 UTF-16 characters each and 20 assistant entries of at most 8,000 each. The full encoded response is capped at 1 MiB, allowing a maximal Korean conversation plus the current public knowledge payload. The adapter rejects unsupported roles, malformed identifiers, non-public knowledge flags, live-price/appointment claims in the knowledge envelope, and nonempty tool permissions.

Failure codes are exactly `generation_failed`, `invalid_answer`, `timeout`, and `adapter_unavailable`. The server remains unavailable for **every** action, including heartbeat, while its feature flag or storage configuration is off.

## Custody, deadlines and retries

- Account scheduling ticks the poll task every 2 seconds; an idle queue is throttled to approximately 15 seconds. Only one claim/generation runs at a time in this worker.
- Heartbeat runs every 30 seconds and includes the exact active job/lease. The server renews a valid lease for 180 seconds. A 409 lease loss aborts that job locally and prevents further publication. A late heartbeat from a previous job cannot abort a new job.
- Generation has a 120-second local deadline. Abort is passed to the host, and late delivery is rejected. Actual model cancellation and model billing after cancellation still require verification on the selected host/provider.
- Only final text is buffered. Reasoning, progress, tool messages, media, empty output, and text longer than 8,000 UTF-16 characters cannot become a completed website answer. The adapter reports no platform-send receipt for buffered text; the website queue owns publication.
- A completion acknowledgement can be lost after storage. The worker retries the **same** job, lease and answer at most three times. It never regenerates that answer or writes a failure over an uncertain completion. After that, the website/server state is authoritative.
- Generation errors receive one bounded failure report. An expired processing job is not automatically claimed for another model run. The server permits a new generation only for an explicit new customer message. A process restart does not resume a model call or reconstruct an uncertain answer.
- The host scheduler is not a durable queue. In-memory answer caching is only a same-process safeguard. Cross-restart SDK idempotency, exactly-once model execution, and host-native retained reply recovery are not claimed.

## Host setup and compatibility gate

### Shop iMac preparation checkpoint

The operator selected the shop's Intel iMac (27-inch, Late 2012), macOS Sonoma 14.8.7 and 32 GB memory. Its private runtime is under `~/.ismile-ai-desk/runtime`; the reported CLI is **OpenClaw 2026.12.12 (7ee53db)** with Node 24.22.1. The `ismile-ai-desk` profile contains the `customer-desk` agent, and the operator reported successful **Sign in with ChatGPT** authentication with `openai/gpt-6-astra` selected. No OAuth URL, callback, account identifier or credential is stored in this repository.

Use `setup/prepare-mac.mjs` for this specific version/profile. It checks the existing configuration, validates and installs the reviewed local plugin with activation disabled, backs up the configuration, prepares a new public workspace and applies a native validated configuration patch. The original workspace and authentication remain in place. The plugin and website channel remain disabled; the helper neither starts a Gateway nor sends a model request. See `setup/README.md` for the exact command and limitations. A successful helper receipt is a preparation checkpoint, not evidence of a completed customer conversation.

These are operator setup instructions, **not actions performed by this change**. Use a host already available to the business. Vercel request functions are not the long-running OpenClaw process. This workspace has no connection to the user's personal computer and cannot establish that host on their behalf.

1. Record the installed OpenClaw version and its runtime requirements. Pin that version while validating this adapter. The official channel ingress/runtime APIs are evolving; the fact that the mock tests pass does not establish compatibility with a particular release.
2. Prepare a separate customer agent and a separate workspace containing only reviewed public shop instructions. Preserve the existing personal agent configuration. Do not copy private `USER.md`, `MEMORY.md`, credentials, notes, internal procedures, or personal bootstrap files into the customer workspace. Check real resolved paths and symlinks as well as file contents; this adapter's path checks do not audit the filesystem. Review inherited skills, prompt hooks and memory extensions on the actual host.
3. Validate/install this local package with the host's documented plugin workflow, initially disabled. For a CLI version supporting the current documented flags, examples are `openclaw plugins validate --root /absolute/path/openclaw-ai-desk` and `openclaw plugins install /absolute/path/openclaw-ai-desk --no-enable`. The package needs the host's public SDK exports, not a copied private OpenClaw source tree.
4. Merge the channel and dedicated agent settings into the existing reviewed host configuration. The following is a **disabled example**, using the current documented keyed-agent schema. Replace paths with the actual explicit locations; do not overwrite an existing personal workspace setting with the example.

```json
{
  "agents": {
    "defaults": { "workspace": "/srv/openclaw/personal-workspace" },
    "entries": {
      "customer-desk": {
        "workspace": "/srv/openclaw/customer-desk-public",
        "tools": { "deny": ["*"] },
        "skills": [],
        "memory": {
          "search": {
            "enabled": false,
            "rememberAcrossConversations": false
          }
        }
      }
    }
  },
  "channels": {
    "ismile-ai-desk": {
      "enabled": false,
      "endpoint": "https://YOUR-APPROVED-WEBSITE/api/assistant-chat/worker",
      "workerId": "shop-desk-01",
      "agentId": "customer-desk"
    }
  }
}
```

The guard also recognizes the documented legacy `agents.list[]` / per-agent `memorySearch` shape. It does not translate or edit host configuration. An explicit per-agent memory-search disable, wildcard tool deny, and a public workspace distinct from every configured/default/main workspace are required. Missing or ambiguous settings fail closed. A personal `main` agent and shared-main-session routing are refused.

5. Configure the dedicated worker token privately in the website environment and the OpenClaw process environment. No token is included in this example. Confirm that the chosen existing model account permits this use and that usage/fallback settings satisfy the business's spending limit. This package adds no paid service; it does not guarantee free model usage, free hosting, or availability after an existing allowance is exhausted.
6. Confirm that the worker can reach the approved HTTPS worker endpoint from its actual host. For a protected Vercel Preview, package 0.1.2 supports the optional private automation-bypass variable described above; signing into Vercel in a browser does not authenticate the separate worker. Keep deployment protection enabled. The Mac preparation helper refuses to replace an existing plugin, so an iMac already prepared with 0.1.1 needs a separately reviewed upgrade before using this new variable. These instructions do not perform that upgrade or activate chat.
7. In an isolated non-customer test environment, verify actual channel loading, account scheduler shutdown, routing to two distinct customer sessions, denied commands/tools, the final-only delivery callback, timeout cancellation, and the website's saved-answer acknowledgement. Confirm no repeated model run when a completion acknowledgement is lost. Use synthetic test conversations only.
8. Enable the reviewed channel and website feature only after the real host, model permissions, budget, protected access path and privacy terms are confirmed. The adapter has no code that performs this activation.

### Required public-agent behavior

The released SDK requires an explicit wildcard for an open direct-message admission policy. The adapter therefore admits website conversation identifiers with `allowFrom: ["*"]` while denying text commands, command-owner grants and group-owner grants. Only the authenticated website queue supplies jobs. This does not provide customer access to Gateway administration, tools or other conversations.

The adapter prepends the website's fixed `policy.instructions` and approved public knowledge to the request. Customer text and case labels remain untrusted data. The agent should ask focused questions about device/model/symptoms when useful, distinguish public facts from possibilities, and avoid unsupported prices, stock, timelines, warranty periods or bookings. A referenced case is an example, not a diagnosis of the current device. It must not claim that it contacted staff, sent mail, checked inventory or accepted a repair. It should stop acknowledgement loops once the conversation is resolved.

The queue's opaque session ID separates conversations; it is not proof that the visitor is an AI assistant, the owner of a device, a named customer, or a Gateway operator. Public chat admission does not confer command or administrative access.

### Retention is a separate activation requirement

Website conversation access is limited to 7 days by the server. OpenClaw's local transcript storage, workspace/bootstrap content, memory extensions, logs, and the model provider's retention are separate systems. Disabling memory search does **not** disable transcript storage or establish a deletion period. The actual host/provider retention and processing terms must be checked and disclosed before live activation. No undocumented retention setting is invented or applied here.

## Local checks performed

Additional checks against the released **2026.12.12** package exposed and corrected issues that mock-only tests did not catch: the host compiler refused top-level `await` in the entry; open direct-message admission with an empty allowlist rejected customer jobs; external channel metadata had no bundled fallback; and the threading helper interpreted a literal delivery mode as a channel configuration key. The synchronous entry now passes the real CLI's `plugins validate`, and real routing/admission/context helpers preserve separate rooms and deny command authority. The final model dispatcher is still simulated.

An earlier combined repository suite passed **310 tests with no failures or skips** when the isolated PGlite engine and exact SDK package were supplied. This included 14 Mac-preparation checks and 14 executed PostgreSQL contract scenarios. A separate end-to-end preparation fixture ran 11 real CLI calls and confirmed plugin **0.1.1** installed but disabled, channel disabled, and original main/workspace preserved. It ran on Linux with a temporary home and injected platform check, not on the shop Mac; it made no model request. That historical fixture does not establish a 0.1.2 upgrade on the actual host.

For package **0.1.2**, the focused transport/adapter suite passes **34 tests with no failures or skips**, including the exact released SDK gate; the changed JavaScript files also pass ESLint. New offline fixtures cover the optional Vercel header alongside the worker token, rejected secret characters/lengths, refused non-Vercel hosts, unchanged redirect/cookie handling, sanitized hosting errors, and a complete simulated reply whose model context excludes the hosting credential. No live Vercel, database, model or Mac service was contacted by these tests.

To enable the installed-SDK test, set `OPENCLAW_SDK_TEST_PACKAGE` to the exact installed package's `package.json`. Without that dependency the corresponding gate explicitly skips. This test does not authenticate an account, run a model or start a Gateway.

From the repository root:

```sh
node --test tests/openclawAiDeskTransport.test.mjs tests/openclawAiDeskAdapter.test.mjs
./node_modules/.bin/eslint integrations/openclaw-ai-desk tests/openclawAiDeskTransport.test.mjs tests/openclawAiDeskAdapter.test.mjs
```

The tests replace `fetch` and the SDK/runtime with in-memory objects. One test connects the real website handler factory to the transport through an in-memory `Request`/`Response` boundary and a fake store. No test sends a request, model prompt, customer inquiry, analytics event, email or message to an external service. Covered boundaries include long Korean history, feature-off heartbeat, isolated routes, policy delivery, workspace guard, exact completion replay, lease loss, stale heartbeat, timeout, and shutdown. Node may print the repository's existing module-type detection warning when the real `.js` handler is imported; it does not indicate an external connection or a failed test.

## Official compatibility references

- [Channel plugin package and registration](https://docs.openclaw.ai/plugins/sdk-channel-plugins)
- [Channel entry helper and non-activating discovery](https://docs.openclaw.ai/plugins/sdk-entrypoints/define-channel-plugin-entry)
- [Inbound turn surface](https://docs.openclaw.ai/plugins/sdk-channel-inbound)
- [Host ingress and context binding](https://docs.openclaw.ai/plugins/sdk-channel-ingress)
- [Outbound delivery custody](https://docs.openclaw.ai/plugins/sdk-channel-outbound)
- [Host-owned service/account scheduling](https://docs.openclaw.ai/plugins/sdk-runtime/gateway-and-nodes)
- [Tool policy](https://docs.openclaw.ai/gateway/config-tools/tool-policy)
- [Agent workspace/bootstrap and transcript behavior](https://docs.openclaw.ai/concepts/agent)
- [Current memory-search configuration](https://docs.openclaw.ai/reference/memory-config)
- [Plugin CLI](https://docs.openclaw.ai/cli/plugins)
- [Profile environment-variable precedence](https://docs.openclaw.ai/help/environment)
- [Vercel Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

The implementation imports only documented public SDK subpaths. Public upstream type/source files were also read to check omitted parameter shapes, including `src/plugin-sdk/channel-inbound.ts` (blob `fcce19e028e774d66679048f416aa4a27622fd5e`), `src/channels/turn/types.ts` (`801f6143f49d47e1e598b2230e654e60608c317b`), and `src/channels/inbound-event/context.ts` (`c421b208156e4dd6d426ebf95478cb8686929fe3`). These source snapshots are not an installed release compatibility claim.
