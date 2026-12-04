#!/usr/bin/env python3
"""One approved, fixed-target mobile lab comparison. No token/file/HAR logging."""
import argparse
import asyncio
import json
import os
import shutil
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from playwright.async_api import async_playwright

PRODUCTION = "https://www.ismileagain.co.kr"
PREVIEW = "https://ice-smile-homepage-e15skboe8-hwany-s-projects.vercel.app"
DEPLOYMENT_ID = "dpl_8Yypi9sGC88HaA6n8n4dgaH9JA6T"
TARGET_SHA = "4e11482ad21c97c8819f61af0f94fe945313da22"
QA_REF = "refs/heads/codex/ai-repair-mobile-qa-20261203"
REPOSITORY = "isa0070-hub/ice-smile-homepage"
AUTH_HEADER = "x-vercel-trusted-oidc-idp-token"
AUDIENCE = "https://github.com/isa0070-hub"
PATHS = [
    "/repair-cases/macbook-pro-13-logic-board-water-damage-cleaning",
]
ROUNDS = 3
EXPECTED_SAMPLES = len(PATHS) * ROUNDS * 2
OBSERVE_MS = 10000

OBSERVER = r"""(() => {
  const out = window.__mobileQA = {lcp: null, cls: 0, session: null,
    shifts: [], errors: [], supported: PerformanceObserver.supportedEntryTypes};
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) out.lcp = {
        startTime: e.startTime, size: e.size,
        elementTag: e.element?.tagName || null
      };
    }).observe({type: 'largest-contentful-paint', buffered: true});
  } catch (e) { out.errors.push('lcp-observer-failed'); }
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        if (out.session && e.startTime - out.session.last < 1000 &&
            e.startTime - out.session.first < 5000) {
          out.session.value += e.value; out.session.last = e.startTime;
        } else out.session = {value: e.value, first: e.startTime, last: e.startTime};
        out.cls = Math.max(out.cls, out.session.value);
        out.shifts.push({time: e.startTime, value: e.value});
      }
    }).observe({type: 'layout-shift', buffered: true});
  } catch (e) { out.errors.push('cls-observer-failed'); }
})();"""

COLLECT = r"""() => ({
  ...window.__mobileQA,
  observedUntil: performance.now(), title: document.title,
  h1: [...document.querySelectorAll('h1')].map(n => n.textContent.trim()),
  canonical: document.querySelector('link[rel="canonical"]')?.href || null,
  readyState: document.readyState,
  images: [...document.images].map(img => {
    const r = img.getBoundingClientRect();
    return {complete: img.complete, naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      inViewport: r.y < innerHeight && r.y + r.height > 0 &&
        r.x < innerWidth && r.x + r.width > 0};
  })
})"""


def now():
    return datetime.now(timezone.utc).isoformat()


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def origin(url):
    try:
        parsed = urlsplit(url)
        if parsed.username or parsed.password:
            return None
        return parsed.scheme, parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80)
    except (TypeError, ValueError):
        return None


def scoped_headers(url, original, token):
    headers = [{"name": k, "value": str(v)} for k, v in original.items()
               if k.lower() != AUTH_HEADER]
    if token and origin(url) == origin(PREVIEW):
        headers.append({"name": AUTH_HEADER, "value": token})
    return headers


def require_workflow_context():
    if any("__SET_VERIFIED_" in value for value in (PREVIEW, DEPLOYMENT_ID, TARGET_SHA)):
        raise RuntimeError("Verified immutable Preview target is not set; no requests made")
    expected = {"GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": REPOSITORY,
                "GITHUB_REF": QA_REF, "GITHUB_EVENT_NAME": "push"}
    if any(os.environ.get(k) != v for k, v in expected.items()):
        raise RuntimeError("Unexpected workflow context; no requests made")
    event_path = os.environ.get("GITHUB_EVENT_PATH")
    event = json.loads(Path(event_path).read_text()) if event_path else {}
    if event.get("head_commit", {}).get("message") != "Run approved mobile QA":
        raise RuntimeError("Approved run marker missing; no requests made")


def get_github_oidc_token():
    """Mint GitHub's own job identity; do not copy any Vercel/user credential."""
    request_url = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL", "")
    request_token = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "")
    parts = urlsplit(request_url)
    if (parts.scheme != "https" or not parts.hostname or
        not parts.hostname.endswith(".actions.githubusercontent.com") or
        parts.username or parts.password or not request_token):
        raise RuntimeError("GitHub OIDC environment unavailable")
    query = [(k, v) for k, v in parse_qsl(parts.query) if k != "audience"]
    query.append(("audience", AUDIENCE))
    request_url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), ""))
    req = Request(request_url, headers={"Authorization": "bearer " + request_token})
    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, request, fp, code, msg, headers, newurl):
            return None
    try:
        with build_opener(NoRedirect()).open(req, timeout=20) as response:
            result = json.load(response)
        token = result.get("value")
        if not isinstance(token, str) or token.count(".") != 2:
            raise ValueError("Missing token")
        # Never print, save, or place this value in subprocess arguments.
        return token
    except Exception:
        raise RuntimeError("GitHub OIDC acquisition failed") from None


async def sample(pw, chrome, out_dir, mode, path, round_no):
    base = PREVIEW if mode == "preview" else PRODUCTION
    target = base + path
    key = f"{mode}--{path.strip('/').replace('/', '--')}--run-{round_no}"
    result = {"key": key, "mode": mode, "path": path, "run": round_no,
              "started_at": now(), "requested_url": target,
              "page_error_count": 0, "image_error_count": 0,
              "authentication_header_policy": "Exact immutable Preview origin only"}
    browser = None
    token = None
    interception_errors = []
    try:
        if mode == "preview":
            token = await asyncio.to_thread(get_github_oidc_token)
        browser = await pw.chromium.launch(executable_path=chrome, headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"])
        result["browser_version"] = browser.version
        ua = ("Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
              f"(KHTML, like Gecko) Chrome/{browser.version} Mobile Safari/537.36")
        context = await browser.new_context(viewport={"width": 390, "height": 844},
            device_scale_factor=1, is_mobile=True, has_touch=True, user_agent=ua,
            locale="ko-KR", timezone_id="Asia/Seoul", color_scheme="light",
            service_workers="block")
        await context.add_init_script(script=OBSERVER)
        page = await context.new_page()
        cdp = await context.new_cdp_session(page)

        async def paused(event):
            # CDP Fetch.continueRequest overrides affect this request only.
            # Every redirect is intercepted separately. No context/global header.
            request = event["request"]
            headers = scoped_headers(request["url"], request.get("headers", {}), token)
            try:
                await cdp.send("Fetch.continueRequest", {
                    "requestId": event["requestId"], "headers": headers})
            except Exception:
                interception_errors.append("request-interception-failed")
                try:
                    await cdp.send("Fetch.failRequest", {
                        "requestId": event["requestId"], "errorReason": "Aborted"})
                except Exception:
                    pass

        cdp.on("Fetch.requestPaused", paused)
        # Same interception overhead on production and preview samples.
        await cdp.send("Fetch.enable", {"patterns": [{"urlPattern": "*", "requestStage": "Request"}]})
        await cdp.send("Network.enable")
        await cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
        await cdp.send("Network.emulateNetworkConditions", {"offline": False,
            "latency": 150, "downloadThroughput": 200000,
            "uploadThroughput": 93750, "connectionType": "cellular4g"})
        await cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})

        def page_error(_error):
            result["page_error_count"] += 1

        def request_failed(req):
            if req.resource_type == "image":
                result["image_error_count"] += 1

        def response_seen(resp):
            if resp.request.resource_type == "image" and resp.status >= 400:
                result["image_error_count"] += 1

        page.on("pageerror", page_error)
        page.on("requestfailed", request_failed)
        page.on("response", response_seen)
        response = await page.goto(target, wait_until="domcontentloaded", timeout=45000)
        result["status"] = response.status if response else None
        # Do not store a redirected login/callback URL or query string.
        if page.url != target or result["status"] != 200:
            raise RuntimeError("Target response or exact URL mismatch")
        initial = await page.evaluate("() => ({title:document.title, h1:document.querySelector('h1')?.textContent?.trim(), canonical:document.querySelector('link[rel=canonical]')?.href})")
        if (not initial.get("h1") or initial.get("canonical") != PRODUCTION + path or
            any(x in initial.get("title", "").lower() for x in ("login", "sign in", "authentication"))):
            raise RuntimeError("Protected login or unexpected page content")
        await page.wait_for_timeout(OBSERVE_MS)
        metrics = await page.evaluate(COLLECT)
        if page.url != target or metrics.get("canonical") != PRODUCTION + path:
            raise RuntimeError("Target changed during observation")
        result["performance"] = metrics
        result["lcp_ms"] = (metrics.get("lcp") or {}).get("startTime")
        result["cls"] = metrics.get("cls")
        result["broken_image_count"] = sum(i["complete"] and i["naturalWidth"] == 0
                                           for i in metrics["images"])
        result["pending_viewport_image_count"] = sum(i["inViewport"] and not i["complete"]
                                                     for i in metrics["images"])
        if result["lcp_ms"] is None or metrics["errors"] or interception_errors:
            raise RuntimeError("Incomplete browser measurement")
        result["success"] = True
    except Exception as error:
        result["success"] = False
        # Exception messages/network protocol payloads may include headers.
        # Only a class name is persisted; never serialize exception objects.
        result["error_class"] = type(error).__name__
        result["failure_reason"] = "Sample incomplete; inspect bounded status/content checks, not raw network logs"
    finally:
        token = None
        if browser:
            await browser.close()
    result["completed_at"] = now()
    write_json(out_dir / "runs" / f"{key}.json", result)
    return result


def summarize(results):
    groups = []
    for path in PATHS:
        row = {"path": path}
        for mode in ("production", "preview"):
            samples = [r for r in results if r["path"] == path and r["mode"] == mode and r["success"]]
            lcps = [r["lcp_ms"] for r in samples]
            shifts = [r["cls"] for r in samples]
            row[mode] = {"successful_samples": len(samples), "lcp_ms": lcps, "cls": shifts,
                "lcp_median_ms": statistics.median(lcps) if lcps else None,
                "cls_median": statistics.median(shifts) if shifts else None,
                "cls_max": max(shifts) if shifts else None,
                "image_error_count": sum(r["image_error_count"] for r in samples),
                "broken_image_count": sum(r["broken_image_count"] for r in samples),
                "pending_viewport_image_count": sum(r["pending_viewport_image_count"] for r in samples),
                "page_error_count": sum(r["page_error_count"] for r in samples)}
        before, after = row["production"], row["preview"]
        if before["lcp_median_ms"] and after["lcp_median_ms"]:
            row["lcp_median_change_ms"] = after["lcp_median_ms"] - before["lcp_median_ms"]
            row["lcp_median_change_percent"] = 100 * row["lcp_median_change_ms"] / before["lcp_median_ms"]
            row["cls_max_change"] = after["cls_max"] - before["cls_max"]
        groups.append(row)
    successful = sum(r["success"] for r in results)
    return {"completed_at": now(), "requested_samples": EXPECTED_SAMPLES, "observed_samples": len(results),
            "successful_samples": successful, "all_samples_complete": successful == EXPECTED_SAMPLES,
            "groups": groups, "release_gate": "Manual review of complete paired results required; execution success is not release approval"}


def report_summary(out_dir, summary):
    write_json(out_dir / "summary.json", summary)
    print("MOBILE_QA_SUMMARY_JSON_BEGIN", flush=True)
    print(json.dumps(summary, ensure_ascii=False), flush=True)
    print("MOBILE_QA_SUMMARY_JSON_END", flush=True)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        lines = ["## Mobile QA measurements", "",
                 f"Target commit: `{TARGET_SHA}`", "",
                 f"Successful samples: {summary['successful_samples']}/{EXPECTED_SAMPLES}", "",
                 "| Path | Mode | Samples | Median LCP (ms) | Max CLS | Image errors |",
                 "|---|---|---:|---:|---:|---:|"]
        for group in summary["groups"]:
            for mode in ("production", "preview"):
                row = group[mode]
                lines.append(f"| {group['path']} | {mode} | {row['successful_samples']} | "
                             f"{row['lcp_median_ms']} | {row['cls_max']} | {row['image_error_count']} |")
        lines += ["", "Review full paired values and variability before deciding the release gate.",
                  "No artifact/cache upload or paid measurement API was used.", ""]
        with open(summary_path, "a", encoding="utf-8") as file:
            file.write("\n".join(lines))


async def run(args):
    require_workflow_context()
    chrome = shutil.which("google-chrome")
    if not chrome:
        raise RuntimeError("Runner's existing Google Chrome missing; no download attempted")
    args.out_dir.mkdir(parents=True, exist_ok=True)
    write_json(args.out_dir / "config.json", {"started_at": now(),
        "production": PRODUCTION, "immutable_preview": PREVIEW,
        "deployment_id": DEPLOYMENT_ID, "target_commit": TARGET_SHA,
        "qa_commit": os.environ.get("GITHUB_SHA"), "paths": PATHS, "runs_per_target_path": ROUNDS,
        "viewport": {"width": 390, "height": 844}, "dpr": 1, "cpu_slowdown": 4,
        "network": {"latency_ms": 150, "download_bps": 1600000, "upload_bps": 750000},
        "observe_ms_after_domcontentloaded": OBSERVE_MS, "fresh_browser_each_sample": True,
        "cache_disabled": True, "service_workers_blocked": True,
        "order": "Odd rounds production then preview; even rounds preview then production, for each path",
        "limitations": "Lab comparison only; 10-second post-DOM observation, no interactions or field CWV"})
    results = []
    async with async_playwright() as pw:
        for round_no in range(1, ROUNDS + 1):
            order = ("production", "preview") if round_no % 2 else ("preview", "production")
            for path in PATHS:
                for mode in order:
                    result = await sample(pw, chrome, args.out_dir, mode, path, round_no)
                    results.append(result)
                    write_json(args.out_dir / "results.json", results)
                    print(json.dumps({k: result.get(k) for k in
                          ("key", "status", "success", "lcp_ms", "cls", "error_class")}), flush=True)
                    if not result["success"]:
                        report_summary(args.out_dir, summarize(results))
                        return 1  # Fail closed; no reauthentication loops or alternative routes.
    summary = summarize(results)
    report_summary(args.out_dir, summary)
    return 0 if summary["all_samples_complete"] else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args()
    try:
        sys.exit(asyncio.run(run(args)))
    except Exception as error:
        print(json.dumps({"success": False, "error_class": type(error).__name__,
                          "reason": "Setup or workflow identity validation failed"}), flush=True)
        sys.exit(1)
