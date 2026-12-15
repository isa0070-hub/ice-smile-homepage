# Shop iMac preparation

This helper prepares the already installed **OpenClaw 2026.12.12 (7ee53db)** and
the already authenticated `customer-desk` agent in profile `ismile-ai-desk`.
It does not start a Gateway, enable the website channel, submit a model request,
or require a website worker token. This is a preparation step, not a live-service
acceptance test.

## Run on the shop Mac

Keep this `setup` directory beside the package's `index.mjs`, `src`,
`package.json`, and `openclaw.plugin.json`. After extracting the reviewed bundle
to Downloads, the prepared path is:

```bash
"$HOME/.ismile-ai-desk/runtime/tools/node/bin/node" "$HOME/Downloads/ismile-ai-desk-mac-20261215/setup/prepare-mac.mjs" --apply
```

Omit `--apply` for a read-only package/profile review. It makes no installation or
configuration changes. The review command still loads the package through the
official plugin validator.

Success prints `AI_DESK_PREPARED`. Return that short result to continue with the
website/server connection. A stopped run prints a short phase/error code only;
it does not print credentials or raw configuration. Installation or configuration
writes with uncertain outcomes are never retried automatically.

## Changes

- Verifies the exact installed version, named profile, current configured model,
  and `customer-desk` roster with the optional explicitly located `main` created
  by native setup. The main agent's entry and owner designation are preserved.
  External configuration/state overrides, active
  AI Desk settings, existing installations, and nonstandard config includes stop
  for review.
- Uses the official validator and local plugin installer with activation
  disabled. Local-source provenance is acknowledged for this reviewed package;
  the exact-version consent prompt was reviewed as only channel
  `ismile-ai-desk`, prompt contribution allowed, conversation access denied.
  Those reviewed capabilities are accepted. The helper refuses changed manifest
  declarations, additional channels/entries, or package install scripts. It does
  not acknowledge installation-policy warnings or accept unreviewed capabilities.
- Creates `~/.ismile-ai-desk/customer-desk-public` with the public instructions
  included in the helper. The prior `customer-workspace` and any files in it stay
  intact. A preexisting or modified target workspace is not overwritten.
- Uses `~/.ismile-ai-desk/operator-workspace` as the separate default workspace.
  The customer agent explicitly selects its public workspace. It disables
  workspace-context injection only for the customer agent; its fixed policy and
  public knowledge arrive in each website job. The prepared public files are
  operator-readable reference instructions. The main agent's bootstrap behavior
  remains unchanged.
- Disables tools, skills, memory search and cross-conversation recall for the
  customer agent. Keeps the current `openai/gpt-6-astra` primary, removes its model
  fallbacks, restricts its model choice, and pins that model to the embedded
  OpenClaw runtime. It does not change the connected account or authorize credit
  purchases. Account eligibility, credit preferences, provider retention, and
  actual model execution still require their own checks.
- Validates and applies a native `config patch`; the helper does not rewrite the
  whole config file. It creates an owner-only backup before installing the local
  package, compares authentication configuration before/after, and checks the
  final disabled state. OpenClaw owns its config-write validation and concurrency
  guard.

No obsolete `heartbeat` field is invented or set. Existing automations,
provider settings, transcript storage, and other plugin configuration are not
declared disabled by this helper. Activation must review those actual settings.
Disabling memory search is not a transcript-deletion policy.

## Upgrade the prepared disabled package from 0.1.1 to 0.1.2

Use the separate `upgrade-mac.mjs` helper for an iMac where preparation already
succeeded with package 0.1.1. Do not rerun `prepare-mac.mjs`: that helper refuses
an existing installation. Keep the new bundle separate from the old download;
for an extraction folder named `ismile-ai-desk-mac-0.1.2`, the command is:

```bash
"$HOME/.ismile-ai-desk/runtime/tools/node/bin/node" "$HOME/Downloads/ismile-ai-desk-mac-0.1.2/setup/upgrade-mac.mjs" --apply
```

Omit `--apply` to review without replacing the package or changing configuration.
The helper reads local service/port state using `gateway status --no-probe` and
requires an unloaded, non-running Gateway service with its configured port free,
plus an explicitly disabled plugin and website channel.
It does not stop, start, restart or install a Gateway service.

The upgrade accepts only OpenClaw **2026.12.12 (7ee53db)**, profile
`ismile-ai-desk`, the prepared customer agent and managed local installation.
It verifies every runtime file against the reviewed 0.1.1 and 0.1.2 SHA-256
allowlists, checks package declarations and validates the replacement with the
official CLI. Changed runtime files, another version, symlinks, ambiguous
ownership or different profile paths stop the upgrade for review.

With `--apply`, the helper saves a private config backup and a verified copy of
the previous runtime under
`~/.ismile-ai-desk/setup-backups/ai-desk-upgrade-*`. It then uses the supported
native local replacement command, `plugins install <reviewed-local-path>
--no-enable --force --accept-capabilities`. OpenClaw owns staging, lifecycle
locking, index updates and transactional rollback. The helper never uninstalls
the plugin or manually removes its installed directory. The unchanged reviewed
manifest is the only capability consent it accepts; no install-policy-warning
exception is requested.

After replacement it verifies version, runtime hashes, package validation,
configuration validity and disabled state. Authentication, model and reasoning
settings, main/customer agent entries, workspace paths and unrelated settings
must remain equal; only OpenClaw's `meta.lastTouchedAt` and
`meta.lastTouchedVersion` bookkeeping fields may differ. The helper does not
rewrite any public guidance or private workspace files, patch configuration,
write environment secrets, or make a model request.

If post-replacement validation fails after a confirmed 0.1.2 publication and
the authored settings are still unchanged, the helper restores the verified
0.1.1 backup through the same native replacement API and validates that result.
An unknown command result, concurrent settings change or unconfirmed rollback
stops without replaying a mutation or overwriting those settings. Keep the
backup directory and return the printed short error code for review.

Success prints `AI_DESK_UPGRADED`; the package is then **0.1.2 with the plugin
and website channel still disabled**. This does not connect the website, apply
database migrations, authorize spending or verify a real website conversation.

The upgrade suite passed **12 tests with no failures or skips** with the exact
2026.12.12 SDK available. Eleven isolated scenarios cover preservation, hashes,
active-state refusals, rollback and uncertain outcomes. The remaining fixture
uses the real CLI on Linux: it prepares disabled 0.1.1, upgrades to 0.1.2,
injects one failed post-publication validation result, restores 0.1.1 through the
real native installer, and completes a later upgrade to 0.1.2. Agent settings
and disabled policy were preserved. The temporary home, command runner, macOS
platform check and one validation result were injected; this fixture had no model account, made no
model request and never started a Gateway. Actual shop-Mac upgrade remains a
separate operator step. Changed JavaScript files passed ESLint.

## Exact-version references

The schema and command choices were checked against the official tag
`v2026.12.12`, commit `7ee53dbe2ecd10dd503a769da5d1395b4fa25e36`:

- [Config patch, dry run and native write safety](https://github.com/openclaw/openclaw/blob/v2026.12.12/docs/cli/config.md), blob `cc3928414d6c1dfb40205a7de4913194388927c9`.
- [Local plugin installation and activation policy](https://github.com/openclaw/openclaw/blob/v2026.12.12/docs/cli/plugins/install.md).
- [Agent entry fields and model runtime policy](https://github.com/openclaw/openclaw/blob/v2026.12.12/src/config/zod-schema.agent-entry-base.ts), blob `301fa34c7602128481292d825cfd18abe80e3f9d`.
- [Tool and per-agent memory schema](https://github.com/openclaw/openclaw/blob/v2026.12.12/src/config/zod-schema.agent-runtime.ts), blob `263cfbf4b2e8d750e803dc77601309418d0da9c8`.
- [Memory search/recall fields](https://github.com/openclaw/openclaw/blob/v2026.12.12/src/config/zod-schema.memory-search.ts), blob `2a6207e1295cdbd7ecdd7031376bf6c58811eea7`.
- [Model fallback schema](https://github.com/openclaw/openclaw/blob/v2026.12.12/src/config/zod-schema.agent-model.ts), blob `0bbd6d723eda640045c8eaa79525d10e899676c5`.
- [Workspace and bootstrap behavior](https://github.com/openclaw/openclaw/blob/v2026.12.12/docs/gateway/config-agents/workspace-and-bootstrap.md), blob `3f477893f9510b228b7c3f3e29762225bc358441`.
- [OpenAI runtime selection](https://github.com/openclaw/openclaw/blob/v2026.12.12/docs/providers/openai/runtimes.md), blob `5d1954cc206c1b93f34e9c1d2d72304dbe315c95`.

The automated tests use temporary directories and a fake CLI. They cover
preservation of authentication and original files, private backups, disabled
activation, configuration/version/scope refusals, workspace changes/symlinks,
and uncertain-write handling. A successful fake-CLI test does not establish
installation or model access on the shop Mac.

An additional isolated Linux fixture ran the complete helper with the **real
OpenClaw 2026.12.12 CLI**, injecting only its temporary home, command runner and
the macOS platform check. Eleven native CLI calls covered agent creation,
validation, local plugin installation, native patch preview/application and
disabled-plugin inventory. Plugin version **0.1.1** remained disabled, the
channel remained disabled, and the original main agent and workspace file were
preserved. This fixture had no model account, made no model request and did not
start a Gateway. The actual Mac execution is still the operator's next step.
