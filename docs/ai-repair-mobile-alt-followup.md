# MacBook 13 image-text correction: mobile release check

Prepared locally on 2026-12-04. No workflow or Vercel configuration was changed by this preparation.

## Scope

- Base QA source: remote commit `4b4220c8562769a3633a1c65d5f5fc6e58ee4f6b`.
- Keep the existing execution branch `codex/ai-repair-mobile-qa-20261203`, workflow `.github/workflows/mobile-qa.yml`, and exact trigger message `Run approved mobile QA`.
- Keep Python Playwright `1.65.3`, the runner's preinstalled Chrome, and the existing restricted OIDC protocol.
- Compare current production with the verified immutable Preview of the caption/ALT correction.
- Single path: `/repair-cases/macbook-pro-13-logic-board-water-damage-cleaning`.
- Three paired rounds: **six successful samples** required.

## Verified target

The coordinating agent verified the matching GitHub deployment status and Vercel Ready/Preview state before supplying these exact values:

- `PREVIEW`: `https://ice-smile-homepage-e15skboe8-hwany-s-projects.vercel.app`
- `DEPLOYMENT_ID`: `dpl_8Yypi9sGC88HaA6n8n4dgaH9JA6T`
- `TARGET_SHA`: `4e11482ad21c97c8819f61af0f94fe945313da22`

These values are fixed in the script. The placeholder guard remains for future preparations. Do not use a mutable branch alias or accept a URL from an unchecked workflow input.

## Execution and cleanup

1. Finish the correction page's normal/Googlebot/Yeti SEO comparison and build/image checks.
2. Re-read the current project Trusted Sources settings and save the non-secret configuration. Use the existing authorized narrow rule for this exact repository, branch, workflow, and Preview environment only. Preserve any other configuration; retain the existing deployment protection.
3. Publish only the reviewed QA changes to the existing execution branch. A normal preparation commit leaves the job skipped. Run only after the exact target is fixed and the approved access rule is verified.
4. Use the exact trigger message for the reviewed run. Read the job's bounded summary and individual paired values.
5. Remove only the temporary rule added for the run and verify its removal, regardless of the measurement result. Do not weaken production protection or retain long-lived user tokens in GitHub.
6. Review six successful measurements, paired LCP variability, CLS maxima, pending viewport images, broken-image counts, image request errors, and JavaScript errors. Workflow success means complete measurements; release still requires no material regression.

## Preserved method

Fresh browser/context for each sample; cache disabled; service workers blocked; 390×844 viewport; DPR 1; CPU slowdown 4; latency 150 ms; download 1.6 Mbps; upload 0.75 Mbps; 10 seconds observation after DOMContentLoaded. Production/Preview order alternates across rounds.

The OIDC token is acquired from GitHub in memory and added by per-request CDP interception only to the exact immutable Preview origin. Redirects are reconsidered individually. No global authentication headers, token files, HAR, raw authentication logs, screenshots, paid runner, artifact upload, or cache upload.

This is an initial-load mobile lab comparison, not field Core Web Vitals or proof of indexing/AI citations. The earlier three-path/18-sample record in `ai-repair-mobile-qa.md` describes the original PR21 run; this file describes the focused follow-up.
