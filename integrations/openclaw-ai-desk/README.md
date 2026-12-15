# iSmile AI Desk — outbound OpenClaw channel

This package is the execution-side connection for the website's separate customer conversations. An existing, continuously running OpenClaw host pulls an authenticated website queue, generates one text answer with a dedicated customer agent, and returns the completed answer to the same queue. Customers use the website; they do not receive a Gateway address, Gateway credential, model credential, or worker credential.

**Status: implemented and tested with an in-memory queue and a mocked SDK. No installed OpenClaw version, real model, customer inquiry, website deployment, or account connection has been exercised. Keep the channel disabled until the host checks below succeed.** This repository does not include or install OpenClaw itself.

## What is implemented

| Component | Responsibility |
| --- | --- |
| `src/transport.mjs` | Dependency-free Node `fetch` client, fixed HTTPS endpoint, bounded JSON, strict identifiers and sanitized errors |
| `src/worker.mjs` | One active job, lease heartbeat, generation deadline, bounded completion retries and shutdown |
| `src/sdk-adapter.mjs` | Lazy public SDK imports, dedicated-agent checks, isolated conversation routing, approved policy/context and final-text collection |
| `src/plugin.mjs` | Official channel registration and host-owned account scheduling; disabled by default |
| `index.mjs`, `openclaw.plugin.json` | OpenClaw extension entry and channel configuration schema |

The queue client and worker have no third-party dependencies. The plugin entry requires the host's `openclaw/plugin-sdk/*` exports. There is no separate SDK package to install, direct model-provider fallback, shell runner, browser automation, or owner Gateway API fallback in this package.

The website polls for a completed answer. This implementation does **not** stream model tokens to the browser. Attachments, group chats, proactive messages, e-mail, repair bookings, live inventory, administrative tools, and deferred/subagent final delivery are not implemented.

## Server contract

All actions use `POST /api/assistant-chat/worker`, `Content-Type: application/json`, and `Authorization: Bearer <ASSISTANT_CHAT_WORKER_TOKEN>`. Requests omit browser credentials and `Origin`; redirects are rejected. The endpoint must be an HTTPS URL with exactly that path and no username, password, query, or fragment. The transport's explicit `allowLocalhost` option is for local tests only; the plugin does not expose it.

The worker token is a dedicated random **64-character lowercase hexadecimal** value shared only between the website server environment and the OpenClaw process environment. Never use a Gateway token, model key, customer session token, `NEXT_PUBLIC_*` variable, committed configuration file, or query parameter for this purpose.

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
6. Confirm that the worker can reach the approved HTTPS worker endpoint from its actual host. Vercel Preview protection may block that machine request. Obtain an approved machine-access path for the protected deployment before testing; do not disable deployment protection or put a bypass credential in the public website. This adapter currently adds only its queue Authorization header, so any additional approved hosting-access mechanism must be explicitly integrated and reviewed.
7. In an isolated non-customer test environment, verify actual channel loading, account scheduler shutdown, routing to two distinct customer sessions, denied commands/tools, the final-only delivery callback, timeout cancellation, and the website's saved-answer acknowledgement. Confirm no repeated model run when a completion acknowledgement is lost. Use synthetic test conversations only.
8. Enable the reviewed channel and website feature only after the real host, model permissions, budget, protected access path and privacy terms are confirmed. The adapter has no code that performs this activation.

### Required public-agent behavior

The adapter prepends the website's fixed `policy.instructions` and approved public knowledge to the request. Customer text and case labels remain untrusted data. The agent should ask focused questions about device/model/symptoms when useful, distinguish public facts from possibilities, and avoid unsupported prices, stock, timelines, warranty periods or bookings. A referenced case is an example, not a diagnosis of the current device. It must not claim that it contacted staff, sent mail, checked inventory or accepted a repair. It should stop acknowledgement loops once the conversation is resolved.

The queue's opaque session ID separates conversations; it is not proof that the visitor is an AI assistant, the owner of a device, a named customer, or a Gateway operator. Public chat admission does not confer command or administrative access.

### Retention is a separate activation requirement

Website conversation access is limited to 7 days by the server. OpenClaw's local transcript storage, workspace/bootstrap content, memory extensions, logs, and the model provider's retention are separate systems. Disabling memory search does **not** disable transcript storage or establish a deletion period. The actual host/provider retention and processing terms must be checked and disclosed before live activation. No undocumented retention setting is invented or applied here.

## Local checks performed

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

The implementation imports only documented public SDK subpaths. Public upstream type/source files were also read to check omitted parameter shapes, including `src/plugin-sdk/channel-inbound.ts` (blob `fcce19e028e774d66679048f416aa4a27622fd5e`), `src/channels/turn/types.ts` (`801f6143f49d47e1e598b2230e654e60608c317b`), and `src/channels/inbound-event/context.ts` (`c421b208156e4dd6d426ebf95478cb8686929fe3`). These source snapshots are not an installed release compatibility claim.
