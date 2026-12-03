# Mobile QA execution proposal — local draft, not executed

## Fixed scope

- Public repository: `isa0070-hub/ice-smile-homepage` (`1264007955`).
- Independent temporary branch: `codex/ai-repair-mobile-qa-20261203`.
- Copy `mobile-qa.yml` to `.github/workflows/mobile-qa.yml` on that branch.
- Copy `measure_mobile_ci.py` to `scripts/measure_mobile_ci.py` on that branch.
- Use an ordinary preparation commit message. The measurement job is skipped unless the exact triggering commit message is `Run approved mobile QA`.
- Target PR #21 commit: `2e0584228e9cbdfe9c908ea313295af3fb82bddb`.
- Target immutable deployment: `dpl_AcriwDeShCgnaxzeDrYVPiLvNV74`, `https://ice-smile-homepage-2ylb55o1w-hwany-s-projects.vercel.app`.
- Baseline: `https://www.ismileagain.co.kr`.
- Three paths, three samples per target: 18 successful measurements required.
- No production deployment, public-site content write, protection disablement, long-lived token, or paid runner.

## Approval and configuration sequence

1. Finish all HTTP/SEO checks first. Recheck the immutable deployment's source commit and Ready state.
2. Prepare and review the QA branch/workflow; preparation commits must not contain the execution marker. A push can create a skipped workflow run, but no runner measurement job should start.
3. Re-read the exact Vercel project's `trustedSources`. The currently observed value is `null`. Do not apply the proposal if a concurrent change has introduced other configuration; merge and review explicitly instead.
4. Obtain user approval for the concrete, narrow GitHub OIDC rule. `trusted-sources-proposal.json` uses the documented claims-array and `to.slugs` shape. No mutation has been performed.
5. Apply only the approved Trusted Sources configuration to project `prj_sHHzLLm6ytAW1CsdVH7dAaDaux2v`, team `team_UyXicGScUcc2ThE7BZtNVHdX`. Keep a private local copy of the prior non-secret config. Stop if payment or upgrade is required.
6. Trigger one reviewed commit with exact message `Run approved mobile QA`. The measurement code independently checks repository, ref, event and message. No arbitrary URL input is accepted.
7. Read the workflow job log and job summary, which contain the bounded sample metrics and summary JSON. Inspect all paired values and image/error counts. A green job only means measurement completeness, not that release criteria passed. No artifact/cache upload is configured; screenshots are not generated.
8. Remove only the newly added GitHub rule after the run, preserving any concurrently added entries. Restore `trustedSources: null` only if the current configuration is still exactly the one this operation added and the API accepts null restoration. Otherwise remove this rule from the current object and retain all other entries. Verify the final config with GET. Do not delete or weaken unrelated rules.
9. Do not merge the temporary QA branch into the website PR. Retrieve only the required evidence from the workflow log. Runner files disappear with the runner; no artifact storage is used.

## Authentication and transport

The runner requests its own short-lived GitHub OIDC token at runtime with audience `https://github.com/isa0070-hub`. No Vercel/user credential is copied to GitHub. Tokens stay in process memory and are never printed, written to files, placed in command arguments, or included in artifacts.

The script uses Chromium CDP `Fetch.requestPaused`/`Fetch.continueRequest` to alter each outgoing request separately. It strips the authentication header first and adds it only for the exact immutable Preview origin. It does not use global/context extra headers or Lighthouse `extraHeaders`. Every redirect is reconsidered; headers overridden by `Fetch.continueRequest` do not extend to subsequent redirect hops. Service workers are blocked. Both baseline and preview use interception to equalize its overhead.

Redirected login/callback URLs, raw HTTP/API responses, cookies, HAR files, traces and request headers are not saved. OIDC acquisition also refuses redirects. Main document status, exact URL, nonempty H1 and production canonical must match before metrics are accepted. Any failure stops the run rather than retrying other access routes.

## Lab method and interpretation

Use the runner's preinstalled `google-chrome`; no Chrome download is attempted. Playwright Python is pinned to `1.62.1`. Every sample uses a new browser/context, a 390×844 viewport, DPR 1, mobile UA/touch, CPU slowdown 4, 150 ms latency, 1.6 Mbps down and 0.75 Mbps up. Browser cache is disabled. Production/Preview order alternates each round. LCP is observed through 10 seconds after DOMContentLoaded. CLS uses the maximum session window with gaps under one second and duration under five seconds, excluding recent input.

These are lab observations, not CrUX or real crawler results. Review all three paired samples and their variability. The script reports medians, maximum CLS and deltas without inventing an automatic pass threshold for the repository's “no material regression” rule. Image failures and JS errors are reported separately.

## Official references checked

- https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
- https://docs.github.com/en/actions/reference/security/oidc
- https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources
- https://vercel.com/docs/rest-api/projects/find-a-project-by-id-or-name
- https://vercel.com/docs/rest-api/projects/update-an-existing-project
- https://vercel.com/docs/deployment-protection/usage-and-pricing
- https://chromedevtools.github.io/devtools-protocol/tot/Fetch/#method-continueRequest

Standard public-repository runners are free; this workflow does not upload artifacts or caches, whose storage may incur charges. Safe metrics are retrieved from job logs and job summaries. Trusted Sources is documented as available on all Vercel plans. The feature is not individually listed in the Deployment Protection pricing table, so do not accept any upgrade/purchase prompt. Ordinary page requests still count toward existing hosting usage limits.

## Validation performed on this draft

Only local syntax/configuration inspection is permitted in this preparation phase. No GitHub workflow, Vercel rule, browser measurement, or production change has been run by this draft.

Completed locally: Python AST parsing, YAML loading and event/runner/guard checks, JSON rule scope checks, 11 synthetic origin/header cases, and confirmation that empty measurement results cannot pass completeness. These checks made no browser or network measurement requests and do not establish live LCP/CLS or actual redirect behavior. The redirect-header semantics were verified against the official Chromium DevTools protocol source.
